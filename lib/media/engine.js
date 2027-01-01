/**
 * 共享媒体引擎（纯净版与写作助手配图配视频版共用）。
 * 只使用 Node 内置模块：本地 ComfyUI / 云端图像与视频 API / 风格提示词集。
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { mkdir, rename, writeFile, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { randomInt, randomUUID } from "node:crypto";

export const ENGINE_VERSION = 1;
export function defaultStatePath() {
  return process.env.DSH_MEDIA_STUDIO_STATE || path.join(homedir(), ".dsh", "dsh-media-studio", "state.json");
}

export function defaultState() {
  return {
    version: ENGINE_VERSION,
    styles: [],
    activeStyleId: "",
    local: {
      baseUrl: "http://127.0.0.1:8188",
      model: "",
      modelKind: "checkpoint",
      available: { checkpoints: [], unets: [], clips: [], clipTypes: [], vaes: [], loras: [] },
      params: { steps: 20, cfg: 6, sampler: "euler", scheduler: "normal", width: 1024, height: 1024 }
    },
    providers: [],
    defaults: { image: "local", video: "local" },
    workflows: []
  };
}

function asArray(v) { return Array.isArray(v) ? v : []; }
function asObject(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
function cleanStr(v) { return typeof v === "string" ? v.trim() : ""; }
function uid(prefix) { return prefix + "-" + randomUUID().slice(0, 8); }

export function normalizeState(raw) {
  const base = defaultState();
  const s = asObject(raw);
  const st = {
    version: ENGINE_VERSION,
    styles: asArray(s.styles).filter((x) => x && typeof x === "object").map((x) => ({
      id: cleanStr(x.id) || uid("style"),
      name: cleanStr(x.name) || "未命名风格",
      prompt: typeof x.prompt === "string" ? x.prompt : "",
      negative: typeof x.negative === "string" ? x.negative : "",
      note: typeof x.note === "string" ? x.note : "",
      enabled: x.enabled !== false
    })),
    activeStyleId: typeof s.activeStyleId === "string" ? s.activeStyleId : "",
    local: {
      ...base.local,
      ...asObject(s.local),
      available: { ...base.local.available, ...asObject(asObject(s.local).available) },
      params: { ...base.local.params, ...asObject(asObject(s.local).params) }
    },
    providers: asArray(s.providers).filter((x) => x && typeof x === "object").map((x) => ({
      id: cleanStr(x.id) || uid("provider"),
      name: cleanStr(x.name) || cleanStr(x.id) || "未命名平台",
      kind: x.kind === "video" ? "video" : "image",
      protocol: x.protocol === "async-task" ? "async-task" : "openai-images",
      baseUrl: typeof x.baseUrl === "string" ? x.baseUrl.replace(/\/+$/, "") : "",
      apiKey: typeof x.apiKey === "string" ? x.apiKey : "",
      model: typeof x.model === "string" ? x.model : "",
      models: asArray(x.models).filter((m) => typeof m === "string" && m.trim() !== ""),
      extra: asObject(x.extra)
    })),
    defaults: { image: cleanStr(asObject(s.defaults).image) || "local", video: cleanStr(asObject(s.defaults).video) || "local" },
    workflows: asArray(s.workflows).filter((x) => x && typeof x === "object").map((x) => ({
      id: cleanStr(x.id) || uid("workflow"),
      name: cleanStr(x.name) || "未命名工作流",
      kind: x.kind === "video" ? "video" : "image",
      graph: asObject(x.graph),
      note: typeof x.note === "string" ? x.note : ""
    }))
  };
  for (const p of st.providers) if (p.model && !p.models.includes(p.model)) p.models.push(p.model);
  if (st.activeStyleId && !st.styles.some((x) => x.id === st.activeStyleId)) st.activeStyleId = "";
  return st;
}

export function loadState(statePath = defaultStatePath()) {
  try {
    if (!existsSync(statePath)) return defaultState();
    return normalizeState(JSON.parse(readFileSync(statePath, "utf8")));
  } catch {
    return defaultState();
  }
}

export function saveState(statePath, state) {
  const st = normalizeState(state);
  mkdirSync(path.dirname(statePath), { recursive: true });
  const tmp = statePath + "." + process.pid + ".tmp";
  writeFileSync(tmp, JSON.stringify(st, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  renameSyncSafe(tmp, statePath);
  return st;
}
function renameSyncSafe(from, to) {
  try { requireRename(from, to); } catch { writeFileSync(to, readFileSync(from)); try { unlinkSyncSafe(from); } catch { /* ignore */ } }
}
import { renameSync as requireRename, unlinkSync as unlinkSyncSafe } from "node:fs";

export function publicState(state) {
  const st = normalizeState(state);
  return {
    ...st,
    providers: st.providers.map((p) => { const { apiKey, ...rest } = p; return { ...rest, hasApiKey: !!apiKey }; })
  };
}

