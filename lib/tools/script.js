/**
 * dsh-novel-writer-media — 剧本写作工具（novel_script）：按镜头/时间戳写分镜文本，并可逐镜头出视频。
 */
import { readFile, mkdir, writeFile, readdir, stat, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveRoot, bookDir, novelDataDir, sanitizeSegment } from "../core.js";
import { generateMedia, loadState } from "../media/engine.js";
import { mediaStatePath } from "./media.js";

const SKILL_NAME = "novel-screenplay";
const SKILL_DESCRIPTION = "写作助手·剧本写作：把故事写成带 [mm:ss-mm:ss] 时间戳的镜头调度剧本，按时间控制每镜时长，并可逐镜头生成视频。";
const SKILL_WHEN_TO_USE = "用户要写剧本、分镜、短片/视频脚本、镜头表，或要把小说段落改成带时间戳的视频调度时";
const SKILL_BODY_URL = new URL("../../skills/novel-screenplay/SKILL.md", import.meta.url);
const SKILL_RESOURCE_BASE = { kind: "directory", path: fileURLToPath(new URL("../../skills/novel-screenplay/", import.meta.url)) };
const SKILL_INVOCATION = { modelInvocable: true, userInvocable: true };
function stripFrontmatter(md) { const t = String(md); if (!t.startsWith("---")) return t; const e = t.indexOf("\n---", 3); return e === -1 ? t : t.slice(e + 4).replace(/^\s*\n/, ""); }
export const screenplaySkillProvider = {
  name: "novel-screenplay",
  list: () => Promise.resolve([{ name: SKILL_NAME, description: SKILL_DESCRIPTION, whenToUse: SKILL_WHEN_TO_USE, invocation: SKILL_INVOCATION, source: "custom", provider: "novel-screenplay", rank: 600, resourceBase: SKILL_RESOURCE_BASE, locator: SKILL_BODY_URL }]),
  async get() { return { name: SKILL_NAME, description: SKILL_DESCRIPTION, whenToUse: SKILL_WHEN_TO_USE, invocation: SKILL_INVOCATION, source: "custom", provider: "novel-screenplay", resourceBase: SKILL_RESOURCE_BASE, content: stripFrontmatter(await readFile(SKILL_BODY_URL, "utf8")) }; }
};

const GUIDE = [
  "剧本/分镜格式（每镜必须以时间戳开头，时间即视频时长控制）：",
  "[00:00-00:05] 镜头 1 | 景别: 特写 | 机位: 平视 | 运镜: 缓推 | 人物: 角色A",
  "画面：这一镜具体拍到什么（主体、动作、环境、光线）",
  "台词：角色A：「……」  或 旁白：「……」（可省略）",
  "音效：环境声/配乐/音效（可省略）",
  "视频提示词：给视频生成模型的英文或中文提示词（可省略；省略时由画面等字段拼出）",
  "",
  "规则：",
  "1. 只写镜头调度与视频内容，不写普通小说段落；人物是画面主体。",
  "2. 每镜一行以 [mm:ss-mm:ss] 或 [hh:mm:ss-hh:mm:ss] 开头；相邻镜头时间应首尾相接，从 00:00 开始。",
  "3. 一镜时长建议 2-10 秒（遵循所用视频模型的最小时长/最大时长限制）；总时长与用户要求一致。",
  "4. 字段顺序固定：景别 / 机位 / 运镜 / 人物 写在时间戳同一行，用 | 分隔；画面/台词/音效/视频提示词 各占下一行。",
  "5. 保存与读取用 novel_script 工具（save/read/shots/list），保存时工具会校验时间戳与总时长。",
  "6. 逐镜头生成视频用 novel_script action=render（需先配置好视频后端；默认逐镜只渲染指定的 shot 或 all:true）。",
  "",
  "示例：",
  "[00:00-00:04] 镜头 1 | 景别: 大远景 | 机位: 俯拍 | 运镜: 缓推 | 人物: 林渊",
  "画面：雨夜霓虹街道，林渊撑伞站在路口，车灯在积水里拉出长影",
  "音效：雨声、远处车流、低沉合成器",
  "视频提示词：cinematic rainy neon street at night, a young man holding an umbrella at a crossroad, slow push-in, shallow depth of field",
  "[00:04-00:08] 镜头 2 | 景别: 特写 | 机位: 平视 | 运镜: 固定 | 人物: 林渊",
  "画面：林渊抬起眼睛看向镜头，雨滴从睫毛滑落",
  "台词：林渊：「这一次，我不会再迟到。」",
  "音效：雨声渐弱，心跳声",
  "视频提示词：close-up of a young man looking up in the rain, raindrops on eyelashes, fixed camera, moody lighting"
].join("\n");

