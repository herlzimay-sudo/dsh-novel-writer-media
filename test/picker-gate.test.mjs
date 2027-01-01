// dsh-plugin-picker 会话级 gate 回归测试（本地修复：picker-gate-1）
// 运行：node test/picker-gate.test.mjs
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "nw-picker-gate-"));
const stateFile = join(dir, "state.json");
writeFileSync(stateFile, JSON.stringify({
  enabled: true,
  tools: {},
  features: { rawWriting: true, chatWriting: true, fallbackPromptHint: true },
}));
process.env.DSH_NOVEL_WRITER_STATE = stateFile;

const { apply } = await import("../lib/index.js");
const { RAW_WRITING_PROMPT, CHAT_WRITING_PROMPT, FALLBACK_PROMPT_HINT } = await import("../lib/prompts.js");

function mount() {
  const sections = new Map();
  const ctx = {
    tools: { register() {} },
    systemPrompt: { section(def) { sections.set(def.name, def); } },
    on() {},
    inject() {},
    get() { return undefined; },
  };
  apply(ctx, {});
  return sections;
}

const sections = mount();
const base = sections.get("novel-writing");
const raw = sections.get("novel-writing:raw-writing");
const chat = sections.get("novel-writing:chat-writing");
assert.ok(base && raw && chat, "three prompt sections must be registered");

const KEY = Symbol.for("dsh-plugin-picker.gate.v1");
const context = { session: { id: "session-test" }, scope: "scope-test" };
const previous = globalThis[KEY];

// 1) picker 未安装：保持原行为
delete globalThis[KEY];
assert.equal(raw.text(context), RAW_WRITING_PROMPT);
assert.equal(chat.text(context), CHAT_WRITING_PROMPT);
assert.ok(base.text(context).startsWith(FALLBACK_PROMPT_HINT));

// 2) picker 已安装但本会话未勾选：三段全部为空（DSH 撤回注入）
let seen = null;
globalThis[KEY] = { version: 1, isPluginEnabled(ids, ctx) { seen = { ids, ctx }; return false; } };
for (const s of [base, raw, chat]) assert.equal(s.text(context), "");
assert.deepEqual([...seen.ids], ["dsh-novel-writer", "novel-writer", "dsh-novel-writer-media", "novel-writer-media"]);
assert.equal(seen.ctx, context);

// 3) picker 已勾选：恢复注入
globalThis[KEY] = { version: 1, isPluginEnabled() { return true; } };
assert.equal(raw.text(context), RAW_WRITING_PROMPT);
assert.equal(chat.text(context), CHAT_WRITING_PROMPT);
assert.ok(base.text(context).startsWith(FALLBACK_PROMPT_HINT));

// 4) gate 抛错：按未开启处理
globalThis[KEY] = { version: 1, isPluginEnabled() { throw new Error("boom"); } };
for (const s of [base, raw, chat]) assert.equal(s.text(context), "");

// 5) gate 契约版本不符：按未开启处理
globalThis[KEY] = { version: 0, isPluginEnabled() { return true; } };
for (const s of [base, raw, chat]) assert.equal(s.text(context), "");

// 6) 没有会话身份：picker 自己 fail closed，插件也不注入
globalThis[KEY] = { version: 1, isPluginEnabled(ids, ctx) { return Boolean(ctx && ctx.session); } };
assert.equal(raw.text(undefined), "");
assert.equal(raw.text({}), "");

if (previous === undefined) delete globalThis[KEY]; else globalThis[KEY] = previous;
rmSync(dir, { recursive: true, force: true });
console.log("picker-gate tests passed (6/6)");