function withState(statePath, mutate) {
  const st = loadState(statePath);
  const out = mutate(st);
  return saveState(statePath, out || st);
}

/* ---------------- 风格提示词集 ---------------- */
export function listStyles(state) {
  const st = normalizeState(state);
  return { activeStyleId: st.activeStyleId, styles: st.styles };
}
export function styleAdd(statePath, input) {
  let id = "";
  const st = withState(statePath, (s) => {
    const item = { id: uid("style"), name: cleanStr(input.name) || "未命名风格", prompt: String(input.prompt ?? ""), negative: String(input.negative ?? ""), note: String(input.note ?? ""), enabled: input.enabled !== false };
    if (!item.prompt.trim() && !item.negative.trim()) throw new Error("风格提示词不能为空");
    s.styles.push(item); id = item.id;
    if (input.activate === true) s.activeStyleId = item.id;
  });
  return st.styles.find((x) => x.id === id);
}
export function styleUpdate(statePath, id, patch) {
  let found = null;
  const st = withState(statePath, (s) => {
    const item = s.styles.find((x) => x.id === id);
    if (!item) throw new Error("找不到风格：" + id);
    if (patch.name !== undefined) item.name = cleanStr(patch.name) || item.name;
    if (patch.prompt !== undefined) item.prompt = String(patch.prompt);
    if (patch.negative !== undefined) item.negative = String(patch.negative);
    if (patch.note !== undefined) item.note = String(patch.note);
    if (patch.enabled !== undefined) item.enabled = patch.enabled !== false;
    found = item;
  });
  return found;
}
export function styleRemove(statePath, id) {
  withState(statePath, (s) => {
    s.styles = s.styles.filter((x) => x.id !== id);
    if (s.activeStyleId === id) s.activeStyleId = "";
  });
  return { removed: id };
}
export function styleActivate(statePath, id) {
  withState(statePath, (s) => {
    if (id && !s.styles.some((x) => x.id === id)) throw new Error("找不到风格：" + id);
    s.activeStyleId = id || "";
  });
  return { activeStyleId: id || "" };
}
export function applyStyle(state, { prompt, negative, styleId }) {
  const st = normalizeState(state);
  const chosenId = styleId === "none" ? "" : (styleId || st.activeStyleId);
  const style = chosenId ? st.styles.find((x) => x.id === chosenId) : null;
  if (styleId && styleId !== "none" && !style) throw new Error("找不到风格：" + styleId);
  if (!style || style.enabled === false) return { prompt: String(prompt ?? ""), negative: String(negative ?? ""), style: null };
  const basePrompt = String(prompt ?? "");
  let outPrompt;
  if (style.prompt.includes("{{prompt}}")) outPrompt = style.prompt.split("{{prompt}}").join(basePrompt);
  else outPrompt = [style.prompt.trim(), basePrompt.trim()].filter(Boolean).join(", ");
  const outNeg = [style.negative.trim(), String(negative ?? "").trim()].filter(Boolean).join(", ");
  return { prompt: outPrompt.trim(), negative: outNeg, style: { id: style.id, name: style.name } };
}

/* ---------------- 通用工具 ---------------- */
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error("操作已取消"), { name: "AbortError" }));
    const t = setTimeout(() => { cleanup(); resolve(); }, ms);
    const onAbort = () => { cleanup(); reject(Object.assign(new Error("操作已取消"), { name: "AbortError" })); };
    const cleanup = () => { clearTimeout(t); signal?.removeEventListener("abort", onAbort); };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
