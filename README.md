# 🎬 dsh-novel-writer-media — 写作助手 · 配图配视频版（兼容版）

DeepSeek Harness 的 **dsh-novel-writer 写作助手配图配视频版本**。上游作者：[siweina](https://github.com/siweina)；本仓库初始作者：[herlzimay-sudo](https://github.com/herlzimay-sudo)，与 siweina 共同维护的兼容分支。以写作助手为主体，保留原有 9 个小说写作工具与侧边栏，并新增：

- **配图 / 配视频**：`novel_media` 工具，可接本地 ComfyUI 或云端图像/视频生成 API，给文章配图直接存到 `novels/<书名>/<章节>-配图/`。
- **固定风格提示词**：手动配置一套固定风格（正向前缀/负面词），激活后每次配图自动套用，并在系统提示里提醒 AI 遵守；类似词表。
- **剧本写作**：`novel_script` 工具 + `novel-screenplay` 技能。用 `[mm:ss-mm:ss]` 时间戳和镜头调度（景别/机位/运镜/人物/画面/台词/音效/视频提示词）写剧本，时间戳即视频时长；支持逐镜 `render` 生成视频。
- **侧边栏**：原有「写作助手」按钮保留，另加“配图配视频”按钮，用于管理本地/云端平台、模型切换、固定风格与本地自定义工作流。

## 安装

```powershell
dsh plugin --profile desktop add github:herlzimay-sudo/dsh-novel-writer-media#media
```

本地开发：

```powershell
dsh plugin --profile desktop add link:D:\修复用工作区\dsh-novel-writer-media
```

> 本版本与原版 `dsh-novel-writer` 的工具名相同（`novel_*`）；启用本版本时请停用原版写作助手，避免工具重名。

## 新增工具

| 工具 | 作用 |
| --- | --- |
| `novel_media` | 配图/配视频、固定风格提示词、本地与云端平台配置与模型切换（详见 `MEDIA-COMPAT.md`）。 |
| `novel_script` | 剧本指南/列表/读取/保存/分镜解析/删除/逐镜渲染视频。 |

### `novel_media` 常用动作

- `illustrate`：`{ book, chapter, prompt, name?, styleId?, provider? }` → 默认保存到 `<书目录>/<章节>-配图/`，可把第一张图命名为 `name.png`。
- `generate_image` / `generate_video`：通用生成。
- `styles` / `style_add` / `style_update` / `style_delete` / `style_use`：管理固定风格提示词集。
- `status` / `local_refresh` / `local_save` / `provider_*` / `default_set` / `workflow_*`：管理本地 ComfyUI 与云端平台。

### `novel_script` 剧本格式

```
[00:00-00:05] 镜头 1 | 景别: 特写 | 机位: 平视 | 运镜: 缓推 | 人物: 角色A
画面：这一镜具体拍到什么（主体、动作、环境、光线）
台词：角色A：「……」（可省略）
音效：环境声/配乐（可省略）
视频提示词：给视频模型的提示词（可省略）
```

- 每镜必须由 `[mm:ss-mm:ss]`（或 `hh:mm:ss` 形式）开头；相邻镜头需首尾相接，时间差即视频时长。
- 保存路径：`.novel-writer/scripts/<书名>/<剧本名>.md`；工具会校验重叠/倒序/总时长。
- `novel_script({ action: "render", book, name, shot: 1 })` 或 `all:true` 逐镜生成视频（需先在“配图配视频”面板或 `novel_media` 配好视频后端）。

## 作者与来源

- 初始作者：[herlzimay-sudo](https://github.com/herlzimay-sudo)
- 上游 / 共同作者：[siweina](https://github.com/siweina)
- 上游仓库：[siweina/dsh-novel-writer](https://github.com/siweina/dsh-novel-writer)；本仓库是同源兼容分支，保留上游全部写作功能，并包含 `dsh-plugin-picker` 会话开关兼容修复。
- 媒体引擎说明见 [MEDIA-COMPAT.md](./MEDIA-COMPAT.md)；配图视频引擎与纯净版 `dsh-media-studio` 共用同一份实现。

---

## 核心能力

- **9 工具 schema 压半（约 6.7 KB）**：22 个细碎入口收敛为 9 个正交领域工具，用 `action` / `mode` / `section` 分发；工具名更少、描述更短，客户端每轮加载的 schema 与选择成本显著下降。
- **系统提示默认 0 token**：日常工作流不再由 `lib/prompts.js` 重复注入，统一由 `skills/novel-writing/SKILL.md` 承载；只有用户开启可选写作模式或宿主兜底提示时才注入对应文本。
- **`Median + MAD` 同书稳健自比**：六维文笔基线以同书中位数和 MAD 为核心，极端章节不再把均值与标准差拉偏；对照样本 **`n < 5` 时显式采用保守回退尺度**，并在返回说明中披露。
- **无标签 512 维同书语义气质云**：`auditChapterToneDrift` 用同书参考块向量的归一化质心和 Median/MAD 估计目标章漂移，返回 Top-3 最近原著锚段与 Top-2 偏离块；**不再生成 12 轴主观氛围标签**，氛围理解交还宿主大模型结合上下文判断。
- **客观分析与写作判断分离**：`novel_style(action="analyze")` 只输出九类句式、句长节奏、风格指纹与密度；`novel_review` 负责定位、复测、连贯性审计和对抗性审计，不生成改写正文。
- **本地优先与安全维护**：语义检索、风格测量与向量审计均在本机完成；按书删除默认预览并移入回收站，诊断报告只含元数据，可安全分享。

> **语言范围说明**：词表、语用规范、句式规则与随包中文语义模型均面向中文小说语料构建与调优，目前不支持英文等非中文作品分析。

---

## 安装与快速上手

### 1. 安装（DSH 插件）

```sh
dsh plugin add dsh-novel-writer                     # 方式一：npm（推荐，指定配置加 --profile <名称>）
dsh plugin add github:siweina/dsh-novel-writer#main # 方式二：GitHub
```

要求 **Node.js ≥ 22.13**、**DSH ≥ 0.1.1-rc.2**。安装后重启 DSH，左栏主导航会出现「写作助手功能」入口。不用 DSH 可直接走 [MCP 服务器](#mcp-服务器非-dsh-用户)。

### 2. 一章完整闭环

将章节文件放入 `novels/<书名>/`（如 `第01章.md`、`第02章.md`），在对话里按顺序说：

| 步骤 | 你说什么 | 调用工具 | 拿到什么 |
|---|---|---|---|
| ① **定位** | 「看看书库里有哪些书」 | `novel_library(action="books")` | 作品、章数与总字数 |
| ② **取材料** | 「给下一章取材料」 | `novel_brief` | 承接口、大纲、人物、伏笔、用语、基线、锚段与禁用清单 |
| ③ **动笔** | 「写入第 N 章」 | `novel_write(mode="chapter")` | 正式章节文件；聊天模式用 `mode="draft"` 分段提交 |
| ④ **自检** | 「自检第 N 章」 | `novel_review(action="check")` | 风格相似度、偏差清单、六维对照与语义气质云 |
| ⑤ **改稿** | 「把这章排成改稿清单」 | `novel_review(action="plan")` | 带行号、目标与锚段的有序待办；改完可 `verify` 复测 |
| ⑥ **维护** | 「看看全书结构」 | `novel_plot(action="graph")` | 伏笔跨度、人物缺席、剧情线空档与大纲走偏排查 |

---

## 提供的工具（9 个）

> 各工具完整参数、返回要点与调用示例见 [在线工具文档](https://siweina.github.io/dsh-novel-writer/tools/)。

| 领域 | 工具 | 说明 |
|---|---|---|
| **书库与章节** | `novel_library` | `books` / `chapters` / `read` / `import` / `delete`：作品、章节、分段阅读、导入与回收站维护 |
| **开写包** | `novel_brief` | 写前一次取齐承接口、大纲、人物、伏笔、用语、基线、锚段与禁用清单 |
| **正文写入** | `novel_write` | `chapter` 写正式章节；`draft` 只追加草稿镜像，并按程序阈值返回 `continue` / `ask_user` |
| **质检与改稿台** | `novel_review` | `plan` / `verify` / `mark` / `check` / `continuity` / `audit` / `audit_brief` / `audit_verify` |
| **文风画像** | `novel_style` | `profile` 生成 Median+MAD 六维基线；`analyze` 输出客观句式分布、指纹与密度 |
| **创作资料库** | `novel_bible` | `settings` / `outline` / `lexicon` / `summary` 四个分区维护创作资料 |
| **伏笔与结构图** | `novel_plot` | `list` / `add` / `update` / `resolve` / `scan` / `graph` |
| **语义检索** | `novel_search` | 本地 512 维向量检索，召回相关段落与原著锚段 |
| **系统与诊断** | `novel_system` | `config` 管理 9 工具与功能开关；`diagnose` 输出脱敏体检报告或事件日志 |

## v8.4 → v9.0 工具迁移对照（22 → 9）

| v8.4 工具 | v9.0 入口 | 迁移说明 |
|---|---|---|
| `novel_books`、`novel_chapters`、`novel_read` | `novel_library` | 分别使用 `action="books"` / `"chapters"` / `"read"` |
| `novel_import` | `novel_library` | `action="import"`，保留 `mode="scan" / "apply"` |
| `novel_delete_book` | `novel_library` | `action="delete"` + `deleteAction="preview" / "apply" / "list" / "restore" / "purge"` |
| `novel_chapter_brief` | `novel_brief` | 参数收敛为 `book` / `chapter` / `budget` / `root` |
| `novel_new_chapter`、`novel_draft` | `novel_write` | 分别使用 `mode="chapter"` / `"draft"` |
| `novel_style_check`、`novel_fix_plan`、`novel_continuity_check` | `novel_review` | 使用 `action="check"` / `"plan"` / `"continuity"`；复测与审计动作同入口 |
| `novel_style_report`、`novel_sentence_analysis` | `novel_style` | 分别使用 `action="profile"` / `"analyze"` |
| `novel_settings`、`novel_outline`、`novel_lexicon`、`novel_summary` | `novel_bible` | 分别使用 `section="settings"` / `"outline"` / `"lexicon"` / `"summary"` |
| `novel_plot` | `novel_plot` | 保留工具名，`done` 动作迁移为 `resolve` |
| `novel_semantic_search` | `novel_search` | 参数精简为 `book` / `query` / `top` / `root` |
| `novel_sentence_config`、`novel_diagnose` | `novel_system` | 分别使用 `action="config"` / `"diagnose"` |
| `novel_keywords` | `novel_bible` | 独立词频入口退役；高频候选转用 `section="lexicon", action="scan"` |

---

## MCP 服务器（非 DSH 用户）

包内自带本地 **stdio MCP 服务器**（`mcp/server.mjs`），在 Claude Desktop / Cursor 等客户端的配置文件中使用：

```json
{
  "mcpServers": {
    "dsh-novel-writer": {
      "command": "npx",
      "args": ["-y", "-p", "dsh-novel-writer", "dsh-novel-writer-mcp", "--root", "/你的小说库路径"]
    }
  }
}
```

- 包名（`dsh-novel-writer`）与可执行名（`dsh-novel-writer-mcp`）不同，请保留 `-p` 参数；
- 书库根目录优先级：`--root` > `DSH_NOVEL_WRITER_ROOT` > 当前工作目录；
- `--preset <all|writing|revising|auditing|setup>` 按场景裁剪 `tools/list`，并与 `state.json` 取交集；每个预设都保留 `novel_library` 与防死锁的 `novel_system`；
- 参数中的 `root` 与 `novel_library(action="import")` 的 `src` 默认限制在书库根内（确需导入库外目录时传 `--allow-external-src`）。细节见 [mcp/README.md](./mcp/README.md)。

**独立 Web UI 与 Antigravity 侧栏**：

```sh
npm run ui
node mcp/server.mjs --ui --ui-port 3789 --root /你的小说库路径
node tools/install-antigravity-ui.mjs --apply
```

> 独立 Web UI / Antigravity 侧栏仅面向本机个人单人使用：严格绑定 `127.0.0.1` 回环并校验 `Host` / `Origin`，请勿反代或暴露给他人。

---

## 配置、数据目录与安全边界

**插件配置**：

```yaml
- id: novel-writer
  config:
    root: 'D:/我的小说库'
    allowLanState: false
```

**目录布局**：

- `novels/<书名>/` 存放章节正文；`novels/创作资料/<书名>/` 存放大纲、人物卡与钩子等 Markdown；
- `<书库根>/.novel-writer/cache.sqlite`（WAL 模式）集中存储可重算的派生缓存（逐章六维测量、分析缓存、512 维语义索引与审计向量）；**绝不存放正文**，损坏自动重建，随时可安全删除；
- `<书库根>/.novel-writer/` 其余文件保持可读 JSON：`plots`、`settings`、`packs`、`summaries`、`audits`、`style-reports`、`baseline`、`lexicon`、`drafts`、`analysis` / `embedding` 兼容缓存与 `trash` 回收站；
- 状态目录存放全局开关与本地日志；可通过 `DSH_NOVEL_WRITER_STATE` 覆盖状态文件路径。

**依赖、权限与边界**：

- 运行时依赖：`onnxruntime-web`、`@huggingface/tokenizers`；无生命周期脚本；
- 唯一外呼为 GitHub Releases API 版本检查（3 秒超时、24 小时缓存、不含书库信息）；
- 日志参数摘要只记录定位字段与正文长度，分享层进一步剔除自由文本；
- 语义引擎不可用时自动降级；缓存/状态损坏只影响当前重算或回退默认，不静默伪报成功。

---

## 许可证

[MIT](./LICENSE)

🔗 [官网](https://siweina.github.io/dsh-novel-writer/) · [技术文档](https://siweina.github.io/dsh-novel-writer/tools/) · [更新日志](./CHANGELOG.md) · [MCP 手册](./mcp/README.md) · [GitHub](https://github.com/siweina/dsh-novel-writer) · [npm](https://www.npmjs.com/package/dsh-novel-writer)
