# Changelog

All notable changes to `dsh-quiz-draft` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.2.2] - 2026-12-30

### Added

- Clickable per-type accuracy tiles that jump to a matching question, change page when needed, highlight the target, and scroll it into view.
- Repeated clicks on a per-type tile cycle through questions of the same type and wrap around after the last one.

### Changed

- The `grade_quiz` tool description and result message now request immediate per-question explanations after grading by default, unless the user explicitly asks for no explanations.
- Added bottom scroll margin to targets focused from the accuracy tiles so they are not hidden by the composer.

## [1.2.1] - 2026-12-30

### Changed

- Reworked the quiz card for wallpaper and dark/light themes: opaque surfaces, distinct per-question panels, full-width option rows with letter badges, clearer selection and grading labels, and semantic colors mixed with the primary text color for contrast.
- Added a header eyebrow and clearer progress and batch-grading summary styling.

## [1.2.0] - 2026-12-30

### Added

- Fill-in-the-blank questions with 1–8 blanks per question; each blank has its own input, draft value, grading color, and correct-answer display.
- TXT and Markdown export for graded quizzes containing stems, options, user answers, correct answers, overall accuracy, and per-type accuracy.
- `type` field for `grade_quiz` results so grading can treat fill-in answers separately from choice and true/false answers.

### Changed

- Improved rendering performance with `WeakMap` caches, a single timeline traversal per snapshot, stable selection objects during streaming, and a smaller store subscription scope.

## [1.1.0] - 2026-12-30

### Added

- `grade_quiz` tool for submitting per-question grading results.
- Color-coded grading: correct choices in green, wrongly selected choices in red, and unselected incorrect choices unchanged.
- Overall accuracy and per-type accuracy by single-choice, multiple-choice, and true/false questions.
- Read-only graded view with locked answers.

## [1.0.4] - 2026-12-30

### Changed

- Moved the quiz card from the composer dock into the conversation message flow at the end of the assistant reply.
- Collapsing and expanding the card preserves answers and the current page.

## [1.0.3] - 2026-12-30

### Added

- Packaged installable `dsh-quiz-draft` bundle with `show_quiz`, draft filling without auto-send, multi-page navigation, answer overview, and collapse/reopen behavior.