function parseTs(mm, ss, hh) {
  const m = Number(mm), s = Number(ss), h = hh === undefined ? 0 : Number(hh);
  if (![m, s, h].every((v) => Number.isFinite(v))) return NaN;
  if (s >= 60 || (hh !== undefined && m >= 60)) return NaN;
  return h * 3600 + m * 60 + s;
}
function fmtTime(sec) { const s = Math.round(sec); const m = Math.floor(s / 60); const r = s % 60; return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0"); }

export function parseScript(content) {
  const lines = String(content ?? "").split(/\r?\n/);
  const shots = []; const warnings = []; const errors = [];
  let cur = null; const re = /^\s*\[(\d{1,3}):(\d{2})(?::(\d{2}))?\s*[-–—~至]\s*(\d{1,3}):(\d{2})(?::(\d{2}))?\]\s*(.*)$/;
  for (let ln = 0; ln < lines.length; ln++) {
    const raw = lines[ln];
    const m = raw.match(re);
    if (m) {
      const start = m[6] !== undefined ? parseTs(m[4], m[5], m[6]) : parseTs(m[1], m[2]);
      const end = m[6] !== undefined ? parseTs(m[1], m[2]) : parseTs(m[4], m[5]);
      // 上面的分支在带小时时两边都有第三组，简化重新解析：
      const hasHour = m[3] !== undefined;
      const st = hasHour ? m[1] * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
      const en = hasHour ? m[4] * 3600 + Number(m[5]) * 60 + Number(m[6]) : Number(m[4]) * 60 + Number(m[5]);
      cur = { start: st, end: en, duration: en - st, title: (m[7] || "").trim(), shotSize: "", camera: "", movement: "", characters: "", visual: "", dialogue: "", sfx: "", videoPrompt: "", line: ln + 1 };
      const parts = cur.title.split(/[|｜]/).map((x) => x.trim()).filter(Boolean);
      cur.title = parts.shift() || "";
      for (const part of parts) {
        const pm = part.match(/^([^:：]+)[:：]\s*(.*)$/); if (!pm) continue;
        const k = pm[1].trim().toLowerCase(); const v = pm[2].trim();
        if (/景别|shot/.test(k)) cur.shotSize = v; else if (/机位|angle|camera/.test(k)) cur.camera = v; else if (/运镜|move|motion/.test(k)) cur.movement = v; else if (/人物|角色|character|cast/.test(k)) cur.characters = v; else cur.characters = [cur.characters, v].filter(Boolean).join("；");
      }
      shots.push(cur);
      continue;
    }
    if (!cur) continue;
    const t = raw.trim(); if (!t) continue;
    const fm = t.match(/^([^:：]+)[:：]\s*(.*)$/);
    if (fm) {
      const k = fm[1].trim().toLowerCase(); const v = fm[2].trim();
      if (/画面|visual|scene/.test(k)) cur.visual = cur.visual ? cur.visual + "\n" + v : v;
      else if (/台词|对白|旁白|dialogue/.test(k)) cur.dialogue = cur.dialogue ? cur.dialogue + "\n" + v : v;
      else if (/音效|声音|sfx|audio/.test(k)) cur.sfx = cur.sfx ? cur.sfx + "\n" + v : v;
      else if (/视频提示词|提示词|prompt/.test(k)) cur.videoPrompt = cur.videoPrompt ? cur.videoPrompt + "\n" + v : v;
      else if (/人物|角色|character/.test(k)) cur.characters = cur.characters ? cur.characters + "；" + v : v;
      else cur.visual = cur.visual ? cur.visual + "\n" + t : t;
    } else { cur.visual = cur.visual ? cur.visual + "\n" + t : t; }
  }
  if (shots.length === 0) errors.push("没有找到任何以 [mm:ss-mm:ss] 开头的镜头行");
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (!(s.end > s.start)) errors.push(`第 ${i + 1} 镜（行 ${s.line}）结束时间必须大于开始时间`);
    if (s.duration > 60) warnings.push(`第 ${i + 1} 镜时长 ${s.duration}s 超过 60 秒，请确认视频模型支持`);
    if (i > 0) { const p = shots[i - 1]; if (s.start < p.end) errors.push(`第 ${i + 1} 镜开始时间 ${fmtTime(s.start)} 早于上一镜结束 ${fmtTime(p.end)}（重叠）`); else if (s.start > p.end) warnings.push(`第 ${i + 1} 镜与上一镜之间有 ${s.start - p.end}s 空档`); }
    if (!s.videoPrompt) { s.videoPrompt = [s.title, s.shotSize, s.camera, s.movement, s.characters, s.visual, s.dialogue].filter(Boolean).join(", "); }
  }
  if (shots.length > 0 && shots[0].start !== 0) warnings.push(`第一镜从 ${fmtTime(shots[0].start)} 开始，不是 00:00`);
  return { shots, errors, warnings, totalDuration: shots.length ? shots[shots.length - 1].end : 0 };
}

