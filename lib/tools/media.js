/**
 * dsh-novel-writer-media — 写作助手配图配视频工具（novel_media）。
 * 与纯净版共用同一套媒体引擎；状态单独保存在 ~/.dsh/dsh-novel-writer-media/state.json。
 */
import { existsSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import {
  loadState, publicState, localStatus, localRefresh, localUpdate, setDefaultBackend,
  providerAdd, providerUpdate, providerRemove, providerSelectModel, providerRefreshModels,
  styleAdd, styleUpdate, styleRemove, styleActivate, listStyles,
  workflowAdd, workflowRemove, workflowList,
  generateMedia, resolveOutputDir
} from "../media/engine.js";
import { resolveRoot, bookDir, sanitizeSegment } from "../core.js";

export function mediaStatePath() {
  return process.env.DSH_NOVEL_WRITER_MEDIA_STATE || path.join(homedir(), ".dsh", "dsh-novel-writer-media", "state.json");
}

function pretty(v) { try { return JSON.stringify(v, null, 2); } catch { return String(v); } }
function safeName(name) { try { return sanitizeSegment(String(name || ""), "名称"); } catch { return String(name || "").replace(/[\\/:*?"<>|]/g, "").trim() || "插图"; } }
function uniqueTarget(dir, stem, ext) { let target = path.join(dir, stem + ext); for (let i = 1; existsSync(target) && i < 10000; i++) target = path.join(dir, `${stem}-${i}${ext}`); return target; }

export function registerNovelMedia(ctx, config) {
  const statePath = mediaStatePath();

  async function runConfig(action, args, signal) {
    switch (action) {
      case "status": { const st = loadState(statePath); return { state: publicState(st), status: await localStatus(st, signal) }; }
      case "styles": return listStyles(loadState(statePath));
      case "style_add": return styleAdd(statePath, { ...args, ...(args.style || {}) });
      case "style_update": return styleUpdate(statePath, String(args.id || args.style?.id || ""), { ...args, ...(args.style || {}), ...(args.patch || {}) });
      case "style_delete": return styleRemove(statePath, String(args.id || ""));
      case "style_use": return styleActivate(statePath, args.id === "none" ? "" : String(args.id || ""));
      case "local_status": return localStatus(loadState(statePath), signal);
      case "local_refresh": return localRefresh(statePath, signal);
      case "local_save": return localUpdate(statePath, args);
      case "provider_add": return providerAdd(statePath, args.provider || args);
      case "provider_update": return providerUpdate(statePath, String(args.id || ""), args.patch || args);
      case "provider_remove": return providerRemove(statePath, String(args.id || ""));
      case "provider_select_model": return providerSelectModel(statePath, String(args.id || ""), String(args.model || ""));
      case "provider_refresh_models": return await providerRefreshModels(statePath, String(args.id || ""), signal);
      case "default_set": setDefaultBackend(statePath, String(args.kind || ""), String(args.target || "")); return { ok: true };
      case "workflow_list": return { workflows: workflowList(loadState(statePath)) };
      case "workflow_add": return workflowAdd(statePath, args.workflow || args);
      case "workflow_remove": return workflowRemove(statePath, String(args.id || ""));
      default: throw new Error("未知 action：" + action);
    }
  }

  async function generate(action, args, exec) {
    const kind = action === "generate_video" ? "video" : "image";
    const cwd = exec?.agent?.session?.header?.cwd ?? process.cwd();
    let outputDir = args.outputDir; let filenamePrefix = args.filenamePrefix; let renameTo = "";
    if (action === "illustrate") {
      if (!args.book) throw new Error("illustrate 需要 book");
      if (!args.chapter) throw new Error("illustrate 需要 chapter（例如 第12章）");
      const root = resolveRoot(config, args, exec);
      const dir = bookDir(root, args.book);
      outputDir = outputDir || path.join(dir, safeName(args.chapter) + "-配图");
      filenamePrefix = filenamePrefix || "插图";
      if (args.name) renameTo = safeName(args.name);
    } else {
      outputDir = resolveOutputDir(outputDir, cwd, "media-output");
      filenamePrefix = filenamePrefix || `media-${kind}`;
    }
    const result = await generateMedia(statePath, {
      kind, prompt: args.prompt, negative: args.negative, provider: args.provider, workflowId: args.workflowId,
      styleId: args.styleId, seed: args.seed, width: args.width, height: args.height, steps: args.steps, cfg: args.cfg,
      sampler: args.sampler, scheduler: args.scheduler, duration: args.duration, image: args.image,
      outputDir, filenamePrefix
    }, exec?.signal);
    if (renameTo && result.files?.length) {
      const first = result.files[0]; const ext = path.extname(first) || (kind === "video" ? ".mp4" : ".png");
      const target = uniqueTarget(path.dirname(first), renameTo, ext);
      renameSync(first, target); result.files[0] = target; result.renamedTo = target;
    }
    return result;
  }

  ctx.tools.register({
    name: "novel_media",
    description: "写作助手配图/配视频：用本地 ComfyUI 或云端平台生成图片、视频；给文章配图用 action=illustrate（默认存到 <书目录>/<章节>-配图/）。固定风格提示词会自动套用（action=styles 查看全部，styleId 可指定或 none 跳过）。status/config 动作管理系统状态、平台、模型、风格与本地工作流。",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["status", "styles", "style_add", "style_update", "style_delete", "style_use", "local_status", "local_refresh", "local_save", "provider_add", "provider_update", "provider_remove", "provider_select_model", "provider_refresh_models", "default_set", "workflow_list", "workflow_add", "workflow_remove", "generate_image", "generate_video", "illustrate"] },
        book: { type: "string" }, chapter: { type: "string" }, name: { type: "string" },
        prompt: { type: "string" }, negative: { type: "string" }, provider: { type: "string" }, workflowId: { type: "string" },
        styleId: { type: "string" }, seed: { type: "integer" }, width: { type: "integer" }, height: { type: "integer" },
        steps: { type: "integer" }, cfg: { type: "number" }, sampler: { type: "string" }, scheduler: { type: "string" },
        duration: { type: "number" }, image: { type: "string" }, outputDir: { type: "string" }, filenamePrefix: { type: "string" },
        id: { type: "string" }, model: { type: "string" }, modelKind: { type: "string", enum: ["checkpoint", "unet"] },
        baseUrl: { type: "string" }, apiKey: { type: "string" }, kind: { type: "string", enum: ["image", "video"] },
        protocol: { type: "string", enum: ["openai-images", "async-task"] }, models: { type: "array", items: { type: "string" } },
        extra: { type: "object", additionalProperties: true }, params: { type: "object", additionalProperties: true },
        target: { type: "string" }, providerConfig: { type: "object", additionalProperties: true },
        patch: { type: "object", additionalProperties: true }, style: { type: "object", additionalProperties: true },
        workflow: { type: "object", additionalProperties: true }, graph: { type: "object", additionalProperties: true },
        note: { type: "string" }, enabled: { type: "boolean" }, activate: { type: "boolean" }, root: { type: "string" }
      },
      required: ["action"],
      additionalProperties: false
    },
    output: {
      schema: { type: "object", additionalProperties: true },
      render: (_a, v) => {
        if (v && v.files) {
          const lines = [`已生成 ${v.kind}（后端 ${v.backend}${v.providerName ? " / " + v.providerName : ""}${v.model ? " / " + v.model : ""}，风格 ${v.style?.name || "无"}，seed ${v.seed}）`, ...v.files.map((f) => "- " + f), `保存目录：${v.outputDir}`];
          return [{ type: "text", text: lines.join("\n") }];
        }
        return [{ type: "text", text: pretty(v) }];
      }
    },
    async execute(args, exec) {
      const action = String(args?.action || "");
      if (action === "illustrate" || action === "generate_image" || action === "generate_video") {
        if (!String(args?.prompt || "").trim()) throw new Error("prompt 不能为空");
        return await generate(action, args, exec);
      }
      if (action === "provider_add") return providerAdd(statePath, args.providerConfig || args.provider || args);
      if (action === "provider_update") return providerUpdate(statePath, String(args.id || ""), args.patch || args);
      return await runConfig(action, args, exec?.signal);
    }
  });

  // 给侧边栏「配图配视频」面板使用的 HTTP 路由。
  try {
    ctx.inject(["webServer"], (wctx) => {
      const registerRoute = wctx?.webServer?.register;
      if (typeof registerRoute !== "function") return;
      const isLoopback = (req) => { const a = req?.socket?.remoteAddress || ""; return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1"; };
      const writeJson = (res, code, value) => { res.statusCode = code; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(value)); };
      const readBody = async (req) => { const chunks = []; let size = 0; for await (const c of req) { size += c.length; if (size > 1024 * 1024) throw new Error("请求体过大"); chunks.push(c); } if (!chunks.length) return {}; return JSON.parse(Buffer.concat(chunks).toString("utf8")); };
      const mount = () => {
        const unsubs = [];
        unsubs.push(registerRoute.call(wctx.webServer, { kind: "exact", path: "/api/dsh-novel-writer-media/state", handler: async (req, res) => {
          if (!isLoopback(req)) return writeJson(res, 403, { error: "forbidden: loopback-only" });
          if ((req.method || "GET") !== "GET") return writeJson(res, 405, { error: "method not allowed" });
          try { const st = loadState(statePath); writeJson(res, 200, { ok: true, state: publicState(st), status: await localStatus(st) }); } catch (e) { writeJson(res, 500, { ok: false, error: String(e?.message ?? e) }); }
        } }));
        unsubs.push(registerRoute.call(wctx.webServer, { kind: "exact", path: "/api/dsh-novel-writer-media/action", handler: async (req, res) => {
          if (!isLoopback(req)) return writeJson(res, 403, { error: "forbidden: loopback-only" });
          if ((req.method || "GET") !== "POST") return writeJson(res, 405, { error: "method not allowed" });
          try {
            const body = await readBody(req); const action = String(body?.action || "");
            let result;
            if (action === "provider_add") result = providerAdd(statePath, body.provider || body);
            else if (action === "provider_update") result = providerUpdate(statePath, String(body.id || ""), body.patch || body);
            else if (action === "provider_remove") result = providerRemove(statePath, String(body.id || ""));
            else if (action === "provider_select_model") result = providerSelectModel(statePath, String(body.id || ""), String(body.model || ""));
            else if (action === "provider_refresh_models") result = await providerRefreshModels(statePath, String(body.id || ""));
            else if (action === "style_add") result = styleAdd(statePath, { ...body, ...(body.style || {}) });
            else if (action === "style_update") result = styleUpdate(statePath, String(body.id || ""), body.patch || body);
            else if (action === "style_remove") result = styleRemove(statePath, String(body.id || ""));
            else if (action === "style_activate") result = styleActivate(statePath, String(body.id || ""));
            else if (action === "workflow_add") result = workflowAdd(statePath, body.workflow || body);
            else if (action === "workflow_remove") result = workflowRemove(statePath, String(body.id || ""));
            else if (action === "local_save") result = localUpdate(statePath, body);
            else if (action === "local_refresh") result = await localRefresh(statePath);
            else if (action === "default_set") { setDefaultBackend(statePath, String(body.kind || ""), String(body.target || "")); result = { ok: true }; }
            else throw new Error("未知 action：" + action);
            const st = loadState(statePath);
            writeJson(res, 200, { ok: true, result, state: publicState(st), status: await localStatus(st) });
          } catch (e) { writeJson(res, 400, { ok: false, error: String(e?.message ?? e) }); }
        } }));
        return () => { for (const fn of unsubs) try { typeof fn === "function" && fn(); } catch {} };
      };
      if (typeof wctx.effect === "function") wctx.effect(mount, "dsh-novel-writer-media: routes"); else mount();
    });
  } catch { /* headless */ }
}
