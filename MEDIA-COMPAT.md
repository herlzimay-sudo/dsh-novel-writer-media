# 写作助手 · 配图配视频版说明（dsh-novel-writer-media）

本版本基于 `dsh-novel-writer` v9.0.0-alpha.1（含 dsh-plugin-picker 会话开关兼容修复），新增配图、配视频、固定风格提示词与剧本写作。

## 1. 配图 / 配视频（novel_media）

- 引擎与纯净版 `dsh-media-studio` 共用：`lib/media/engine.js`。状态文件单独保存在 `~/.dsh/dsh-novel-writer-media/state.json`（可用 `DSH_NOVEL_WRITER_MEDIA_STATE` 覆盖）。
- 本地：`local_refresh` 连接 ComfyUI 发现 checkpoint/UNET/LoRA 等，`local_save` 切换当前模型与默认采样参数。默认文生图走通用 checkpoint 链路；视频或特殊链路用 `workflow_add` 添加 API 格式 JSON（占位符 `{{prompt}} {{negative}} {{seed}} {{steps}} {{cfg}} {{sampler}} {{scheduler}} {{width}} {{height}} {{model}} {{duration}} {{image}} {{filenamePrefix}}`）。
- 云端：`provider_add` 支持 `openai-images`（同步图片）与 `async-task`（提交-轮询，图片/视频）；`provider_select_model` 切换当前模型，`provider_refresh_models` 从 `/models` 拉取模型。
- 配图：`novel_media({ action: "illustrate", book, chapter, prompt, name?, styleId?, provider? })`，默认输出到 `<书名目录>/<章节>-配图/`，`name` 可把第一张图重命名为 `<name>.png`。
- 生成图片/视频：`novel_media({ action: "generate_image" | "generate_video", prompt, ... })`，返回本地文件绝对路径。

## 2. 固定风格提示词

- `novel_media({ action: "styles" })` 列出全部；`style_add` / `style_update` / `style_delete` / `style_use` 管理；侧边栏「配图配视频 → 固定风格」也可编辑。
- 字段：`name`、`prompt`（可含 `{{prompt}}` 占位符；不含则作为前缀）、`negative`（固定负面词，追加到调用方 negative 前）、`note`、`enabled`。
- 当前激活风格在每次 `generate/illustrate` 时自动应用；调用时 `styleId` 可指定其它风格，`styleId: "none"` 跳过。
- 系统提示会注入一段 `【固定配图风格】`（仅在激活了风格时；picker 关闭本插件时不注入），提醒 AI 给文章配图时遵守。

## 3. 剧本写作（novel_script + novel-screenplay 技能）

- `novel_script({ action: "guide" })` 查看完整格式。
- 时间戳 `[mm:ss-mm:ss]`（或 `hh:mm:ss`）开头；同一行用 `|` 写 `景别 / 机位 / 运镜 / 人物`；随后各占一行：`画面：`、`台词：`、`音效：`、`视频提示词：`。
- `save` 校验：至少一镜、结束时间大于开始时间、镜头不重叠；首镜不为 00:00 或镜头间有空档会给出 warning。返回 `totalDuration`。
- `shots` 返回结构化镜头（start/end/duration、景别、机位、运镜、人物、画面、台词、音效、视频提示词）。
- `render({ shot: N })` 或 `all: true`：按每镜时间戳时长调用媒体引擎生成视频；需先配置视频后端（云端 `async-task` 平台或本地视频工作流）。
- 剧本保存在 `.novel-writer/scripts/<书名>/<剧本名>.md`，不进入普通小说章节。
- `novel-screenplay` 技能随技能目录提供；当用户要“剧本/分镜/短片/视频脚本/镜头表”时使用；普通小说继续用 `novel_write`。

## 4. 侧边栏

- 原有「写作助手」按钮（novel-writer 面板）保留。
- 新增「配图配视频」按钮（`sidebar.panellist` id=`dsh-novel-writer-media`，`main` 页面 key 同名）：本地 API、云端平台、固定风格、工作流四个页签。

## 5. 安装与兼容

- 本版本与 `dsh-novel-writer` 工具名相同，启用时停用原版。
- 依赖 DSH `>=0.4.0-rc.2 <0.5.0`。
- 仍遵守 dsh-plugin-picker 的会话级 gate（gate ids 增加媒体版 id）。

## 6. 关于 lib/client.js 与构建

- `lib/client.js` 已预构建，并在末尾嵌入了「配图配视频」面板（原写作助手面板保留）。
- 本分支的本地测试直接运行 `node test/picker-gate.test.mjs` 与 `node test/media.test.mjs`。
- 不要运行上游的 `npm run build`：上游 `client/` 源码不包含新增的配图面板，重建会覆盖 `lib/client.js` 并丢失该面板。若需要修改前端，请直接编辑 `lib/client.js` 中 `__nwMediaPanelInstall` 相关片段或把面板迁移到源码后重新构建。
