# dsh-quiz-draft（随堂点答）

把学习材料变成 **DeepSeek Harness 对话里的互动试卷**。调用 `show_quiz` 后，一张原生答题卡片直接出现在这条助手回复末尾，随聊天一起滚动；你在卡片里点选、核对，再决定要不要把答案填入输入框。**只有你自己点发送，答案才会交出去。**

这是「随堂点答」的 DSH 原生移植版（v1.0.4）：不需要 iframe、外部浏览器或 MCP Apps 宿主，Host 直接注册 `show_quiz` 工具，Client 通过 `conversation.chat.turnTail` 把 React 题卡嵌入消息流。

> ChatGPT 桌面客户端的插件版（含最新的填空题技能）在另一个仓库：[`Prospect0430/quiz-draft`](https://github.com/Prospect0430/quiz-draft)。

## 功能

- **试卷**：标题、可选阅读材料、1–100 题；当前支持单选、多选、判断；题干可用 `（ ）` 或 `()` 留空位。
- **作答**：点击括号或选项作答，再点一次取消；单选/判断自动替换，多选按字母顺序拼接；每题 2–8 个选项。
- **浏览**：超过 4 题自动分页（原版规则：题数能被 3 整除时 3 题/页，否则 4 题/页）；「查看全卷」显示题号、已答情况和输入框预览，点题号跳回并展开选项。
- **回填**：作答后点「填入输入框」，把 `1.A 2.B 3.正确 4.-` 格式的答案写入当前输入框草稿（空题记 `-`）；**绝不自动发送**，由用户检查后自行发送；修改答案后可再次填入。
- **进度**：显示「已答 x / n」、空题提醒；回填后按钮变为「已填入」，答案再改动后可重新填入。
- **卡片**：显示在助手回复末尾、消息流内随页面自然滚动；点「收起」后原地变成一枚胶囊按钮，再点即恢复，收起/展开不会丢失已作答内容和页码；助手再次调用 `show_quiz` 会替换成最新试卷。
- **主题**：使用 DSH 设计系统 CSS 变量（`--dsw-alias-*`），跟随深浅色外观。
- **本地**：插件无第三方运行时依赖、不联网、不存储；发布包本身不携带可被读取的答案。

## 触发方式

直接对助手说，例如：

> 帮我出一套随堂点答，5 道题，主题是……

助手会调用 `show_quiz` 生成试卷，答题卡片直接出现在该条助手回复末尾；你在卡片里作答，点「填入输入框」，再自己发送答案，助手会按你发送的作答批改讲解。

## 安装

在 DSH 的插件管理中安装本仓库，或者从终端安装：

```powershell
# 从 GitHub 源码安装（发布到 GitHub 后可用）
dsh plugin --profile desktop add github:Prospect0430/dsh-quiz-draft
```

也可以在本仓库 Release 下载 `dsh-quiz-draft-1.0.4.tgz` 后安装：

```powershell
dsh plugin --profile desktop add <下载的 tgz 路径>
```

安装后若界面未刷新，刷新 DSH Web GUI 或新开会话即可。要求 DSH 版本支持 `dsh.bundle.patch` 与客户端插件；在 DSH 0.4.0-rc.2（desktop profile）上已实测。

## 文件

- `index.js`：Host 入口，`inject = ['tools']`，注册 `show_quiz` 工具、校验并规范化试卷、提供 `presentationMeta`。
- `client.js`：Client 入口，`window.__ModuleLoader__.load({ id: 'dsh-quiz-draft', factory })`，注册 `tool.call.toolview`（key `show_quiz`）会话内说明，以及 `conversation.chat.turnTail` 对话内答题卡片；从 Chat 快照读取最近一次 `show_quiz` 结果，同一会话再用 store 同步收起/展开与输入动作。
- `package.json`：`dsh.bundle.patch` + `dsh.client` 声明。
- `cordis.patch.yml`：插入 `quiz-draft` 到 profile。
- `locale/zh.json`、`locale/en.json`：插件标题与描述。
- `assets/`：图标源文件。

## 开发检查

```powershell
node --check index.js
node --check client.js
```

## 许可

MIT © 2026 Prospect0430
