<p align="center">
  <img src="assets/banner.png" alt="dsh-quiz-draft — interactive quiz cards for DeepSeek Harness" width="100%">
</p>

# dsh-quiz-draft · 随堂点答

简体中文 | [English](README.en.md)

[![GitHub release](https://img.shields.io/github/v/release/Prospect0430/dsh-quiz-draft?style=flat-square&label=release)](https://github.com/Prospect0430/dsh-quiz-draft/releases/latest)
[![License: MIT](https://img.shields.io/github/license/Prospect0430/dsh-quiz-draft?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-DeepSeek%20Harness-0f6b57?style=flat-square)](https://github.com/Prospect0430/dsh-quiz-draft)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.13-3c873a?style=flat-square&logo=nodedotjs&logoColor=white)](package.json)

> 在 DeepSeek Harness 对话中生成可交互练习卷：在卡片中作答、填入草稿、由助手批改讲解，并导出包含作答与正确答案的记录。

## 项目简介

dsh-quiz-draft 是「随堂点答」在 DeepSeek Harness（DSH）中的原生插件，用于在对话里生成、作答和批改练习卷。

Host 侧注册 `show_quiz` 与 `grade_quiz` 两个工具；Client 侧通过 `conversation.chat.turnTail` 将 React 答题卡片渲染在对应助手回复的末尾。题卡随聊天消息自然滚动，不依赖 iframe、外部浏览器或 MCP Apps 宿主。插件只把作答写入输入框草稿，不自动发送；用户自行发送答案后，助手再批改并通过 `grade_quiz` 将结果同步回题卡。

ChatGPT 桌面客户端 / Codex 版本见另一仓库：[quiz-draft](https://github.com/Prospect0430/quiz-draft)。

## 界面预览

<p align="center">
  <img src="assets/screenshots/interactive-dark.png" alt="深色主题下的随堂点答作答卡片：单选、多选、判断与逐空填空" width="48%">
  <img src="assets/screenshots/graded-dark.png" alt="深色主题下的批改视图：选项与填空着色、分题型正确率、TXT 与 Markdown 导出" width="48%">
</p>

<p align="center"><sub>左：作答界面　·　右：批改视图（深色主题）</sub></p>

<details>
<summary>查看浅色主题</summary>
<p align="center">
  <img src="assets/screenshots/graded-light.png" alt="浅色主题下的批改视图" width="62%">
</p>
</details>

## 功能特性

- **四种题型**：支持单选、多选、判断与单空/多空填空（每题 1–8 个空）。试卷包含标题、可选阅读材料和 1–100 道题，可混合编排并保留题号。
- **作答交互**：选择题点击括号或选项作答，再次点击可取消；单选和判断自动替换上一答案，多选按字母顺序汇总，每题 2–8 个选项。填空题按题干中 `（ ）`、`()` 或连续下划线的数量逐空生成输入框，每个空独立填写；没有空位时默认一个空。
- **分页与查看全卷**：超过 4 题时自动分页（题数能被 3 整除时每页 3 题，否则每页 4 题）。「查看全卷」显示题号、作答状态与输入框预览，点击题号可跳回对应题目并展开选项。
- **草稿回填**：点击「填入输入框」后，按 `1.A 2.B 3.正确 4.-` 的格式写入输入框；未答记作 `-`。填空题按空顺序写成 `5.「答案1」/「答案2」`，空位写作 `-`，答案内的 `/`、`」` 与 `\` 会自动转义。只写入草稿，不会自动发送；修改答案后可再次填入。
- **批改着色**：助手调用 `grade_quiz` 提交逐题结果（含题型）后，正确项以绿色 `✓ 正确` 标识，错选项以红色 `✗ 错选` 标识；多选题漏选的正确项同样标绿，未选且错误的选项保持原样。填空题逐空标色并附全部空的正确答案；整题未作答时不着色。批改后答案锁定，只读展示。
- **正确率与题型跳转**：标题栏显示总成绩「正确 x / n · pct%」，下方按单选、多选、判断、填空显示「答对数 / 题数 · pct%」；未答按错误计入。每个题型小格都是可点击按钮：点击后跳转到对应题型题目，自动翻页、高亮并滚入视野；重复点击切换到同题型的下一题，最后一题后回到第一题。
- **批改后默认逐题解释**：助手批改并在对话中反馈时，默认立即逐题说明正确答案的原因，以及用户错答、漏选、错填或未答之处；只有用户明确表示不要解释时才省略。
- **文本导出**：批改后卡片底部提供「导出 TXT」「导出 MD」。导出内容包含标题、阅读材料、总成绩、分题型正确率、每道题的题干与全部选项、用户作答（含所选选项内容）与对应的正确答案。导出完全在浏览器本地生成，不联网。
- **高对比界面**：题卡使用不透明实底（优先跟随壁纸主题的 `--we-panel-color`，否则使用 `--dsw-alias-bg-layer-1`），避免壁纸透出干扰文字；每题独立分层，选项为整行按钮并带字母徽标，语义色与主文字色混合以兼顾深浅主题。整体使用 DSH 设计变量（`--dsw-alias-*`）。
- **卡片显示**：题卡位于助手回复末尾的消息流中。点击「收起」后原地收起为一枚按钮，再次展开时保留已答内容和页码；助手重新调用 `show_quiz` 时，旧试卷会被最新试卷替换。
- **渲染性能**：同一聊天快照内只遍历一次时间线，并用 `WeakMap` 缓存试卷、批改数据与选中结果；流式输出时，选中题卡未变化则复用同一个选择对象；只有当前挂载题卡的面板才订阅收起/展开状态。
- **本地运行**：无第三方运行时依赖，不联网、不持久化存储。插件包不包含预置题目或标准答案；正确答案由助手在批改时提交。

## 安装

在 DSH 插件管理界面安装本仓库，或从终端执行：

```powershell
# 从 GitHub 源码安装
dsh plugin --profile desktop add github:Prospect0430/dsh-quiz-draft
```

也可以从 [GitHub Releases](https://github.com/Prospect0430/dsh-quiz-draft/releases/latest) 下载 `dsh-quiz-draft-1.2.2.tgz` 后安装：

```powershell
dsh plugin --profile desktop add .\dsh-quiz-draft-1.2.2.tgz
```

安装后若界面未刷新，请刷新 DSH Web GUI 或新建会话。插件要求 DSH 版本支持 `dsh.bundle.patch` 与客户端插件；当前在 DSH `0.4.0-rc.2` 的 desktop profile 中测试通过。

## 使用方式

在 DSH 对话中直接提出出题要求，例如：

```text
帮我出一套随堂点答，5 道题，主题是……
```

助手调用 `show_quiz` 后，答题卡片会显示在该条助手回复的末尾：

1. 在卡片中作答（填空题逐空输入）。可随时「查看全卷」或「收起」题卡。
2. 点击「填入输入框」，检查草稿后自行发送。
3. 助手批改并在对话中逐题解释，同时调用 `grade_quiz` 将结果同步回题卡：选项与填空逐空着色，显示总正确率和分题型正确率。
4. 点击某个题型正确率小格可直接跳到对应题目；重复点击切换到同题型下一题。
5. 需要保存记录时，点击「导出 TXT」或「导出 MD」，文件包含题干、选项、作答与正确答案。

## 兼容性与限制

- 交互题卡依赖 DSH 客户端插件接口及对话消息渲染接口；其他 DSH 版本或非 Web 渠道可能无法显示。
- 当前题卡内部界面文案为中文；题目、选项、阅读材料与答案可以使用任意语言。
- 作答状态保存在当前 DSH 页面的客户端状态中；刷新页面会重置未发送的作答与展开状态。
- 文本导出依赖浏览器的 `Blob`、`URL.createObjectURL` 与 `<a download>`；在不支持下载的环境里会提示导出失败。

## 项目结构

| 路径 | 用途 |
| --- | --- |
| `index.js` | Host 入口。声明 `inject = ['tools']`，注册 `show_quiz` 与 `grade_quiz`，校验并规范化试卷（含填空空位）和批改结果（含题型与逐空答案），提供 `presentationMeta` |
| `client.js` | Client 入口。注册 `tool.call.toolview` 与 `conversation.chat.turnTail`，渲染题卡、逐空填空、批改着色、分题型正确率与跳转，维护收起/展开、草稿写入和 TXT/Markdown 导出 |
| `package.json` | 声明 `dsh.bundle.patch` 与 `dsh.client`，以及仓库与许可元数据 |
| `cordis.patch.yml` | 将 `quiz-draft` 插件插入 profile |
| `locale/zh.json`、`locale/en.json` | 中文与英文插件标题、描述 |
| `screenshots.json` | 向 DSH 插件市场声明界面截图（1–8 张相对路径图片） |
| `assets/` | 封面图 `banner.png`、图标 `icon.png`、`mark.svg` 与 `screenshots/` 界面预览 |
| `README.md` / `README.en.md` | 中文与英文说明文档 |
| `CHANGELOG.md` | 版本变更记录 |
| `LICENSE` | MIT 许可文本 |

## 开发与检查

```powershell
node --check index.js
node --check client.js
```

插件源码为原生 JavaScript（ESM）与 React 函数组件，无构建步骤、无第三方运行时依赖。版本变更见 [CHANGELOG.md](CHANGELOG.md)。

## 作者与许可

- 作者：Prospect0430
- GitHub：<https://github.com/Prospect0430>
- 仓库：<https://github.com/Prospect0430/dsh-quiz-draft>
- 许可：MIT © 2026 Prospect0430，详见 [LICENSE](LICENSE)