function withTimeout(signal, ms) { const t = AbortSignal.timeout(ms); return signal ? AbortSignal.any([signal, t]) : t; }
function joinUrl(base, suffix) { if (!suffix) return base; if (/^https?:\/\//.test(suffix)) return suffix; return String(base || "").replace(/\/+$/, "") + "/" + String(suffix).replace(/^\/+/, ""); }
function clip(s, max = 1200) { let t = typeof s === "string" ? s : (() => { try { return JSON.stringify(s); } catch { return String(s); } })(); if (t === undefined) t = String(s); return t.length > max ? t.slice(0, max) + "…" : t; }
function firstNum(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }
function dotGet(obj, p) {
  if (!p) return obj;
  let cur = obj;
  for (const seg of String(p).split(".").filter(Boolean)) {
    const m = seg.match(/^([^\[]+)?(?:\[(\d+)\])?$/);
    if (!m) return undefined;
    if (m[1]) cur = cur == null ? undefined : cur[m[1]];
    if (m[2] !== undefined) cur = Array.isArray(cur) ? cur[Number(m[2])] : undefined;
    if (cur === undefined) return undefined;
  }
  return cur;
}
function substitute(value, vars) {
  if (Array.isArray(value)) return value.map((v) => substitute(v, vars));
  if (value && typeof value === "object") { const out = {}; for (const [k, v] of Object.entries(value)) out[k] = substitute(v, vars); return out; }
  if (typeof value === "string") {
    const exact = value.match(/^\{\{([a-zA-Z0-9_]+)\}\}$/);
    if (exact) { const key = exact[1]; return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : value; }
    return value.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (m, key) => Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key] ?? "") : m);
  }
  return value;
}
function defaultHeaders(provider) {
  const headers = { "Content-Type": "application/json", ...asObject(provider.extra?.headers) };
  if (provider.apiKey && !Object.keys(headers).some((k) => k.toLowerCase() === "authorization")) headers.Authorization = "Bearer " + provider.apiKey;
  return headers;
}
function extractTaskId(json, p) { const v = dotGet(json, p); return v == null ? "" : String(v); }
function uniqueFilePath(dir, filename) {
  const base = path.basename(filename || "output");
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  let target = path.join(dir, base);
  for (let i = 1; existsSync(target) && i < 100000; i++) target = path.join(dir, `${stem}-${i}${ext}`);
  return target;
}
function extFromContentType(ct) {
  const s = String(ct || "").toLowerCase();
  if (s.includes("png")) return ".png"; if (s.includes("jpeg") || s.includes("jpg")) return ".jpg"; if (s.includes("webp")) return ".webp";
  if (s.includes("mp4")) return ".mp4"; if (s.includes("webm")) return ".webm"; if (s.includes("gif")) return ".gif";
  return "";
}
function guessExtFromUrl(url, kind) { try { const p = new URL(url).pathname; const e = path.extname(p); if (e && e.length <= 6) return e; } catch { /* ignore */ } return kind === "video" ? ".mp4" : ".png"; }

async function downloadResult(result, kind, outputDir, prefix, index, signal) {
  let buf; let ext = "";
  if (typeof result === "string") {
    if (/^data:/.test(result)) { const m = result.match(/^data:([^;]+);base64,(.*)$/s); if (!m) throw new Error("无法解析 data URL 结果"); ext = extFromContentType(m[1]) || (kind === "video" ? ".mp4" : ".png"); buf = Buffer.from(m[2], "base64"); }
    else { const r = await fetch(result, { signal: withTimeout(signal, 180000) }); if (!r.ok) throw new Error(`下载生成结果失败（${r.status}）`); buf = Buffer.from(await r.arrayBuffer()); ext = extFromContentType(r.headers.get("content-type")) || guessExtFromUrl(result, kind); }
  } else if (result && typeof result === "object") {
    if (result.url) return await downloadResult(result.url, kind, outputDir, prefix, index, signal);
    if (result.b64_json || result.base64) { const b = String(result.b64_json || result.base64).replace(/^data:[^,]+,/, ""); buf = Buffer.from(b, "base64"); ext = kind === "video" ? ".mp4" : ".png"; }
    else if (result.mimeType) { /* unreachable */ }
  }
  if (!buf) throw new Error("无法解析生成结果：" + clip(result, 400));
  await mkdir(outputDir, { recursive: true });
  const name = (prefix || kind) + (index > 0 ? `-${index + 1}` : "") + ext;
  const target = uniqueFilePath(outputDir, name);
  await writeFile(target, buf);
  return target;
}

export function resolveOutputDir(requested, cwd, defaultSub = "media-output") {
  if (typeof requested === "string" && requested.trim() !== "") return path.resolve(cwd || process.cwd(), requested.trim());
  const d = new Date(); const p = (n) => String(n).padStart(2, "0");
  return path.join(cwd || process.cwd(), defaultSub, `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`);
}

