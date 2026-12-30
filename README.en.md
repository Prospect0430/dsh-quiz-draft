<p align="center">
  <img src="assets/banner.png" alt="dsh-quiz-draft — interactive quiz cards for DeepSeek Harness" width="100%">
</p>

# dsh-quiz-draft · Quiz Draft

[简体中文](README.md) | English

[![GitHub release](https://img.shields.io/github/v/release/Prospect0430/dsh-quiz-draft?style=flat-square&label=release)](https://github.com/Prospect0430/dsh-quiz-draft/releases/latest)
[![License: MIT](https://img.shields.io/github/license/Prospect0430/dsh-quiz-draft?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-DeepSeek%20Harness-0f6b57?style=flat-square)](https://github.com/Prospect0430/dsh-quiz-draft)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.13-3c873a?style=flat-square&logo=nodedotjs&logoColor=white)](package.json)

> Interactive quiz cards for DeepSeek Harness: answer in the conversation, fill the input draft, receive grading and explanations from the assistant, and export a record with your answers and the correct answers.

## Overview

dsh-quiz-draft is the native DeepSeek Harness (DSH) version of Quiz Draft. It creates, answers, and grades practice quizzes inside a conversation.

The Host side registers two tools, `show_quiz` and `grade_quiz`. The Client side renders a React quiz card through `conversation.chat.turnTail` at the end of the corresponding assistant reply. The card scrolls naturally with the chat history and does not depend on iframes, an external browser, or an MCP Apps host. The plugin only writes answers into the input draft; it never sends them automatically. After the user sends the answers, the assistant grades them and submits the result through `grade_quiz` so the card can update.

The ChatGPT desktop / Codex version is maintained in a separate repository: [quiz-draft](https://github.com/Prospect0430/quiz-draft).

## Screenshots

<p align="center">
  <img src="assets/screenshots/interactive-dark.png" alt="Interactive quiz card in dark theme with single-choice, multiple-choice, true/false, and per-blank fill-in questions" width="48%">
  <img src="assets/screenshots/graded-dark.png" alt="Graded quiz card in dark theme with colored answers, per-type accuracy, and TXT and Markdown export buttons" width="48%">
</p>

<p align="center"><sub>Left: answering view · Right: graded view (dark theme)</sub></p>

<details>
<summary>Light theme preview</summary>
<p align="center">
  <img src="assets/screenshots/graded-light.png" alt="Graded quiz card in light theme" width="62%">
</p>
</details>

## Features

- **Four question types**: single-choice, multiple-choice, true/false, and fill-in-the-blank with one or more blanks (up to 8 blanks per question). A quiz contains a title, an optional passage, and 1–100 questions that can mix types and keep explicit question numbers.
- **Answering**: for choice questions, click a bracket or an option; click again to clear. Single-choice and true/false questions replace the previous answer, while multiple-choice answers are collected in alphabetical order. Each choice question supports 2–8 options. Fill-in questions create one input per blank found in the stem (`（ ）`, `()`, or runs of underscores); each blank is entered separately, and a question without markers defaults to one blank.
- **Pagination and overview**: quizzes with more than 4 questions are paginated (3 per page when the question count is divisible by 3, otherwise 4). "查看全卷" shows question numbers, answer status, and a draft preview; clicking a question number jumps back to that question and opens its options.
- **Draft filling**: "填入输入框" writes answers into the composer draft in a compact form such as `1.A 2.B 3.正确 4.-`; unanswered questions are written as `-`. Fill-in answers use `5.「answer1」/「answer2」` in blank order, with `-` for empty blanks; `/`, `」`, and `\` inside answers are escaped automatically. This only writes the draft and never sends it. After changing an answer, the draft can be filled again.
- **Grading colors**: after the assistant submits per-question results through `grade_quiz` (including each question type), correct choices are marked green with `✓ 正确` and wrongly selected choices are marked red with `✗ 错选`. Correct options missed in a multiple-choice answer are also green, while unselected incorrect options keep their default style. Each fill-in blank is colored separately, and the correct answers for all blanks are shown below the stem. Unanswered questions are not color-coded. Answers are locked and displayed read-only after grading.
- **Accuracy and question-type jump**: the header shows the overall score `正确 x / n · pct%`, and the row below shows `correct / total · pct%` for single-choice, multiple-choice, true/false, and fill-in questions; unanswered questions count as incorrect. Every question-type tile is a clickable button: clicking jumps to a question of that type, changes page if needed, highlights the question, and scrolls it into view. Clicking repeatedly advances to the next question of the same type and wraps around after the last one.
- **Per-question explanations by default after grading**: when the assistant returns a graded response in the conversation, it explains each answer's reasoning by default, including the user's wrong choices, missed options, wrong fill-ins, and unanswered questions. It skips the explanations only when the user explicitly asks for no explanations.
- **Text export**: after grading, "导出 TXT" and "导出 MD" appear at the bottom of the card. The exported file includes the title, passage, overall score, per-type accuracy, every question stem and all options, the user's answers (including the text of selected options), and the corresponding correct answers. Export is generated locally in the browser without network access.
- **High-contrast interface**: the card uses an opaque surface (preferring `--we-panel-color` from the wallpaper theme, otherwise `--dsw-alias-bg-layer-1`) so wallpaper details do not interfere with text. Each question is a separate panel; options are full-width buttons with letter badges, and semantic colors are mixed with the primary text color to work in both light and dark themes. All styling uses DSH design variables (`--dsw-alias-*`).
- **Where the card appears**: the card sits in the message flow at the end of the assistant reply. "收起" collapses it in place to a single button, and expanding it again keeps the answers and current page. A newer `show_quiz` call replaces the previous card with the latest quiz.
- **Rendering performance**: each chat snapshot traverses the timeline once, and `WeakMap` caches store parsed quizzes, grading data, and the selected state. During streaming, the same selection object is reused while the selected quiz card has not changed. Only the panel that actually mounts the current quiz card subscribes to collapse and expand state.
- **Local operation**: no third-party runtime dependencies, no network access, and no persistent storage. The package contains no preset questions or answer keys; correct answers are supplied by the assistant when grading.

## Installation

Install this repository from the DSH plugin manager, or run:

```powershell
# Install from GitHub source
dsh plugin --profile desktop add github:Prospect0430/dsh-quiz-draft
```

Alternatively, download `dsh-quiz-draft-1.2.2.tgz` from [GitHub Releases](https://github.com/Prospect0430/dsh-quiz-draft/releases/latest) and install it:

```powershell
dsh plugin --profile desktop add .\dsh-quiz-draft-1.2.2.tgz
```

If the interface does not refresh after installation, refresh the DSH Web GUI or start a new conversation. The plugin requires a DSH version that supports `dsh.bundle.patch` and client plugins; it is currently tested on DSH `0.4.0-rc.2` with the desktop profile.

## Usage

Ask for a quiz directly in a DSH conversation, for example:

```text
Create a 5-question quiz with Quiz Draft about diffusion and osmosis.
```

After the assistant calls `show_quiz`, the quiz card appears at the end of that assistant reply:

1. Answer in the card (enter each fill-in blank separately). You can open the full overview ("查看全卷") or collapse the card at any time.
2. Click "填入输入框", review the draft, and send it yourself.
3. The assistant grades the answers and explains each question in the conversation, while calling `grade_quiz` to update the card: choices and fill-in blanks are color-coded, and overall plus per-type accuracy is shown.
4. Click a per-type accuracy tile to jump to a matching question; click it again to move to the next question of that type.
5. To save a record, click "导出 TXT" or "导出 MD". The file includes question stems, options, your answers, and the correct answers.

## Compatibility and limitations

- The interactive card relies on the DSH client plugin API and conversation message rendering API. Other DSH versions or non-Web channels may not display it.
- The current in-card interface labels are in Chinese. Quiz titles, passages, questions, options, and answers can be written in any language.
- Answer state is kept in the client state of the current DSH page. Refreshing the page resets unsent answers and the expanded/collapsed state.
- Text export relies on the browser `Blob`, `URL.createObjectURL`, and `<a download>` APIs. Environments that do not support downloads show an export error.

## Project structure

| Path | Purpose |
| --- | --- |
| `index.js` | Host entry point. Declares `inject = ['tools']`, registers `show_quiz` and `grade_quiz`, validates and normalizes quizzes (including fill-in blanks) and grading results (including question types and per-blank answers), and provides `presentationMeta` |
| `client.js` | Client entry point. Registers `tool.call.toolview` and `conversation.chat.turnTail`, renders the quiz card, per-blank inputs, grading colors, per-type accuracy and jump navigation, and manages collapse/expand state, draft filling, and TXT/Markdown export |
| `package.json` | Declares `dsh.bundle.patch` and `dsh.client`, plus repository and license metadata |
| `cordis.patch.yml` | Inserts the `quiz-draft` plugin into the profile |
| `locale/zh.json`, `locale/en.json` | Chinese and English plugin titles and descriptions |
| `screenshots.json` | Declares UI screenshots (1–8 relative image paths) for the DSH plugin marketplace |
| `assets/` | Banner `banner.png`, icon `icon.png`, `mark.svg`, and preview images under `screenshots/` |
| `README.md` / `README.en.md` | Chinese and English documentation |
| `CHANGELOG.md` | Version history |
| `LICENSE` | MIT license text |

## Development and checks

```powershell
node --check index.js
node --check client.js
```

The plugin is written in plain JavaScript (ESM) and React function components, with no build step and no third-party runtime dependencies. See [CHANGELOG.md](CHANGELOG.md) for version history.

## Author and license

- Author: Prospect0430
- GitHub: <https://github.com/Prospect0430>
- Repository: <https://github.com/Prospect0430/dsh-quiz-draft>
- License: MIT © 2026 Prospect0430 — see [LICENSE](LICENSE)
