import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseScript } from "../lib/tools/script.js";
import { styleAdd, listStyles, loadState, applyStyle } from "../lib/media/engine.js";

const sample = [
  "# 雨夜",
  "",
  "[00:00-00:04] 镜头 1 | 景别: 大远景 | 机位: 俯拍 | 运镜: 缓推 | 人物: 林渊",
  "画面：雨夜霓虹街道，林渊撑伞站在路口",
  "音效：雨声",
  "视频提示词：cinematic rainy neon street at night",
  "[00:04-00:08] 镜头 2 | 景别: 特写 | 机位: 平视 | 运镜: 固定 | 人物: 林渊",
  "画面：林渊抬起眼睛看向镜头",
  "台词：林渊：「这一次，我不会再迟到。」",
  ""
].join("\n");
const parsed = parseScript(sample);
assert.deepEqual(parsed.errors, []);
assert.equal(parsed.shots.length, 2);
assert.equal(parsed.totalDuration, 8);
assert.equal(parsed.shots[0].duration, 4);
assert.equal(parsed.shots[0].shotSize, "大远景");
assert.equal(parsed.shots[0].camera, "俯拍");
assert.equal(parsed.shots[0].movement, "缓推");
assert.equal(parsed.shots[0].characters, "林渊");
assert.equal(parsed.shots[0].videoPrompt, "cinematic rainy neon street at night");
assert.equal(parsed.shots[1].dialogue, "林渊：「这一次，我不会再迟到。」");
assert.ok(parsed.shots[1].videoPrompt.includes("特写"));

const overlap = parseScript("[00:00-00:05] 镜1 | 景别: 特写\n画面：a\n[00:04-00:08] 镜2\n画面：b");
assert.ok(overlap.errors.some((e) => e.includes("重叠")));
const bad = parseScript("[00:05-00:03] 镜1\n画面：a");
assert.ok(bad.errors.some((e) => e.includes("结束时间")));
const empty = parseScript("just prose, no timestamp");
assert.ok(empty.errors.length > 0);
const gap = parseScript("[00:02-00:04] 镜1\n画面：a\n[00:06-00:08] 镜2\n画面：b");
assert.ok(gap.warnings.some((w) => w.includes("空档")));
assert.ok(gap.warnings.some((w) => w.includes("00:00")));

const temp = mkdtempSync(path.join(os.tmpdir(), "nw-media-test-"));
const statePath = path.join(temp, "state.json");
styleAdd(statePath, { name: "固定画风", prompt: "fixed style, {{prompt}}", negative: "lowres", activate: true });
assert.equal(listStyles(loadState(statePath)).styles.length, 1);
const st = loadState(statePath);
assert.ok(st.activeStyleId);
const applied = applyStyle(st, { prompt: "a cat", negative: "blurry" });
assert.equal(applied.prompt, "fixed style, a cat");
assert.equal(applied.negative, "lowres, blurry");
console.log("dsh-novel-writer-media tests passed (script parser + media styles)");