/* ---------------- 本地 ComfyUI ---------------- */
function localBase(state) { return (state.local?.baseUrl || "http://127.0.0.1:8188").replace(/\/+$/, ""); }
export async function localStatus(state, signal) {
  try {
    const r = await fetch(localBase(state) + "/system_stats", { signal: withTimeout(signal, 5000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    return { online: true, baseUrl: localBase(state), comfyuiVersion: j?.system?.comfyui_version ?? null, devices: j?.devices ?? [] };
  } catch (e) { return { online: false, baseUrl: localBase(state), error: String(e?.message ?? e) }; }
}
async function nodeChoices(base, node, signal) {
  try { const r = await fetch(base + "/object_info/" + encodeURIComponent(node), { signal: withTimeout(signal, 15000) }); if (!r.ok) return []; const j = await r.json(); const spec = j?.[node]?.input?.required || {}; const out = {}; for (const [k, v] of Object.entries(spec)) out[k] = Array.isArray(v) && Array.isArray(v[0]) ? v[0] : []; return out; } catch { return {}; }
}
export async function localDiscovery(state, signal) {
  const base = localBase(state);
  const [ckpt, unet, clip, vae, lora] = await Promise.all([
    nodeChoices(base, "CheckpointLoaderSimple", signal), nodeChoices(base, "UNETLoader", signal),
    nodeChoices(base, "CLIPLoader", signal), nodeChoices(base, "VAELoader", signal), nodeChoices(base, "LoraLoader", signal)
  ]);
  const avail = {
    checkpoints: asArray(ckpt.ckpt_name).map(String), unets: asArray(unet.unet_name).map(String),
    clips: asArray(clip.clip_name).map(String), clipTypes: asArray(clip.type).map(String),
    vaes: asArray(vae.vae_name).map(String), loras: asArray(lora.lora_name).map(String)
  };
  return avail;
}
export async function localRefresh(statePath, signal) {
  const st = loadState(statePath);
  const status = await localStatus(st, signal);
  if (!status.online) throw new Error("本地 ComfyUI 不可达：" + status.error);
  st.local.available = await localDiscovery(st, signal);
  saveState(statePath, st);
  return { status, available: st.local.available };
}
export function localUpdate(statePath, patch) {
  withState(statePath, (s) => {
    if (patch.baseUrl !== undefined) s.local.baseUrl = cleanStr(patch.baseUrl) || s.local.baseUrl;
    if (patch.model !== undefined) { s.local.model = cleanStr(patch.model); if (patch.modelKind === "unet" || patch.modelKind === "checkpoint") s.local.modelKind = patch.modelKind; else if (s.local.available?.checkpoints?.includes(s.local.model)) s.local.modelKind = "checkpoint"; }
    if (patch.modelKind === "checkpoint" || patch.modelKind === "unet") s.local.modelKind = patch.modelKind;
    if (patch.params && typeof patch.params === "object") { for (const k of ["steps","cfg","sampler","scheduler","width","height"]) if (patch.params[k] !== undefined) s.local.params[k] = patch.params[k]; }
  });
  return loadState(statePath).local;
}
export function setDefaultBackend(statePath, kind, target) {
  withState(statePath, (s) => { if (kind !== "image" && kind !== "video") throw new Error("kind 必须是 image 或 video"); if (target !== "local" && !s.providers.some((p) => p.id === target && p.kind === kind)) throw new Error("找不到对应类型的平台：" + target); s.defaults[kind] = target; });
}

async function uploadImage(state, imagePath, signal) {
  const buf = await readFile(imagePath); const ext = path.extname(imagePath).toLowerCase() || ".png";
  const type = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
  const form = new FormData(); form.append("image", new Blob([buf], { type }), "upload" + ext);
  const r = await fetch(localBase(state) + "/upload/image", { method: "POST", body: form, signal: withTimeout(signal, 60000) });
  if (!r.ok) throw new Error(`上传图片到 ComfyUI 失败（${r.status}）`);
  const j = await r.json();
  return j.subfolder ? `${j.subfolder}/${j.name}` : j.name;
}
async function uploadImageCloud(imagePath) { const buf = await readFile(imagePath); const ext = path.extname(imagePath).toLowerCase(); const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png"; return `data:${mime};base64,${buf.toString("base64")}`; }

function autoCheckpointGraph(state, { prompt, negative, seed, width, height, steps, cfg, sampler, scheduler, prefix }) {
  const model = state.local.model;
  if (!model) throw new Error("本地未选择模型：请先在面板或 media_config 里刷新并选择 checkpoint。");
  if (state.local.modelKind === "unet") throw new Error("当前选中的是 UNET 模型；请切换到 checkpoint，或使用自定义 API 工作流（media_workflow）。");
  const p = state.local.params;
  return {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: model } },
    "2": { class_type: "CLIPSetLastLayer", inputs: { stop_at_clip_layer: -2, clip: ["1", 1] } },
    "3": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["2", 0] } },
    "4": { class_type: "CLIPTextEncode", inputs: { text: negative || "", clip: ["2", 0] } },
    "5": { class_type: "EmptyLatentImage", inputs: { width: Number(width ?? p.width ?? 1024), height: Number(height ?? p.height ?? 1024), batch_size: 1 } },
    "6": { class_type: "KSampler", inputs: { seed, steps: Number(steps ?? p.steps ?? 20), cfg: Number(cfg ?? p.cfg ?? 6), sampler_name: String(sampler ?? p.sampler ?? "euler"), scheduler: String(scheduler ?? p.scheduler ?? "normal"), denoise: 1.0, model: ["1", 0], positive: ["3", 0], negative: ["4", 0], latent_image: ["5", 0] } },
    "7": { class_type: "VAEDecode", inputs: { samples: ["6", 0], vae: ["1", 2] } },
    "8": { class_type: "SaveImage", inputs: { filename_prefix: prefix, images: ["7", 0] } }
  };
}
async function comfySubmit(state, graph, signal, timeoutMs = 300000) {
  const base = localBase(state);
  const res = await fetch(base + "/prompt", { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ prompt: graph, client_id: randomUUID() }), signal: withTimeout(signal, 30000) });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { throw new Error(`ComfyUI /prompt 返回非 JSON（${res.status}）：${text.slice(0, 400)}`); }
  const ne = json?.node_errors; const hasNe = ne && typeof ne === "object" && Object.keys(ne).length > 0;
  if (!res.ok || json?.error || hasNe) throw new Error("ComfyUI 拒绝了工作流：" + clip({ error: json?.error, node_errors: ne }, 1200));
  const promptId = json?.prompt_id; if (!promptId) throw new Error("ComfyUI 未返回 prompt_id；无法获取结果");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(1500, signal);
    let hist; try { const r = await fetch(base + "/history/" + encodeURIComponent(promptId), { signal: withTimeout(signal, 10000) }); if (!r.ok) continue; hist = await r.json(); } catch (e) { if (e?.name === "AbortError") throw e; continue; }
    const entry = hist?.[promptId]; if (!entry) continue;
    if (entry.status?.status_str === "error") {
      let msg = "ComfyUI 执行失败"; for (const m of entry.status?.messages || []) if (Array.isArray(m) && m[0] === "execution_error") msg += `（节点 ${m[1]?.node_id ?? "?"}/${m[1]?.node_type ?? "?"}：${m[1]?.exception_message ?? "?"}）`;
      throw new Error(msg);
    }
    const outputs = entry.outputs || {}; const items = [];
    for (const [nodeId, out] of Object.entries(outputs)) for (const [k, arr] of Object.entries(asObject(out))) if (Array.isArray(arr)) for (const it of arr) if (it && typeof it === "object" && typeof it.filename === "string") items.push({ nodeId, key: k, filename: it.filename, subfolder: it.subfolder || "", type: it.type || "output" });
    if (items.length === 0) throw new Error("ComfyUI 返回成功但没有输出文件；请确认工作流包含 SaveImage / SaveVideo 等保存节点。");
    return { promptId, items };
  }
  throw new Error(`等待 ComfyUI 超时（${Math.round(timeoutMs / 1000)} 秒）`);
}
async function downloadComfyItems(state, items, outputDir, prefix, signal) {
  await mkdir(outputDir, { recursive: true }); const files = []; const base = localBase(state);
  for (let i = 0; i < items.length; i++) {
    const it = items[i]; const q = `filename=${encodeURIComponent(it.filename)}&subfolder=${encodeURIComponent(it.subfolder)}&type=${encodeURIComponent(it.type)}`;
    const r = await fetch(base + "/view?" + q, { signal: withTimeout(signal, 180000) }); if (!r.ok) throw new Error(`下载 ComfyUI 输出失败（${r.status}）：${it.filename}`);
    const buf = Buffer.from(await r.arrayBuffer()); const ext = path.extname(it.filename) || ".png"; const name = (prefix || "output") + (i > 0 ? `-${i + 1}` : "") + ext;
    const target = uniqueFilePath(outputDir, name); await writeFile(target, buf); files.push(target);
  }
  return files;
}
export function workflowAdd(statePath, input) {
  let graph = input.graph;
  if (typeof graph === "string") { try { graph = JSON.parse(graph); } catch { throw new Error("工作流 graph 不是合法 JSON"); } }
  if (!graph || typeof graph !== "object" || Array.isArray(graph)) throw new Error("graph 必须是 API 格式的节点对象");
  let id = "";
  withState(statePath, (s) => { const item = { id: uid("workflow"), name: cleanStr(input.name) || "未命名工作流", kind: input.kind === "video" ? "video" : "image", graph, note: String(input.note ?? "") }; s.workflows.push(item); id = item.id; });
  return loadState(statePath).workflows.find((w) => w.id === id);
}
export function workflowRemove(statePath, id) { withState(statePath, (s) => { s.workflows = s.workflows.filter((w) => w.id !== id); }); return { removed: id }; }
export function workflowList(state) { return normalizeState(state).workflows.map((w) => ({ id: w.id, name: w.name, kind: w.kind, note: w.note, nodeCount: Object.keys(w.graph || {}).length })); }

