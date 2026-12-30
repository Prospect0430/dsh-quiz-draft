# dsh-quiz-draft（随堂点答 DSH 插件）

- 作者：[Prospect0430](https://github.com/Prospect0430)
- 当前版本：1.1.0
- 适用环境：DeepSeek Harness（DSH）
- 许可：MIT

## 项目简介

dsh-quiz-draft 是「随堂点答」在 DeepSeek Harness 中的原生插件，用于在对话中生成和作答练习卷。

插件在 Host 侧注册 `show_quiz` 工具，在 Client 侧通过 `conversation.chat.turnTail` 将 React 题卡显示在对应助手回复的末尾。题卡随聊天消息自然滚动，不依赖 iframe、外部浏览器或 MCP Apps 宿主。

题卡支持单选、多选、判断、分页、查看全卷、收起与恢复，以及将作答结果写入 DSH 输入框草稿。插件不自动发送答案，只有用户主动发送后，对话中的助手才能看到作答内容并进行批改。批改完成后题卡会原地切换为只读批改视图：正确选项标绿、错选标红、未选选项保持默认样式，并显示总正确率和分题型正确率。

ChatGPT 桌面客户端 / Codex 插件版位于另一个仓库：[quiz-draft](https://github.com/Prospect0430/quiz-draft)。

## 功能说明

- **试卷结构**：包含标题、可选阅读材料和 1–100 道题；当前支持单选、多选、判断三种题型。题干可使用 `（ ）` 或 `()` 标记答案位置。
- **作答交互**：点击括号或选项作答，再次点击可取消。单选题和判断题自动替换上一答案，多选题按字母顺序汇总。每题支持 2–8 个选项。
- **分页与总览**：超过 4 题时自动分页；题数能被 3 整除时每页 3 题，否则每页 4 题。「查看全卷」显示题号、作答状态和输入框预览，点击题号可跳回对应题目并展开选项。
- **草稿回填**：点击「填入输入框」后，按 `1.A 2.B 3.正确 4.-` 的格式将答案写入输入框；未答题目标记为 `-`。只写入草稿，不自动发送。修改答案后可再次填入。
- **进度状态**：显示「已答 x / n」及空题提醒。回填后按钮显示为「已填入」，答案变化后可重新回填。
- **批改着色**：助手批改后调用 `grade_quiz` 提交逐题结果。正确选项显示绿色 `✓`，用户错选的选项显示红色 `✗`；学习漏选的正确项同样标绿，其他未选选项维持原样。未作答的题不进行对错着色。批改后选项锁定，避免与原作答不一致。
- **正确率统计**：批改后卡片标题栏显示总分「正确 x / n · pct%」，下方按单选、多选、判断分别显示「答对数 / 题数 · pct%」；未答按错误计入正确率。
- **卡片显示**：题卡位于助手回复末尾的消息流中。点击「收起」后原地收起为一枚按钮，再次展开时保留已答内容和页码。助手重新调用 `show_quiz` 时，旧试卷会被最新试卷替换。
- **主题**：使用 DSH 设计系统的 CSS 变量（`--dsw-alias-*`），跟随宿主深浅色外观。
- **本地运行**：无第三方运行时依赖，不联网、不持久化存储；发布包不包含可由模型或用户读取的标准答案。

## 使用方式

在 DSH 对话中直接提出出题要求，例如：

```text
帮我出一套随堂点答，5 道题，主题是……
```

助手调用 `show_quiz` 后，答题卡片会出现在该条助手回复末尾。完成作答并点击「填入输入框」，检查草稿后自行发送，助手会根据发送的内容进行批改和讲解，并通过 `grade_quiz` 把批改结果同步回题卡：选项按对错着色，同时显示总正确率和分题型正确率。

## 安装

在 DSH 插件管理界面中安装本仓库，或从终端安装：

```powershell
# 从 GitHub 源码安装
dsh plugin --profile desktop add github:Prospect0430/dsh-quiz-draft
```

也可以从仓库的 GitHub Release 下载 `dsh-quiz-draft-1.1.0.tgz` 后安装：

```powershell
dsh plugin --profile desktop add <下载的 tgz 路径>
```

安装后若界面未刷新，请刷新 DSH Web GUI 或新建会话。本插件要求 DSH 版本支持 `dsh.bundle.patch` 和客户端插件；当前在 DSH 0.4.0-rc.2 的 desktop profile 中完成测试。

## 兼容性说明

- 当前 DSH 版本只支持单选、多选、判断三种题型，不包含填空题。
- 交互题卡依赖 DSH 的客户端插件接口及对话消息渲染接口；其他 DSH 版本或非 Web 渠道可能无法显示。
- 作答状态保存在当前 DSH 页面的客户端状态中；刷新页面会重置未发送的作答和展开状态。

## 仓库文件

| 路径 | 作用 |
| --- | --- |
| `index.js` | Host 入口。声明 `inject = ['tools']`，注册 `show_quiz` 与 `grade_quiz`，校验并规范化试卷和批改结果，提供 `presentationMeta` |
| `client.js` | Client 入口。注册 `tool.call.toolview` 和 `conversation.chat.turnTail`，渲染题卡与批改着色，统计分题型正确率，维护收起/展开状态及输入框草稿写入 |
| `package.json` | 声明 `dsh.bundle.patch` 与 `dsh.client` |
| `cordis.patch.yml` | 将 `quiz-draft` 插入 profile |
| `locale/zh.json`、`locale/en.json` | 插件标题与描述 |
| `assets/` | 图标源文件 |

## 开发检查

```powershell
node --check index.js
node --check client.js
```

## 作者与许可

- 作者：Prospect0430
- GitHub：<https://github.com/Prospect0430>
- 许可：MIT © 2026 Prospect0430
