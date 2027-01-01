# dsh-plugin-picker（插件组合）兼容说明

适用版本：`dsh-novel-writer@9.0.0-alpha.1-picker-gate.1`（基于上游 `v9.0.0-alpha.1`）

## 作者与同源声明

- 初始作者：[herlzimay-sudo](https://github.com/herlzimay-sudo)
- 共同完成：herlzimay-sudo 与 [siweina](https://github.com/siweina)
- 同源仓库：[siweina/dsh-novel-writer](https://github.com/siweina/dsh-novel-writer)

`siweina/dsh-novel-writer` 与本仓库是同一个 `dsh-novel-writer` 插件的两个仓库，内容同源一致；本仓库只额外包含本文件所述的 `dsh-plugin-picker` 兼容层。除兼容层外，功能、工具与行为均与上游 `v9.0.0-alpha.1` 一致。

## 问题

`dsh-plugin-picker`（插件组合）在输入框旁显示「插件：已开 n/N」，按会话控制额外插件的工具与技能目录。原版 `dsh-novel-writer` 的三段系统提示不查询 picker 的会话 gate，因此即使取消勾选（显示「已开 0/10」），仍会把「非净化模式」等上下文强制注入每个新会话。

## 修复内容（仅此一处）

`lib/index.js` 新增 `pickerAllowsPrompt(assembleContext)`，读取 `globalThis[Symbol.for('dsh-plugin-picker.gate.v1')]`（contract v1），用 `["dsh-novel-writer", "novel-writer"]` 询问当前会话是否勾选本插件；三段 `systemPrompt.section` 的 `text` 回调在返回提示前先过 gate：

- 已勾选：照常注入（仍受插件自身 `features.rawWriting` / `chatWriting` 开关约束）；
- 未勾选：返回空串，DSH 撤回此前注入的内容；
- gate 损坏、抛错或没有会话身份：按未开启处理（fail closed）；
- 没有安装 `dsh-plugin-picker`：保持原版行为不变。

不修改工具实现、不修改技能内容、不修改数据格式、不修改其他功能。

## 聊天截图

![插件组合兼容版聊天截图](./docs/screenshots/compat-chat.png)

## 验证

```sh
node test/picker-gate.test.mjs
# picker-gate tests passed (6/6)
```

测试覆盖：未装 picker 保持原行为、未勾选返回空、勾选恢复、gate 抛错关闭、契约版本不符关闭、无会话身份关闭。

## 安装（本仓库以 Release 压缩包分发）

本仓库的根目录只放说明、截图与发布压缩包，完整源码在压缩包内。npm 上的 `dsh-novel-writer` 是上游包，不含本兼容层。

1. 下载本仓库 Release 中的 `dsh-novel-writer-v9.0.0-alpha.1-picker-gate.1.zip`，解压到任意目录（例如 `D:\dsh-novel-writer`）。
2. 在解压目录执行 `pnpm install`，安装 `@huggingface/tokenizers`、`onnxruntime-web` 等运行时依赖。
3. 在 DSH profile 的 `package.json` 中把 `dsh-novel-writer` 依赖设为 `link:<解压目录>`（或使用 `dsh plugin add file:<解压目录>`），然后重新安装/重启 DSH。

例如 profile `package.json`：

```json
"dependencies": { "dsh-novel-writer": "link:D:/dsh-novel-writer" }
```

## 回退

把 profile 的 `dsh-novel-writer` 依赖改回 npm 版 `9.0.0-alpha.1`（或上游仓库）并重新安装即可。兼容层只涉及 `lib/index.js`，没有数据迁移。

## 许可

MIT（与上游一致）。