async function localGenerate(state, args, signal) {
  const base = localBase(state);
  let graph; let workflowName = "";
  const wf = args.workflowId ? state.workflows.find((w) => w.id === args.workflowId) : null;
  if (args.workflowId && !wf) throw new Error("找不到本地工作流：" + args.workflowId);
  if (wf) {
    workflowName = wf.name;
    let imageRef = "";
    if (args.image) { if (String(wf.graph ? JSON.stringify(wf.graph) : "").includes("{{")) imageRef = await uploadImage(state, args.image, signal); else imageRef = await uploadImage(state, args.image, signal); }
    const vars = { prompt: args.prompt ?? "", negative: args.negative ?? "", seed: args.seed, width: args.width, height: args.height, steps: args.steps, cfg: args.cfg, sampler: args.sampler, scheduler: args.scheduler, model: state.local.model || "", duration: args.duration, image: imageRef, filenamePrefix: args.filenamePrefix || "media-studio" };
    graph = substitute(wf.graph, vars);
  } else {
    if (args.kind === "video") throw new Error("本地视频生成需要先在 media_workflow 里添加你的 API 格式工作流（含 {{prompt}} 等占位符），不会内置任何视频工作流。");
    if (!state.local.model) { const avail = await localDiscovery(state, signal); if (avail.checkpoints.length) { state.local.model = avail.checkpoints[0]; state.local.modelKind = "checkpoint"; } else throw new Error("本地没有可用 checkpoint；请先在面板连接本地 API 并选择模型。"); }
    graph = autoCheckpointGraph(state, { prompt: args.prompt, negative: args.negative, seed: args.seed, width: args.width, height: args.height, steps: args.steps, cfg: args.cfg, sampler: args.sampler, scheduler: args.scheduler, prefix: args.filenamePrefix || "media-studio" });
  }
  const res = await comfySubmit(state, graph, signal, args.timeoutMs || 300000);
  const files = await downloadComfyItems(state, res.items, args.outputDir, args.filenamePrefix || "output", signal);
  return { backend: "local", provider: "local", workflow: workflowName || "auto", promptId: res.promptId, files };
}