function safeName(name) { return sanitizeSegment(String(name || ""), "名称"); }
function scriptPath(root, book, name) { return join(novelDataDir(root), "scripts", safeName(book || ""), safeName(name) + ".md"); }

export function registerNovelScript(ctx, config) {
  const statePath = mediaStatePath();
  async function loadScript(root, book, name) {
    const file = scriptPath(root, book, name);
    let content; try { content = await readFile(file, "utf8"); } catch { throw new Error(`找不到剧本：${name}（${file}）`); }
    return { file, content, parsed: parseScript(content) };
  }

  ctx.tools.register({
    name: "novel_script",
    description: "剧本写作与逐镜视频：把故事写成带 [mm:ss-mm:ss] 时间戳的镜头调度剧本（镜头=景别/机位/运镜/人物 + 画面/台词/音效/视频提示词），不是普通小说段落。guide 查看格式；list/read/save/shots 管理；render 按时间戳逐镜生成视频（需配置视频后端）。",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["guide", "list", "read", "save", "delete", "shots", "render"] },
        book: { type: "string", description: "书名" }, name: { type: "string", description: "剧本名（不含扩展名）" }, content: { type: "string", description: "save 时的剧本文本" },
        root: { type: "string" }, shot: { type: "integer", description: "render：只渲染第 N 镜（1 起）" }, all: { type: "boolean", description: "render：渲染全部镜头" },
        provider: { type: "string" }, styleId: { type: "string" }, workflowId: { type: "string" }, outputDir: { type: "string" }
      },
      required: ["action"],
      additionalProperties: false
    },
    output: { schema: { type: "object", additionalProperties: true }, render: (_a, v) => { if (v && v.rendered) return [{ type: "text", text: [`剧本 ${v.name} 渲染完成：${v.rendered.length} 镜成功，${v.errors?.length || 0} 镜失败`, ...v.rendered.flatMap((r) => ["- 第" + r.shot + "镜（" + r.duration + "s）：" + (r.ok ? (r.files || []).join(", ") : "失败：" + r.error)])].join("\n") }]; if (v && Array.isArray(v.shots)) return [{ type: "text", text: (v.file ? "文件：" + v.file + "\n" : "") + `镜头数：${v.shots.length}，总时长：${v.totalDuration}s` + (v.errors?.length ? "\n错误：" + v.errors.join("；") : "") + (v.warnings?.length ? "\n提示：" + v.warnings.join("；") : "") + "\n" + v.shots.map((s, i) => `#${i + 1} [${s.start}-${s.end}s] ${s.title || ""} | ${s.shotSize || ""} | ${s.camera || ""} | ${s.movement || ""} | ${s.characters || ""}\n  画面：${s.visual || ""}\n  台词：${s.dialogue || ""}\n  视频提示词：${s.videoPrompt || ""}`).join("\n") }]; return [{ type: "text", text: JSON.stringify(v, null, 2) }]; } },
    async execute(args, exec) {
      const action = String(args?.action || "");
      if (action === "guide") return { guide: GUIDE };
      if (!args?.book) throw new Error("novel_script 需要 book");
      const root = resolveRoot(config, args, exec);
      if (action === "list") {
        const dir = join(novelDataDir(root), "scripts", safeName(args.book));
        let files = []; try { files = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isFile() && e.name.endsWith(".md")); } catch {}
        const out = []; for (const f of files) { try { const st = await stat(join(dir, f.name)); out.push({ name: f.name.replace(/\.md$/, ""), file: join(dir, f.name), size: st.size, mtime: st.mtime.toISOString() }); } catch {} }
        return { book: args.book, scripts: out };
      }
      if (!args?.name) throw new Error(`${action} 需要 name`);
      if (action === "read" || action === "shots") { const s = await loadScript(root, args.book, args.name); return { ...s.parsed, file: s.file, content: action === "read" ? s.content : undefined }; }
      if (action === "save") {
        const content = String(args.content ?? ""); if (!content.trim()) throw new Error("content 不能为空");
        const parsed = parseScript(content); if (parsed.errors.length) throw new Error("剧本格式错误：" + parsed.errors.join("；"));
        const file = scriptPath(root, args.book, args.name); await mkdir(join(file, ".."), { recursive: true }); await writeFile(file, content, "utf8");
        return { saved: true, file, shots: parsed.shots.length, totalDuration: parsed.totalDuration, warnings: parsed.warnings };
      }
      if (action === "delete") { const file = scriptPath(root, args.book, args.name); await rm(file, { force: true }); return { deleted: true, file }; }
      if (action === "render") {
        const s = await loadScript(root, args.book, args.name);
        if (s.parsed.errors.length) throw new Error("剧本格式错误：" + s.parsed.errors.join("；"));
        const targets = [];
        if (args.all === true) targets.push(...s.parsed.shots.map((sh, i) => ({ ...sh, index: i + 1 })));
        else if (Number.isInteger(args.shot)) { const sh = s.parsed.shots[args.shot - 1]; if (!sh) throw new Error(`没有第 ${args.shot} 镜（共 ${s.parsed.shots.length} 镜）`); targets.push({ ...sh, index: args.shot }); }
        else throw new Error("render 需要指定 shot 或 all:true");
        const dir = args.outputDir || join(bookDir(root, args.book), safeName(args.name) + "-分镜视频");
        const rendered = [];
        for (const sh of targets) {
          try {
            const r = await generateMedia(statePath, { kind: "video", prompt: sh.videoPrompt, provider: args.provider, styleId: args.styleId, workflowId: args.workflowId, duration: sh.duration, outputDir: dir, filenamePrefix: `shot${String(sh.index).padStart(2, "0")}` }, exec?.signal);
            rendered.push({ shot: sh.index, duration: sh.duration, ok: true, files: r.files, backend: r.backend, providerName: r.providerName, model: r.model, style: r.style });
          } catch (e) { rendered.push({ shot: sh.index, duration: sh.duration, ok: false, error: String(e?.message ?? e) }); }
        }
        return { name: args.name, rendered, errors: rendered.filter((x) => !x.ok) };
      }
      throw new Error("不支持的 action：" + action);
    }
  });
}