/* ---------------- 云端平台 ---------------- */
export function providerPublic(p) { const { apiKey, ...rest } = p; return { ...rest, hasApiKey: !!apiKey }; }
export function providerAdd(statePath, input) {
  if (input.kind !== "image" && input.kind !== "video") throw new Error("kind 必须是 image 或 video");
  if (input.protocol !== "openai-images" && input.protocol !== "async-task") throw new Error("protocol 必须是 openai-images 或 async-task");
  let id = "";
  withState(statePath, (s) => {
    const item = { id: cleanStr(input.id) || uid("provider"), name: cleanStr(input.name) || "未命名平台", kind: input.kind, protocol: input.protocol, baseUrl: cleanStr(input.baseUrl), apiKey: typeof input.apiKey === "string" ? input.apiKey : "", model: cleanStr(input.model), models: asArray(input.models).filter((m) => typeof m === "string" && m.trim() !== ""), extra: asObject(input.extra) };
    if (item.model && !item.models.includes(item.model)) item.models.push(item.model);
    s.providers.push(item); id = item.id;
  });
  return providerPublic(loadState(statePath).providers.find((p) => p.id === id));
}
export function providerUpdate(statePath, id, patch) {
  withState(statePath, (s) => {
    const p = s.providers.find((x) => x.id === id); if (!p) throw new Error("找不到平台：" + id);
    for (const k of ["name", "baseUrl", "model", "kind", "protocol"]) if (patch[k] !== undefined) p[k] = cleanStr(patch[k]) || p[k];
    if (patch.apiKey !== undefined && !(patch.apiKey === "" && !patch.clearApiKey)) p.apiKey = String(patch.apiKey);
    if (patch.clearApiKey === true) p.apiKey = "";
    if (Array.isArray(patch.models)) p.models = patch.models.filter((m) => typeof m === "string" && m.trim() !== "");
    if (patch.extra !== undefined) p.extra = asObject(patch.extra);
    if (patch.model && !p.models.includes(patch.model)) p.models.push(patch.model);
  });
  return providerPublic(loadState(statePath).providers.find((p) => p.id === id));
}
export function providerRemove(statePath, id) { withState(statePath, (s) => { s.providers = s.providers.filter((p) => p.id !== id); for (const k of ["image", "video"]) if (s.defaults[k] === id) s.defaults[k] = "local"; }); return { removed: id }; }
export function providerSelectModel(statePath, id, model) {
  const m = cleanStr(model); if (!m) throw new Error("model 不能为空");
  withState(statePath, (s) => { const p = s.providers.find((x) => x.id === id); if (!p) throw new Error("找不到平台：" + id); p.model = m; if (!p.models.includes(m)) p.models.push(m); });
  return providerPublic(loadState(statePath).providers.find((p) => p.id === id));
}
export async function providerRefreshModels(statePath, id, signal) {
  const st = loadState(statePath); const p = st.providers.find((x) => x.id === id); if (!p) throw new Error("找不到平台：" + id);
  const url = p.extra?.modelsUrl ? joinUrl(p.baseUrl, p.extra.modelsUrl) : joinUrl(p.baseUrl, "/models");
  const r = await fetch(url, { headers: defaultHeaders(p), signal: withTimeout(signal, 30000) });
  if (!r.ok) throw new Error(`获取模型列表失败（${r.status}）：` + (await r.text()).slice(0, 300));
  const j = await r.json();
  const ids = [];
  for (const item of asArray(j.data)) { const id = item?.id ?? item?.model ?? item?.name; if (typeof id === "string" && id) ids.push(id); }
  for (const item of asArray(j.models)) { const id = typeof item === "string" ? item : item?.id ?? item?.name; if (typeof id === "string" && id) ids.push(id); }
  if (ids.length === 0) throw new Error("模型列表为空：可在面板里手动添加模型 ID");
  p.models = [...new Set([...p.models, ...ids])];
  saveState(statePath, st);
  return { models: p.models, current: p.model };
}

async function cloudOpenAiImages(p, args, signal) {
  const url = p.extra?.endpoint ? joinUrl(p.baseUrl, p.extra.endpoint) : joinUrl(p.baseUrl, "/images/generations");
  const body = { model: p.model, prompt: args.prompt, n: 1, ...asObject(p.extra?.body) };
  if (args.negative && !(p.extra?.negativeField)) body.prompt = `${args.prompt}\nNegative prompt: ${args.negative}`; else if (args.negative && p.extra?.negativeField) body[p.extra.negativeField] = args.negative;
  if (p.extra?.includeSize !== false) { const w = args.width ?? 1024, h = args.height ?? 1024; body.size = `${w}x${h}`; }
  if (args.seed !== undefined && p.extra?.seedField) body[p.extra.seedField] = args.seed;
  const r = await fetch(url, { method: "POST", headers: defaultHeaders(p), body: JSON.stringify(body), signal: withTimeout(signal, 180000) });
  const text = await r.text(); let j; try { j = JSON.parse(text); } catch { throw new Error(`云端图片接口返回非 JSON（${r.status}）：${text.slice(0, 300)}`); }
  if (!r.ok) throw new Error(`云端图片接口错误（${r.status}）：` + clip(j?.error ?? j, 600));
  const data = Array.isArray(j?.data) ? j.data : Array.isArray(j?.images) ? j.images : [];
  const results = [];
  for (const item of data) { if (item?.url) results.push(item.url); else if (item?.b64_json) results.push({ b64_json: item.b64_json }); }
  if (results.length === 0) throw new Error("云端图片接口没有返回图片：" + clip(j, 500));
  return results;
}

async function cloudAsyncTask(p, args, signal) {
  const ex = asObject(p.extra);
  const submitUrl = ex.submitUrl ? joinUrl(p.baseUrl, ex.submitUrl) : joinUrl(p.baseUrl, "/v1/generate");
  const vars = { prompt: args.prompt ?? "", negative: args.negative ?? "", model: p.model, width: args.width, height: args.height, duration: args.duration, seed: args.seed, image: args.image || "", apiKey: p.apiKey || "" };
  const headers = defaultHeaders(p);
  let bodyTemplate = ex.submitBody;
  if (bodyTemplate === undefined) bodyTemplate = { model: "{{model}}", prompt: "{{prompt}}", negative_prompt: "{{negative}}", width: "{{width}}", height: "{{height}}", duration: "{{duration}}" };
  const bodyVal = substitute(bodyTemplate, vars);
  const r = await fetch(submitUrl, { method: String(ex.submitMethod || "POST").toUpperCase(), headers, body: typeof bodyVal === "string" ? bodyVal : JSON.stringify(bodyVal), signal: withTimeout(signal, 60000) });
  const text = await r.text(); let j; try { j = JSON.parse(text); } catch { throw new Error(`云端提交接口返回非 JSON（${r.status}）：${text.slice(0, 300)}`); }
  if (!r.ok) throw new Error(`云端提交失败（${r.status}）：` + clip(j?.error ?? j, 600));
  const taskId = extractTaskId(j, ex.taskIdPath || "id");
  if (!taskId) throw new Error("云端响应里没有找到任务 ID：" + clip(j, 400));
  const pollUrl = ex.pollUrl ? joinUrl(p.baseUrl, ex.pollUrl.replace(/\{\{taskId\}\}/g, encodeURIComponent(taskId)).replace(/\{\{id\}\}/g, encodeURIComponent(taskId))) : joinUrl(p.baseUrl, "/v1/tasks/" + encodeURIComponent(taskId));
  const success = asArray(ex.successValues).map(String); const fail = asArray(ex.failValues).map(String);
  const successSet = new Set((success.length ? success : ["succeeded", "success", "completed", "done", "finished"]).map((s) => s.toLowerCase()));
  const failSet = new Set((fail.length ? fail : ["failed", "error", "canceled", "cancelled"]).map((s) => s.toLowerCase()));
  const deadline = Date.now() + (Number(ex.timeoutSeconds) > 0 ? Number(ex.timeoutSeconds) : 600) * 1000;
  let last = null;
  while (Date.now() < deadline) {
    await sleep(Math.max(1000, Number(ex.pollIntervalMs) || 4000), signal);
    const pr = await fetch(pollUrl, { method: String(ex.pollMethod || "GET").toUpperCase(), headers: defaultHeaders(p), signal: withTimeout(signal, 30000) });
    const pt = await pr.text(); let pj; try { pj = JSON.parse(pt); } catch { if (!pr.ok) throw new Error(`云端查询失败（${pr.status}）：${pt.slice(0, 300)}`); continue; }
    if (!pr.ok) throw new Error(`云端查询失败（${pr.status}）：` + clip(pj?.error ?? pj, 500));
    last = pj;
    const status = String(dotGet(pj, ex.statusPath || "status") ?? "").toLowerCase();
    if (failSet.has(status)) throw new Error(`云端任务失败（${status}）：` + clip(pj?.error ?? pj, 500));
    if (status && successSet.has(status) || !ex.statusPath) {
      const rp = ex.resultPath || "data"; const raw = dotGet(pj, rp); const val = raw !== undefined ? raw : pj;
      const list = Array.isArray(val) ? val : [val]; const out = [];
      for (const item of list) { if (typeof item === "string") out.push(item); else if (item && typeof item === "object") { if (typeof item.url === "string") out.push(item.url); else if (typeof item.b64_json === "string") out.push({ b64_json: item.b64_json }); else if (typeof item.video_url === "string") out.push(item.video_url); else if (typeof item.image_url === "string") out.push(item.image_url); } }
      if (out.length) return out;
      if (status && successSet.has(status)) throw new Error("任务成功但未按 resultPath 找到结果：" + clip(pj, 500));
    }
  }
  throw new Error("云端任务等待超时；最后状态：" + clip(last, 400));
}

async function cloudGenerate(state, provider, args, signal) {
  if (args.kind !== provider.kind) throw new Error(`平台「${provider.name}」是 ${provider.kind} 类型，不能用于 ${args.kind} 生成`);
  if (!provider.model) throw new Error(`平台「${provider.name}」尚未选择模型；请在面板或 media_provider 中切换模型。`);
  const vars = { prompt: args.prompt, negative: args.negative || "", model: provider.model, width: args.width, height: args.height, duration: args.duration, seed: args.seed, image: args.image || "" };
  let results;
  if (provider.protocol === "openai-images") {
    if (provider.kind !== "image") throw new Error("openai-images 协议仅支持 image；视频请使用 async-task 协议。");
    results = await cloudOpenAiImages(provider, { ...args, seed: args.seed }, signal);
  } else if (provider.protocol === "async-task") {
    results = await cloudAsyncTask(provider, vars, signal);
  } else throw new Error("不支持的云端协议：" + provider.protocol);
  const files = []; for (let i = 0; i < results.length; i++) files.push(await downloadResult(results[i], args.kind, args.outputDir, args.filenamePrefix || "output", i, signal));
  return { backend: "cloud", provider: provider.id, providerName: provider.name, model: provider.model, protocol: provider.protocol, taskId: null, files };
}

/* ---------------- 对外主入口 ---------------- */
export async function generateMedia(statePath, input, signal) {
  const state = loadState(statePath);
  const kind = input.kind === "video" ? "video" : "image";
  if (!cleanStr(input.prompt)) throw new Error("prompt 不能为空");
  const applied = applyStyle(state, { prompt: input.prompt, negative: input.negative, styleId: input.styleId });
  const args = { ...input, kind, prompt: applied.prompt, negative: applied.negative };
  delete args.styleId;
  args.seed = input.seed !== undefined && input.seed !== null ? Number(input.seed) : randomInt(0, 2 ** 48 - 1);
  if (!Number.isInteger(args.seed) || args.seed < 0) throw new Error("seed 必须是非负整数");
  if (args.image !== undefined && args.image !== null && args.image !== "") {
    const fsPath = path.resolve(process.cwd(), String(args.image));
    if (!existsSync(fsPath)) throw new Error("找不到输入图片：" + fsPath);
    args.image = kind === "image" && input.provider && input.provider !== "local" ? await uploadImageCloud(fsPath) : fsPath;
    args.imagePath = fsPath;
  } else args.image = "";
  let target = cleanStr(input.provider) || state.defaults[kind] || "local";
  let result;
  if (target === "local" || !state.providers.some((p) => p.id === target)) {
    if (target !== "local") {
      const fallback = state.defaults[kind]; if (fallback && fallback !== "local" && state.providers.some((p) => p.id === fallback)) target = fallback; else throw new Error("找不到平台：" + input.provider);
    }
    if (state.local.model === "") { try { const avail = await localDiscovery(state, signal); state.local.available = avail; if (!state.local.model && avail.checkpoints.length) { state.local.model = avail.checkpoints[0]; state.local.modelKind = "checkpoint"; saveState(statePath, state); } } catch { /* ignore discovery failure; localGenerate will report */ } }
    result = await localGenerate(state, { ...args, outputDir: input.outputDir }, signal);
  } else {
    const provider = state.providers.find((p) => p.id === target);
    if (provider.kind !== kind) throw new Error(`平台「${provider.name}」是 ${provider.kind} 类型，不能用于 ${kind} 生成`);
    result = await cloudGenerate(state, provider, { ...args, outputDir: input.outputDir }, signal);
  }
  return { ok: true, kind, prompt: args.prompt, negative: args.negative, seed: args.seed, style: applied.style, outputDir: input.outputDir, ...result };
}
