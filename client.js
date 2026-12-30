// dsh-quiz-draft · Client side
// 原生答题卡片：tool.call.toolview（key = show_quiz）只保留轻量状态；
// 完整答题面板渲染在 conversation.chat.turnTail，作为助手本条回复下方的
// 对话内卡片，随消息一起滚动，不占输入框上方的常驻空间。
// 只把作答写进当前输入框草稿，绝不自动发送。
window.__ModuleLoader__.load({
  id: 'dsh-quiz-draft',
  factory(require) {
    const reactMod = require('react');
    const React = reactMod && typeof reactMod.createElement === 'function'
      ? reactMod
      : (reactMod && reactMod.default) || reactMod;
    const h = React.createElement;
    const { useState, useMemo, useEffect, useRef } = React;

    const TYPES = new Set(['单选', '多选', '判断', '填空']);
    const TYPE_ORDER = ['单选', '多选', '判断', '填空'];
    const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const BLANK_PATTERN = /（[ \t　]*）|\([ \t　]*\)|_{2,}|＿{2,}/gu;
    const MAX_BLANKS = 8;
    const MAX_FILL_LENGTH = 160;

    // 与 DSH / 壁纸主题保持一致，同时用不透明面板做底，避免壁纸或者透明令牌
    // 让题卡、选项和批改颜色混在背景里影响可读性。语义色只负责边框/底色，
    // 正文始终使用主题的主文字色，深色与浅色主题下都有足够的对比度。
    const SURFACE = 'var(--we-panel-color, var(--dsw-alias-bg-layer-1, #ffffff))';
    const INK_COLOR = 'var(--we-ink, var(--dsw-alias-label-primary, #1f2328))';
    const MUTED_COLOR = 'var(--we-ink-2, var(--dsw-alias-label-secondary, #646b78))';
    const BRAND_RAW = 'var(--dsw-alias-brand-primary, #0f6b57)';
    const SUCCESS_RAW = 'var(--dsw-alias-status-success, #15803d)';
    const DANGER_RAW = 'var(--dsw-alias-status-danger, #b42318)';
    const T = {
      ink: INK_COLOR,
      muted: MUTED_COLOR,
      card: SURFACE,
      soft: 'color-mix(in srgb, ' + INK_COLOR + ' 6%, ' + SURFACE + ')',
      cardAlt: 'color-mix(in srgb, ' + INK_COLOR + ' 3.5%, ' + SURFACE + ')',
      line: 'color-mix(in srgb, ' + INK_COLOR + ' 16%, ' + SURFACE + ')',
      lineStrong: 'color-mix(in srgb, ' + INK_COLOR + ' 28%, ' + SURFACE + ')',
      brand: 'color-mix(in srgb, ' + BRAND_RAW + ' 78%, ' + INK_COLOR + ')',
      brandBg: 'color-mix(in srgb, ' + BRAND_RAW + ' 14%, ' + SURFACE + ')',
      brandBorder: 'color-mix(in srgb, ' + BRAND_RAW + ' 68%, ' + INK_COLOR + ')',
      primaryBg: 'var(--dsw-alias-button-primary-fill, #0f6b57)',
      primaryInk: 'var(--dsw-alias-label-primary-foreground, #ffffff)',
      success: 'color-mix(in srgb, ' + SUCCESS_RAW + ' 72%, ' + INK_COLOR + ')',
      successBg: 'color-mix(in srgb, ' + SUCCESS_RAW + ' 15%, ' + SURFACE + ')',
      danger: 'color-mix(in srgb, ' + DANGER_RAW + ' 72%, ' + INK_COLOR + ')',
      dangerBg: 'color-mix(in srgb, ' + DANGER_RAW + ' 15%, ' + SURFACE + ')',
      selectedBg: 'color-mix(in srgb, ' + BRAND_RAW + ' 14%, ' + SURFACE + ')',
    };

    const CARD_STYLE = {
      boxSizing: 'border-box',
      width: '100%',
      maxWidth: '100%',
      minWidth: 0,
      color: T.ink,
      background: T.card,
      border: '1px solid ' + T.line,
      borderRadius: '16px',
      padding: '18px 20px',
      fontSize: '14.5px',
      lineHeight: 1.65,
      overflowWrap: 'anywhere',
      boxShadow: '0 12px 32px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.08)',
    };

    /** 客户端兜底规范化（正常情况下拿到的是 Host presentationMeta 的结果）。 */
    function normalizeSheet(raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      const title = typeof raw.title === 'string' ? raw.title.trim() : '';
      if (!title || !Array.isArray(raw.questions) || raw.questions.length === 0) return null;
      const questions = [];
      const used = new Set();
      for (let i = 0; i < raw.questions.length; i += 1) {
        const q = raw.questions[i];
        if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
        const type = q.type;
        if (!TYPES.has(type)) return null;
        const stem = typeof q.stem === 'string' ? q.stem : '';
        if (!stem.trim()) return null;
        let number = Number(q.number);
        if (!Number.isInteger(number) || number < 1 || used.has(number)) {
          number = i + 1;
          while (used.has(number)) number += 1;
        }
        used.add(number);
        let options;
        let blanks;
        if (type === '判断') {
          options = ['正确', '错误'];
        } else if (type === '填空') {
          const found = (stem.match(BLANK_PATTERN) || []).length;
          if (found > MAX_BLANKS) return null;
          blanks = Math.max(1, found);
          options = [];
        } else {
          if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 8) return null;
          options = q.options.map((o) => (typeof o === 'string' ? o.trim() : ''));
          if (options.some((o) => !o)) return null;
        }
        const question = { number, type, stem, options };
        if (type === '填空') question.blanks = blanks;
        questions.push(question);
      }
      const passage = typeof raw.passage === 'string' ? raw.passage.trim() : '';
      return { title, passage, questions };
    }

    const sheetCache = new WeakMap();
    const gradingCache = new WeakMap();

    /** 从结果块读取试卷：优先持久化的 presentationMeta，其次原始参数；结果按根节点缓存。 */
    function readSheet(block) {
      if (!block || typeof block !== 'object') return null;
      if (sheetCache.has(block)) return sheetCache.get(block);
      let result = null;
      const fromMeta = block.meta && typeof block.meta === 'object' ? normalizeSheet(block.meta) : null;
      if (fromMeta) {
        result = fromMeta;
      } else {
        const rawArgs = block.call && typeof block.call.argsRaw === 'string' ? block.call.argsRaw : '';
        if (rawArgs.trim()) {
          try {
            result = normalizeSheet(JSON.parse(rawArgs));
          } catch (_) { /* ignore */ }
        }
        if (!result && block.args && typeof block.args === 'object') {
          result = normalizeSheet(block.args);
        }
      }
      sheetCache.set(block, result);
      return result;
    }

    /** 归一化单选题与判断题的标量答案。 */
    function normalizeScalarAnswer(value) {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw || raw === '-' || raw === '—' || raw === '－') return '';
      const upper = raw.toUpperCase();
      if (['正确', '对', '√', '✓', 'TRUE', 'T'].includes(upper)) return '正确';
      if (['错误', '错', '×', '✗', 'FALSE', 'F'].includes(upper)) return '错误';
      if (/^[A-H]+$/.test(upper)) {
        return Array.from(new Set(upper.split(''))).sort().join('');
      }
      if (/^[A-H\s,，、;；/|.．]+$/.test(upper)) {
        const letters = upper.replace(/[^A-H]/g, '');
        if (letters) return Array.from(new Set(letters.split(''))).sort().join('');
      }
      return upper.replace(/\s+/g, '');
    }

    /** 填空题比较键：只忽略大小写与空白，不能把 BED/TRUE/1/2 等答案误当成选项/判断词。 */
    function normalizeFillScalar(value) {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw || /^[-—－]+$/u.test(raw)) return '';
      return raw.toUpperCase().replace(/\s+/gu, '');
    }

    /** 解析卡片回填格式「答案1」/「答案2」；也兼容不带引号的 答案1/答案2。 */
    function parseFillParts(value) {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw || /^[-—－]+$/u.test(raw)) return [];
      if (/[「」]/u.test(raw)) {
        const parts = [];
        let i = 0;
        while (i < raw.length) {
          if (raw[i] !== '「') {
            i += 1;
            continue;
          }
          i += 1;
          let buf = '';
          while (i < raw.length && raw[i] !== '」') {
            if (raw[i] === '\\' && i + 1 < raw.length) {
              buf += raw[i + 1];
              i += 2;
            } else {
              buf += raw[i];
              i += 1;
            }
          }
          if (i < raw.length) i += 1;
          parts.push(buf.trim());
        }
        return parts.map((part) => (/^[-—－]*$/u.test(part) ? '' : part));
      }
      const pieces = [];
      let buf = '';
      let i = 0;
      while (i < raw.length) {
        if (raw[i] === '\\' && i + 1 < raw.length) {
          buf += raw[i + 1];
          i += 2;
          continue;
        }
        if (raw[i] === '/' || raw[i] === '／') {
          pieces.push(buf.trim());
          buf = '';
          i += 1;
          continue;
        }
        buf += raw[i];
        i += 1;
      }
      pieces.push(buf.trim());
      if (pieces.length === 1 && /^[-—－]*$/u.test(pieces[0])) return [];
      return pieces.map((part) => (/^[-—－]*$/u.test(part) ? '' : part));
    }

    function fillPartsAligned(value, count) {
      const raw = typeof value === 'string' ? value.trim() : '';
      const empty = [];
      for (let i = 0; i < count; i += 1) empty.push('');
      if (!raw || /^[-—－]+$/u.test(raw)) return empty;
      // A single blank may itself contain "/" (e.g. 1/2); only split unquoted slashes when there are multiple blanks.
      let parts;
      if (count === 1 && !/[「」]/u.test(raw)) {
        parts = [raw];
      } else {
        parts = parseFillParts(raw);
      }
      for (let i = 0; i < count; i += 1) {
        if (parts[i] !== undefined) empty[i] = parts[i];
      }
      return empty;
    }

    function quoteFillValue(value) {
      return '「' + String(value).replace(/[\\「」]/gu, (ch) => '\\' + ch) + '」';
    }

    /** 归一化答案用于比较：多选忽略顺序，判断题统一「正确/错误」，填空逐空归一化。 */
    function normalizeAnswerKey(value) {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw || raw === '-' || raw === '—' || raw === '－') return '';
      if (/[「」]/u.test(raw)) {
        const parts = parseFillParts(raw);
        if (parts.length === 0) return '';
        if (parts.length === 1) return normalizeScalarAnswer(parts[0]);
        return parts.map((part) => normalizeScalarAnswer(part)).join('/');
      }
      if (/[\/／]/u.test(raw) && !/^[A-H\s,，、;；/|.．]+$/i.test(raw)) {
        const parts = parseFillParts(raw);
        if (parts.length > 1) return parts.map((part) => normalizeScalarAnswer(part)).join('/');
      }
      return normalizeScalarAnswer(raw);
    }

    function normalizeGrading(raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      if (!Array.isArray(raw.results) || raw.results.length === 0) return null;
      const results = [];
      const used = new Set();
      for (const item of raw.results) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        const number = Number(item.number);
        if (!Number.isInteger(number) || number < 1 || used.has(number)) return null;
        if (typeof item.correctAnswer !== 'string' || !item.correctAnswer.trim()) return null;
        used.add(number);
        results.push({
          number,
          type: typeof item.type === 'string' ? item.type.trim() : '',
          userAnswer: typeof item.userAnswer === 'string' ? item.userAnswer.trim() : '',
          correctAnswer: item.correctAnswer.trim(),
        });
      }
      return {
        title: typeof raw.title === 'string' ? raw.title.trim() : '',
        results,
      };
    }

    function readGrading(block) {
      if (!block || typeof block !== 'object') return null;
      if (gradingCache.has(block)) return gradingCache.get(block);
      let result = null;
      const fromMeta = block.meta && typeof block.meta === 'object' ? normalizeGrading(block.meta) : null;
      if (fromMeta) {
        result = fromMeta;
      } else {
        const rawArgs = block.call && typeof block.call.argsRaw === 'string' ? block.call.argsRaw : '';
        if (rawArgs.trim()) {
          try {
            result = normalizeGrading(JSON.parse(rawArgs));
          } catch (_) { /* ignore */ }
        }
        if (!result && block.args && typeof block.args === 'object') {
          result = normalizeGrading(block.args);
        }
      }
      gradingCache.set(block, result);
      return result;
    }

    /** 按题型把用户答案/正确答案解析成当前题目的选项下标或规范答案。 */
    function canonicalForQuestion(q, value) {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw || raw === '-' || raw === '—' || raw === '－') return '';
      if (q.type === '填空') return normalizeFillScalar(raw);
      if (q.type === '判断') {
        const upper = raw.toUpperCase();
        if (['正确', '对', '√', '✓', 'TRUE', 'T', 'A', '①'].includes(upper)) return '正确';
        if (['错误', '错', '×', '✗', 'FALSE', 'F', 'B', '②'].includes(upper)) return '错误';
      }
      const upper = raw.toUpperCase();
      if (/^[A-H]+$/.test(upper)) {
        const valid = upper.split('').filter((ch) => LETTERS.indexOf(ch) >= 0 && LETTERS.indexOf(ch) < q.options.length);
        return Array.from(new Set(valid)).sort().join('');
      }
      if (/^[A-H\s,，、;；/|.．]+$/.test(upper)) {
        const letters = upper.replace(/[^A-H]/g, '');
        const valid = letters.split('').filter((ch) => LETTERS.indexOf(ch) >= 0 && LETTERS.indexOf(ch) < q.options.length);
        if (valid.length > 0) return Array.from(new Set(valid)).sort().join('');
      }
      const byText = q.type === '判断' ? -1 : q.options.findIndex((text) => text.trim() === raw);
      if (byText >= 0) return LETTERS[byText];
      return q.type === '判断' ? '' : normalizeAnswerKey(raw);
    }

    function answerIndicesFor(q, canonical) {
      if (!canonical || q.type === '填空') return [];
      if (q.type === '判断') {
        if (canonical === '正确') return [0];
        if (canonical === '错误') return [1];
        return [];
      }
      return canonical
        .split('')
        .map((ch) => LETTERS.indexOf(ch))
        .filter((i) => i >= 0 && i < q.options.length)
        .sort((a, b) => a - b);
    }

    function fillBlankCount(q) {
      if (!q || q.type !== '填空') return 0;
      return Number.isInteger(q.blanks) ? Math.max(1, Math.min(MAX_BLANKS, q.blanks)) : 1;
    }

    function fillDisplay(parts) {
      return parts.map((part) => quoteFillValue(part || '')).join('/');
    }

    function answerDisplayText(q, key) {
      if (!key) return '未作答';
      if (q.type === '判断') return key === '正确' ? '正确' : key === '错误' ? '错误' : key;
      if (q.type === '填空') return key;
      return key
        .split('')
        .map((ch) => {
          const idx = LETTERS.indexOf(ch);
          const text = idx >= 0 && q.options[idx] !== undefined ? q.options[idx] : '';
          return ch + (text ? '. ' + text : '');
        })
        .join('；');
    }

    function exportBaseName(title) {
      const cleaned = String(title || '随堂点答')
        .replace(/[\r\n\t]+/gu, ' ')
        .replace(/[<>:"/\\|?*]/gu, ' ')
        .replace(/\s+/gu, '_')
        .replace(/^_+|_+$/gu, '')
        .slice(0, 60);
      return cleaned || '随堂点答';
    }

    /** 根据用户作答与批改结果构建 TXT / Markdown 导出内容；答案与批改结果始终来自实际数据。 */
    function buildExportText(sheet, grading, format) {
      if (!sheet || !grading || !Array.isArray(grading.results)) return '';
      const byNumber = new Map(grading.results.map((item) => [item.number, item]));
      const questions = sheet.questions;
      const rows = questions.map((q) => {
        const item = byNumber.get(q.number);
        const blanks = fillBlankCount(q);
        let userKey;
        let correctKey;
        let userText;
        let correctText;
        let status;
        if (q.type === '填空') {
          const userParts = fillPartsAligned(item && item.userAnswer, blanks);
          const correctParts = fillPartsAligned(item && item.correctAnswer, blanks);
          const userNorm = userParts.map((part) => normalizeFillScalar(part));
          const correctNorm = correctParts.map((part) => normalizeFillScalar(part));
          userText = userNorm.some(Boolean) ? fillDisplay(userParts) : '未作答';
          correctText = correctNorm.some(Boolean) ? fillDisplay(correctParts) : '未提供';
          userKey = userNorm.join('/');
          correctKey = correctNorm.join('/');
          status = !userNorm.some(Boolean)
            ? 'unanswered'
            : (correctNorm.every(Boolean) && userNorm.every((part, idx) => part === correctNorm[idx]) ? 'correct' : 'wrong');
        } else {
          userKey = item ? canonicalForQuestion(q, item.userAnswer) : '';
          correctKey = item ? canonicalForQuestion(q, item.correctAnswer) : '';
          userText = answerDisplayText(q, userKey);
          correctText = correctKey ? answerDisplayText(q, correctKey) : '未提供';
          status = !userKey ? 'unanswered' : (correctKey && userKey === correctKey ? 'correct' : 'wrong');
        }
        return { q, userKey, correctKey, userText, correctText, status };
      });
      const total = questions.length;
      const correctCount = rows.filter((row) => row.status === 'correct').length;
      const correctPct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
      const typeStats = [];
      for (const type of TYPE_ORDER) {
        const sameType = rows.filter((row) => row.q.type === type);
        if (sameType.length === 0) continue;
        const correct = sameType.filter((row) => row.status === 'correct').length;
        typeStats.push({ type, total: sameType.length, correct, pct: Math.round((correct / sameType.length) * 100) });
      }
      const statusLabel = { correct: '正确', wrong: '错误', unanswered: '未作答' };
      const lines = [];
      if (format === 'md') {
        lines.push('# ' + sheet.title, '');
        lines.push('- **总成绩**：正确 ' + correctCount + ' / ' + total + '（' + correctPct + '%）');
        lines.push('- **分题型正确率**：' + typeStats.map((s) => s.type + ' ' + s.correct + '/' + s.total + ' · ' + s.pct + '%').join('；'), '');
        if (sheet.passage) {
          lines.push('## 阅读材料', '', sheet.passage, '');
        }
        lines.push('## 题目、作答与答案', '');
        rows.forEach((row) => {
          const q = row.q;
          lines.push('### ' + q.number + '. ' + q.type + ' · ' + statusLabel[row.status], '');
          lines.push(q.stem, '');
          q.options.forEach((text, oi) => {
            const key = q.type === '判断' ? text : LETTERS[oi] + '. ' + text;
            lines.push('- ' + key);
          });
          if (q.options.length > 0) lines.push('');
          lines.push('- **你的作答**：' + row.userText);
          lines.push('- **正确答案**：' + row.correctText);
          lines.push('- **批改结果**：' + statusLabel[row.status], '');
        });
      } else {
        lines.push('《' + sheet.title + '》', '');
        lines.push('总成绩：正确 ' + correctCount + ' / ' + total + '（' + correctPct + '%）');
        lines.push('分题型正确率：' + typeStats.map((s) => s.type + ' ' + s.correct + '/' + s.total + ' · ' + s.pct + '%').join('；'), '');
        if (sheet.passage) {
          lines.push('阅读材料：', sheet.passage, '');
        }
        lines.push('----------------------------------------', '');
        rows.forEach((row) => {
          const q = row.q;
          lines.push(q.number + '. [' + q.type + '] ' + q.stem, '');
          q.options.forEach((text, oi) => {
            lines.push('   ' + (q.type === '判断' ? text : LETTERS[oi] + '. ' + text));
          });
          if (q.options.length > 0) lines.push('');
          lines.push('   你的作答：' + row.userText);
          lines.push('   正确答案：' + row.correctText);
          lines.push('   批改结果：' + statusLabel[row.status], '');
        });
      }
      return lines.join('\n').replace(/\n{3,}/gu, '\n\n').trimEnd() + '\n';
    }

    function downloadText(filename, text, mime) {
      if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined'
        || typeof URL.createObjectURL !== 'function') {
        throw new Error('当前环境不支持文件下载');
      }
      const blob = new Blob([text], { type: mime + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.style.display = 'none';
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ } }, 1500);
      }
    }

    function nodeSeq(node) {
      if (!node) return -1;
      const root = node.data && node.data.root;
      if (root && Number.isFinite(root.seq)) return root.seq;
      return Number.isFinite(node.anchorSeq) ? node.anchorSeq : -1;
    }

    const EMPTY_SELECTION = Object.freeze({
      quizNode: null,
      gradeNode: null,
      quizRoot: null,
      gradeRoot: null,
      sheet: null,
      grade: null,
    });
    const selectionBySnapshot = new WeakMap();
    let lastSelection = EMPTY_SELECTION;

    /**
     * 一次遍历同时选出最近一次有效 show_quiz 与 grade_quiz。
     * 以 snapshot 为粒度缓存，并在快照更新但两个根节点未变时复用同一个结果对象，
     * 这样流式输出期间 turnTail 不会因为“选中项没变”而反复重渲染整张题卡。
     */
    function selectLatestQuizState(snapshot) {
      if (!snapshot || !snapshot.timeline || !snapshot.locations || !snapshot.nodes) return EMPTY_SELECTION;
      const cached = selectionBySnapshot.get(snapshot);
      if (cached) return cached;
      const turnOrder = snapshot.timeline.turnOrder;
      if (!turnOrder || typeof turnOrder.length !== 'number') return EMPTY_SELECTION;

      let quizNode = null;
      let gradeNode = null;
      let quizSeq = -Infinity;
      let gradeSeq = -Infinity;
      for (let i = 0; i < turnOrder.length; i += 1) {
        const keys = snapshot.locations.getTurn(turnOrder[i]);
        if (!keys) continue;
        for (let j = 0; j < keys.length; j += 1) {
          const node = snapshot.nodes.get(keys[j]);
          if (!node || node.kind !== 'tool-call') continue;
          const root = node.data && node.data.root;
          if (!root || root.kind !== 'tool-result' || root.isError) continue;
          if (root.name !== 'show_quiz' && root.name !== 'grade_quiz') continue;
          const seq = nodeSeq(node);
          if (root.name === 'show_quiz') {
            if (seq >= quizSeq && readSheet(root)) {
              quizSeq = seq;
              quizNode = node;
            }
          } else if (seq >= gradeSeq && readGrading(root)) {
            gradeSeq = seq;
            gradeNode = node;
          }
        }
      }

      if (quizNode === lastSelection.quizNode && gradeNode === lastSelection.gradeNode) {
        selectionBySnapshot.set(snapshot, lastSelection);
        return lastSelection;
      }
      const quizRoot = quizNode && quizNode.data ? quizNode.data.root : null;
      const gradeRoot = gradeNode && gradeNode.data ? gradeNode.data.root : null;
      const selection = {
        quizNode,
        gradeNode,
        quizRoot,
        gradeRoot,
        sheet: quizRoot ? readSheet(quizRoot) : null,
        grade: gradeRoot ? readGrading(gradeRoot) : null,
      };
      lastSelection = selection;
      selectionBySnapshot.set(snapshot, selection);
      return selection;
    }

    function turnNumberOfNode(node) {
      const loc = node && node.location;
      if (!loc || (loc.kind !== 'turn' && loc.kind !== 'step')) return undefined;
      const turn = loc.turn;
      return turn && typeof turn === 'object' ? turn.turn : undefined;
    }

    function errorTextOf(block) {
      if (!block || !Array.isArray(block.content)) return '';
      return block.content
        .filter((c) => c && c.type === 'text' && typeof c.text === 'string' && c.text.trim())
        .map((c) => c.text.trim())
        .join('\n');
    }

    // 当前会话的答题面板 UI 状态（收起/展开、最近一次回填可用的输入动作）。
    // 试卷数据本身直接从 Chat 快照里的 show_quiz 工具结果恢复，刷新后也能显示。
    const quizPanels = {
      entries: new Map(),
      listeners: new Set(),
      version: 0,
    };

    function sessionKey(sessionId) {
      return typeof sessionId === 'string' && sessionId ? sessionId : '__default__';
    }

    function notifyPanels() {
      for (const listener of Array.from(quizPanels.listeners)) {
        try { listener(); } catch (_) { /* 单个订阅失效不影响其他视图 */ }
      }
    }

    function publishQuiz(sessionId, payload, forceShow) {
      const sid = sessionKey(sessionId);
      const prev = quizPanels.entries.get(sid);
      if (prev && prev.key === payload.key) {
        let next = prev;
        if (forceShow && prev.hidden) next = Object.assign({}, next, { hidden: false });
        if (payload.inputActions && payload.inputActions !== prev.inputActions) {
          next = Object.assign({}, next, { inputActions: payload.inputActions });
        }
        if (payload.sheet && payload.sheet !== prev.sheet) {
          next = Object.assign({}, next, { sheet: payload.sheet });
        }
        if (next !== prev) {
          quizPanels.entries.set(sid, next);
          notifyPanels();
        }
        return;
      }
      quizPanels.version += 1;
      quizPanels.entries.set(sid, {
        sid,
        key: payload.key,
        sheet: payload.sheet,
        inputActions: payload.inputActions,
        hidden: false,
        version: quizPanels.version,
      });
      notifyPanels();
    }

    function hideQuiz(sid, key) {
      const prev = quizPanels.entries.get(sid);
      if (!prev || prev.key !== key || prev.hidden) return;
      quizPanels.entries.set(sid, Object.assign({}, prev, { hidden: true }));
      notifyPanels();
    }

    function peekQuizPanel(sessionId) {
      const sid = sessionKey(sessionId);
      const own = quizPanels.entries.get(sid);
      if (own) return own;
      const fallback = quizPanels.entries.get('__default__');
      if (fallback) return fallback;
      if (!sessionId) {
        let latest = null;
        for (const entry of quizPanels.entries.values()) {
          if (!latest || entry.version > latest.version) latest = entry;
        }
        return latest;
      }
      return null;
    }

    function useQuizPanel(sessionId) {
      const sid = sessionKey(sessionId);
      const [entry, setEntry] = useState(() => peekQuizPanel(sid));
      useEffect(() => {
        const sync = () => setEntry(peekQuizPanel(sid));
        sync();
        quizPanels.listeners.add(sync);
        return () => { quizPanels.listeners.delete(sync); };
      }, [sid]);
      return entry;
    }

    function ghostButtonStyle(extra) {
      return Object.assign({
        font: 'inherit',
        fontSize: '13px',
        fontWeight: 500,
        lineHeight: 1.4,
        color: T.ink,
        background: T.soft,
        border: '1px solid ' + T.line,
        borderRadius: '10px',
        padding: '6px 12px',
        minHeight: '32px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        boxSizing: 'border-box',
      }, extra || {});
    }

    function QuizCard({ sheet, inputActions, onCollapse, grading }) {
      const questions = sheet.questions;
      const total = questions.length;
      const pageSize = total <= 4 ? total : (total % 3 === 0 ? 3 : 4);
      const pageCount = Math.max(1, Math.ceil(total / pageSize));
      const mixed = new Set(questions.map((q) => q.type)).size > 1;
      const hasFill = questions.some((q) => q.type === '填空');
      const graded = !!(grading && Array.isArray(grading.results));

      const [answers, setAnswers] = useState(() => {
        const initial = {};
        if (!grading || !Array.isArray(grading.results)) return initial;
        const byNumber = new Map(grading.results.map((item) => [item.number, item]));
        questions.forEach((q, idx) => {
          const item = byNumber.get(q.number);
          if (!item) return;
          if (q.type === '填空') {
            const count = fillBlankCount(q);
            const parts = fillPartsAligned(item.userAnswer, count);
            if (parts.some((part) => part.trim() !== '')) initial[idx] = parts;
          } else {
            const chosen = answerIndicesFor(q, canonicalForQuestion(q, item.userAnswer));
            if (chosen.length > 0) initial[idx] = chosen;
          }
        });
        return initial;
      });
      const [page, setPage] = useState(0);
      const [openIdx, setOpenIdx] = useState(null);
      const [mapMode, setMapMode] = useState(false);
      const [statCursor, setStatCursor] = useState({});
      const [focusState, setFocusState] = useState(null);
      const [inserted, setInserted] = useState('');
      const [busy, setBusy] = useState(false);
      const [statusNote, setStatusNote] = useState('');
      const cardRef = useRef(null);

      // 跳转（尤其是点击题型正确率卡片）后把目标题目滚入视野并短暂高亮。
      useEffect(() => {
        if (!focusState || !cardRef.current) return;
        const root = cardRef.current;
        if (typeof root.querySelector !== 'function') return;
        const target = root.querySelector('[data-quiz-item="' + focusState.idx + '"]');
        if (target && typeof target.scrollIntoView === 'function') {
          try {
            target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          } catch (_) { /* older engines may reject options */ }
        }
      }, [focusState]);

      const canDraft = !graded && !!(inputActions && typeof inputActions.setDraft === 'function');
      const gradeByNumber = new Map();
      if (graded) {
        for (const item of grading.results) gradeByNumber.set(item.number, item);
      }

      function gradeInfoOf(idx) {
        if (!graded) return null;
        const q = questions[idx];
        const item = gradeByNumber.get(q.number);
        if (q.type === '填空') {
          const count = fillBlankCount(q);
          const userParts = fillPartsAligned(item && item.userAnswer, count);
          const correctParts = fillPartsAligned(item && item.correctAnswer, count);
          const userNorm = userParts.map((part) => normalizeFillScalar(part));
          const correctNorm = correctParts.map((part) => normalizeFillScalar(part));
          const hasUser = userNorm.some(Boolean);
          const status = !hasUser
            ? 'unanswered'
            : (correctNorm.every(Boolean) && userNorm.every((part, i) => part === correctNorm[i]) ? 'correct' : 'wrong');
          const blankTones = userNorm.map((part, i) => {
            if (!part) return 'neutral';
            return correctNorm[i] && part === correctNorm[i] ? 'correct' : 'wrong';
          });
          return {
            item,
            userKey: userNorm.join('/'),
            correctKey: correctNorm.join('/'),
            status,
            userParts,
            correctParts,
            userNorm,
            correctNorm,
            blankTones,
          };
        }
        const userKey = item ? canonicalForQuestion(q, item.userAnswer) : '';
        const correctKey = item ? canonicalForQuestion(q, item.correctAnswer) : '';
        const status = !item || !userKey
          ? 'unanswered'
          : (correctKey && userKey === correctKey ? 'correct' : 'wrong');
        return { item, userKey, correctKey, status };
      }

      // 点击卡片外部关闭快捷选项浮层；Esc 同效。
      useEffect(() => {
        if (openIdx === null) return undefined;
        const onPointerDown = (event) => {
          const target = event.target;
          if (target && typeof target.closest === 'function') {
            const item = target.closest('[data-quiz-item]');
            if (item && item.getAttribute('data-quiz-item') === String(openIdx)) return;
          }
          setOpenIdx(null);
        };
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setOpenIdx(null);
        };
        document.addEventListener('mousedown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
          document.removeEventListener('mousedown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown, true);
        };
      }, [openIdx]);

      function chosenOf(idx) {
        const chosen = answers[idx];
        return Array.isArray(chosen) ? chosen : [];
      }

      function answerOf(q, idx) {
        const chosen = chosenOf(idx);
        if (chosen.length === 0) return '';
        if (q.type === '填空') {
          const count = fillBlankCount(q);
          const parts = [];
          for (let i = 0; i < count; i += 1) parts.push(typeof chosen[i] === 'string' ? chosen[i] : '');
          if (!parts.some((part) => part.trim() !== '')) return '';
          return fillDisplay(parts);
        }
        if (q.type === '判断') return q.options[chosen[0]] || '';
        return chosen.map((i) => LETTERS[i] || '').join('');
      }

      const compact = questions
        .map((q, idx) => q.number + '.' + (answerOf(q, idx) || '-'))
        .join(' ');
      let answeredCount = 0;
      let anyAnsweredCount = 0;
      for (let i = 0; i < total; i += 1) {
        const q = questions[i];
        const chosen = chosenOf(i);
        if (q.type === '填空') {
          const count = fillBlankCount(q);
          const stateParts = [];
          for (let b = 0; b < count; b += 1) stateParts.push(typeof chosen[b] === 'string' ? chosen[b].trim() : '');
          if (stateParts.some(Boolean)) anyAnsweredCount += 1;
          if (stateParts.every(Boolean)) answeredCount += 1;
        } else if (chosen.length > 0) {
          answeredCount += 1;
          anyAnsweredCount += 1;
        }
      }
      let correctCount = 0;
      const typeStats = [];
      if (graded) {
        for (let i = 0; i < total; i += 1) {
          const info = gradeInfoOf(i);
          if (info && info.status === 'correct') correctCount += 1;
        }
        for (const type of TYPE_ORDER) {
          const indices = questions.map((q, idx) => (q.type === type ? idx : -1)).filter((idx) => idx >= 0);
          if (indices.length === 0) continue;
          const correct = indices.filter((idx) => {
            const info = gradeInfoOf(idx);
            return info && info.status === 'correct';
          }).length;
          typeStats.push({
            type,
            indices,
            total: indices.length,
            correct,
            pct: Math.round((correct / indices.length) * 100),
          });
        }
      }
      const correctPct = total > 0 ? Math.round((correctCount / total) * 100) : 0;

      function choose(idx, optionIndex) {
        if (graded) return;
        setOpenIdx((cur) => (cur === null ? null : idx));
        setStatusNote('');
        setAnswers((prev) => {
          const cur = Array.isArray(prev[idx]) ? prev[idx] : [];
          const exists = cur.includes(optionIndex);
          let next;
          if (questions[idx].type !== '多选') {
            next = exists ? [] : [optionIndex];
          } else {
            next = exists ? cur.filter((i) => i !== optionIndex) : cur.concat(optionIndex).sort((a, b) => a - b);
          }
          const copy = Object.assign({}, prev);
          if (next.length > 0) copy[idx] = next;
          else delete copy[idx];
          return copy;
        });
      }

      function setBlank(idx, blankIndex, value) {
        if (graded) return;
        const q = questions[idx];
        if (!q || q.type !== '填空') return;
        const count = fillBlankCount(q);
        const nextValue = String(value || '').slice(0, MAX_FILL_LENGTH);
        setStatusNote('');
        setAnswers((prev) => {
          const cur = [];
          const existing = Array.isArray(prev[idx]) ? prev[idx] : [];
          for (let i = 0; i < count; i += 1) cur.push(typeof existing[i] === 'string' ? existing[i] : '');
          cur[blankIndex] = nextValue;
          const copy = Object.assign({}, prev);
          if (cur.some((part) => part.trim() !== '')) copy[idx] = cur;
          else delete copy[idx];
          return copy;
        });
      }

      function goPage(next) {
        const clamped = Math.max(0, Math.min(pageCount - 1, next));
        setPage(clamped);
        setOpenIdx(null);
      }

      function toggleMap() {
        setOpenIdx(null);
        setStatusNote('');
        setMapMode((cur) => !cur);
      }

      function jumpTo(idx) {
        setMapMode(false);
        setPage(Math.floor(idx / pageSize));
        setOpenIdx(graded ? null : idx);
        setFocusState((prev) => ({ idx, tick: (prev ? prev.tick : 0) + 1 }));
        setStatusNote('');
      }

      /** 同一题型的小格子每次点击都会依次跳到下一题，最后一题之后回到第一题。 */
      function nextStatTarget(stat) {
        const last = statCursor[stat.type];
        const pos = stat.indices.indexOf(last);
        return stat.indices[(pos + 1) % stat.indices.length];
      }

      function jumpStat(stat) {
        const target = nextStatTarget(stat);
        setStatCursor((prev) => Object.assign({}, prev, { [stat.type]: target }));
        jumpTo(target);
      }

      function handleFill() {
        if (graded || busy || !canDraft || anyAnsweredCount === 0 || compact === inserted) return;
        setStatusNote('');
        let result;
        try {
          result = inputActions.setDraft(compact);
        } catch (err) {
          setStatusNote('写入输入框失败：' + ((err && err.message) || '未知错误') + '。答案保留在此，未发送。');
          return;
        }
        const finish = () => {
          try {
            if (typeof inputActions.persistDraft === 'function') inputActions.persistDraft();
          } catch (_) { /* 草稿已写入内存；持久化失败不影响本次使用 */ }
          setBusy(false);
          setInserted(compact);
        };
        if (result && typeof result.then === 'function') {
          setBusy(true);
          result.then(finish, (err) => {
            setBusy(false);
            setStatusNote('写入输入框失败：' + ((err && err.message) || '未知错误') + '。答案保留在此，未发送。');
          });
        } else {
          finish();
        }
      }

      function handleExport(format) {
        if (!graded) return;
        try {
          const text = buildExportText(sheet, grading, format);
          if (!text) throw new Error('没有可导出的题目或答案');
          const ext = format === 'md' ? 'md' : 'txt';
          const mime = format === 'md' ? 'text/markdown' : 'text/plain';
          downloadText('随堂点答_' + exportBaseName(sheet.title) + '.' + ext, text, mime);
          setStatusNote('');
        } catch (err) {
          setStatusNote('导出失败：' + ((err && err.message) || '未知错误'));
        }
      }

      const guide = graded
        ? '批改结果：绿色 ✓ 为正确项（多选题漏选的正确项同样标绿），红色 ✗ 为错选或错填，其余未选选项保持原样；填空题逐空标色并附正确答案。'
        : mixed
          ? (hasFill ? '点击括号或选项作答，填空题在题干空位逐空填写；再点一次可取消。' : '点击括号或选项作答，再点一次可取消。')
          : questions[0].type === '填空'
            ? '填空题共 ' + questions[0].blanks + ' 空，在题干空位逐空填写即可。'
            : questions[0].type + '题 · 点击括号或选项作答，再点一次可取消。';

      const baseStatus = graded
        ? '已批改：答对 ' + correctCount + ' / ' + total + '（' + correctPct + '%），未答按错误计入，答案已锁定。'
        : !canDraft
          ? '当前环境未提供可编辑草稿，已停用填入。作答仅保存在本卡片内，未发送。'
          : compact === inserted
            ? '草稿已填入，尚未发送。请检查后自行发送。'
            : inserted
              ? '答案已修改，可再次点击「填入输入框」更新草稿（不会自动发送）。'
              : answeredCount === 0
                ? (hasFill ? '作答只保存在本卡片中，不会自动发送。' : '选项只保存在本卡片中，不会自动发送。')
                : answeredCount === total
                  ? '已全部作答。点击「填入输入框」写入草稿，再由你自行发送。'
                  : hasFill
                    ? '还有 ' + (total - answeredCount) + ' 题未答完（填空题需填满所有空），未作答题记为 -。填入后由你自行发送。'
                    : '还有 ' + (total - answeredCount) + ' 题未答，空题记为 -。填入后由你自行发送。';
      const statusText = statusNote || baseStatus;

      const fillDisabled = busy || !canDraft || anyAnsweredCount === 0 || compact === inserted;
      const fillLabel = busy ? '正在填入…' : (compact === inserted && inserted ? '已填入' : '填入输入框');

      function renderQuestion(idx) {
        const q = questions[idx];
        const answer = answerOf(q, idx);
        const chosen = chosenOf(idx);
        const isOpen = openIdx === idx;
        const info = gradeInfoOf(idx);
        const gradeWord = info
          ? (info.status === 'correct' ? '，回答正确' : info.status === 'wrong' ? '，回答错误' : '，未作答')
          : '';
        function optionTone(oi) {
          if (!info || info.status === 'unanswered') return 'neutral';
          const selected = chosen.includes(oi);
          const isCorrect = q.type === '判断'
            ? q.options[oi] === info.correctKey
            : info.correctKey.includes(LETTERS[oi] || '');
          if (isCorrect) return 'correct';
          if (selected) return 'wrong';
          return 'neutral';
        }
        const isFill = q.type === '填空';
        let blank = null;
        let fillNodes = null;
        if (isFill) {
          const count = fillBlankCount(q);
          const renderFillBlank = (bi) => {
            const value = typeof chosen[bi] === 'string' ? chosen[bi] : '';
            const tone = info && Array.isArray(info.blankTones) ? (info.blankTones[bi] || 'neutral') : 'neutral';
            if (graded) {
              const toneBg = tone === 'correct' ? T.successBg : tone === 'wrong' ? T.dangerBg : T.soft;
              const toneBorder = tone === 'correct' ? T.success : tone === 'wrong' ? T.danger : T.line;
              return h('span', {
                key: 'fill-' + bi,
                'data-quiz-blank': idx,
                'data-blank-index': bi,
                'data-quiz-tone': tone,
                'aria-label': '第' + q.number + '题第' + (bi + 1) + '空，' + (value || '未填') + '，'
                  + (tone === 'correct' ? '回答正确' : tone === 'wrong' ? '回答错误' : '未作答'),
                style: {
                  display: 'inline-flex',
                  alignItems: 'baseline',
                  gap: '3px',
                  verticalAlign: 'baseline',
                  boxSizing: 'border-box',
                  minWidth: '3.4em',
                  maxWidth: '100%',
                  margin: '0 2px',
                  padding: '1px 8px',
                  border: '1.5px solid ' + toneBorder,
                  borderRadius: '8px',
                  background: toneBg,
                  color: T.ink,
                  lineHeight: 1.65,
                  fontWeight: 600,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                },
              },
                h('span', null, value || '未填'),
                tone !== 'neutral' ? h('span', {
                  'aria-hidden': 'true',
                  style: { color: tone === 'correct' ? T.success : T.danger, fontWeight: 700 },
                }, tone === 'correct' ? '✓' : '✗') : null
              );
            }
            const width = Math.max(4.2, Math.min(22, (value.length || 2) + 2.8)) + 'em';
            return h('input', {
              key: 'fill-' + bi,
              type: 'text',
              'data-quiz-blank': idx,
              'data-blank-index': bi,
              'aria-label': '第' + q.number + '题第' + (bi + 1) + '空',
              title: '第' + (bi + 1) + '空，最多 ' + MAX_FILL_LENGTH + ' 个字符',
              placeholder: '第' + (bi + 1) + '空',
              value,
              maxLength: MAX_FILL_LENGTH,
              spellCheck: false,
              autoComplete: 'off',
              onChange: (event) => setBlank(idx, bi, event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && !(event.nativeEvent && event.nativeEvent.isComposing)) {
                  event.preventDefault();
                  event.stopPropagation();
                }
              },
              style: {
                display: 'inline-block',
                verticalAlign: 'baseline',
                boxSizing: 'border-box',
                width,
                minWidth: '4.2em',
                maxWidth: '100%',
                margin: '0 2px',
                padding: '1px 8px',
                border: '1.5px solid ' + T.brandBorder,
                borderBottom: '2px solid ' + T.brand,
                borderRadius: '8px',
                background: T.card,
                color: T.ink,
                font: 'inherit',
                fontWeight: 600,
                lineHeight: 1.55,
                outlineOffset: '1px',
              },
            });
          };
          const chunks = String(q.stem).split(BLANK_PATTERN);
          fillNodes = [h('span', { key: 'num' }, q.number + '. ')];
          if (chunks.length === 1) {
            fillNodes.push(h('span', { key: 'text-0' }, chunks[0]));
            fillNodes.push(renderFillBlank(0));
          } else {
            for (let ci = 0; ci < chunks.length; ci += 1) {
              fillNodes.push(h('span', { key: 'text-' + ci }, chunks[ci]));
              if (ci < chunks.length - 1) fillNodes.push(renderFillBlank(ci));
            }
          }
        } else {
          const blankTone = info
            ? (info.status === 'correct' ? 'correct' : info.status === 'wrong' ? 'wrong' : 'neutral')
            : 'neutral';
          const blankBg = blankTone === 'correct'
            ? T.successBg
            : blankTone === 'wrong'
              ? T.dangerBg
              : (graded ? T.soft : T.brandBg);
          const blankBorder = blankTone === 'correct' ? T.success : blankTone === 'wrong' ? T.danger : (graded ? T.line : T.brandBorder);

          // 题干空位：「（ ）」或「()」处插入可点击的答案空白。
          const stem = q.stem;
          const slot = stem.match(/（[ 　]*）|\([ 　]*\)/u);
          let base;
          let tail;
          if (slot) {
            base = stem.slice(0, slot.index);
            tail = stem.slice(slot.index + slot[0].length);
          } else {
            base = stem.replace(/[。！？.?!]$/u, '');
            tail = stem.slice(base.length) || '。';
          }
          blank = h('button', {
            type: 'button',
            'data-quiz-blank': idx,
            'aria-expanded': isOpen,
            'aria-controls': 'dsh-quiz-tray-' + idx,
            'aria-label': '第' + q.number + '题，' + q.type + '，' + (answer || '未答') + gradeWord + '，展开或收起选项',
            title: '点击选择答案',
            style: {
              display: 'inline-flex',
              alignItems: 'baseline',
              justifyContent: 'center',
              verticalAlign: 'baseline',
              padding: '0 5px',
              margin: '0 3px',
              lineHeight: 1.75,
              whiteSpace: 'nowrap',
              font: 'inherit',
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              color: T.ink,
              background: blankBg,
              border: isOpen ? '1.5px solid ' + T.brandBorder : '1px solid ' + blankBorder,
              borderRadius: '8px',
              cursor: graded ? 'default' : 'pointer',
              boxShadow: isOpen ? '0 0 0 2px ' + T.brandBg : 'none',
            },
            onClick: () => {
              setOpenIdx(isOpen ? null : idx);
              setStatusNote('');
            },
          },
            '（',
            h('span', {
              style: {
                display: 'inline-block',
                minWidth: '1.25em',
                textAlign: 'center',
                letterSpacing: '.04em',
                borderBottom: answer ? 'none' : '1px dashed currentColor',
              },
            }, answer || '\u3000'),
            '）'
          );
          fillNodes = [h('span', null, q.number + '. ' + base), blank, h('span', null, tail)];
        }

        const statusBadge = info ? h('span', {
          'data-quiz-status': info.status,
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            fontSize: '12px',
            fontWeight: 600,
            marginRight: '6px',
            padding: '1px 8px',
            borderRadius: '999px',
            color: T.ink,
            border: '1px solid ' + (info.status === 'correct' ? T.success : info.status === 'wrong' ? T.danger : T.line),
            background: info.status === 'correct' ? T.successBg : info.status === 'wrong' ? T.dangerBg : T.soft,
            whiteSpace: 'nowrap',
          },
        },
          h('span', {
            'aria-hidden': 'true',
            style: { color: info.status === 'correct' ? T.success : info.status === 'wrong' ? T.danger : T.muted, fontWeight: 700 },
          }, info.status === 'correct' ? '✓' : info.status === 'wrong' ? '✗' : '•'),
          info.status === 'correct' ? '正确' : info.status === 'wrong' ? '错误' : '未作答'
        ) : null;

        const stemEl = h('div', {
          style: {
            fontWeight: 600,
            lineHeight: 1.8,
            marginBottom: '9px',
            paddingLeft: '0',
            color: T.ink,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            minWidth: 0,
          },
        },
          mixed ? h('span', {
            style: {
              display: 'inline-block',
              fontSize: '11.5px',
              fontWeight: 500,
              lineHeight: 1.6,
              color: T.muted,
              background: T.soft,
              border: '1px solid ' + T.line,
              borderRadius: '999px',
              padding: '0 7px',
              marginRight: '6px',
              verticalAlign: '1px',
            },
          }, q.type) : null,
          statusBadge,
          ...fillNodes
        );

        const tray = !isFill && isOpen ? h('div', {
          id: 'dsh-quiz-tray-' + idx,
          'data-quiz-tray': idx,
          role: 'group',
          'aria-label': '第' + q.number + '题' + q.type + '快捷选择',
          style: {
            display: 'flex',
            gap: '6px',
            width: 'fit-content',
            maxWidth: '100%',
            flexWrap: 'wrap',
            alignItems: 'center',
            border: '1px solid ' + T.line,
            background: T.card,
            borderRadius: '12px',
            padding: '7px 8px',
            margin: '8px 0 4px',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)',
          },
        },
          h('span', { style: { fontSize: '11.5px', color: T.muted, margin: '0 2px' } }, '快速选择'),
          q.options.map((text, oi) => {
            const selected = chosen.includes(oi);
            const keyText = q.type === '判断' ? text : (LETTERS[oi] || String(oi + 1));
            const tone = optionTone(oi);
            const toneColor = tone === 'correct' ? T.success : tone === 'wrong' ? T.danger : (selected ? T.brand : T.ink);
            const toneBg = tone === 'correct' ? T.successBg : tone === 'wrong' ? T.dangerBg : (selected ? T.selectedBg : T.card);
            return h('button', {
              key: oi,
              type: 'button',
              'aria-label': (q.type === '判断' ? text : keyText + '. ' + text) + (tone === 'correct' ? '，正确选项' : tone === 'wrong' ? '，错选' : ''),
              'aria-pressed': selected,
              'data-quiz-tone': tone,
              disabled: graded,
              onClick: () => choose(idx, oi),
              style: {
                minWidth: q.type === '判断' ? 'auto' : '34px',
                height: '34px',
                padding: q.type === '判断' ? '0 12px' : '0 8px',
                boxSizing: 'border-box',
                border: '1.5px solid ' + (tone === 'correct' ? T.success : tone === 'wrong' ? T.danger : selected ? T.brandBorder : T.line),
                borderRadius: '9px',
                background: toneBg,
                color: toneColor,
                font: 'inherit',
                fontSize: '13px',
                fontWeight: selected || tone !== 'neutral' ? 600 : 500,
                lineHeight: 1,
                cursor: graded ? 'default' : 'pointer',
                opacity: 1,
              },
            }, keyText);
          }),
          h('button', {
            type: 'button',
            onClick: () => setOpenIdx(null),
            style: {
              height: '34px',
              padding: '0 11px',
              border: '1px solid ' + T.line,
              borderRadius: '9px',
              background: T.card,
              color: T.muted,
              font: 'inherit',
              fontSize: '13px',
              lineHeight: 1,
              cursor: 'pointer',
            },
          }, '收起')
        ) : null;

        const choices = isFill ? null : h('div', { style: { display: 'grid', gap: '7px', marginTop: '6px' } },
          q.options.map((text, oi) => {
            const selected = chosen.includes(oi);
            const keyText = q.type === '判断' ? '' : (LETTERS[oi] || String(oi + 1));
            const tone = optionTone(oi);
            const isCorrect = tone === 'correct';
            const isWrong = tone === 'wrong';
            const toneBorder = isCorrect ? T.success : isWrong ? T.danger : (selected ? T.brandBorder : T.line);
            const toneBg = isCorrect ? T.successBg : isWrong ? T.dangerBg : (selected ? T.selectedBg : T.card);
            const badgeBg = isCorrect ? T.successBg : isWrong ? T.dangerBg : (selected ? T.selectedBg : T.soft);
            const badgeBorder = isCorrect ? T.success : isWrong ? T.danger : (selected ? T.brandBorder : T.line);
            const mark = graded
              ? (isCorrect ? '✓ 正确' : isWrong ? '✗ 错选' : '')
              : (selected ? '✓ 已选' : '');
            const markColor = isCorrect ? T.success : isWrong ? T.danger : T.brand;
            return h('button', {
              key: oi,
              type: 'button',
              'aria-label': (q.type === '判断' ? text : LETTERS[oi] + '. ' + text) + (tone === 'correct' ? '，正确选项' : tone === 'wrong' ? '，错选' : ''),
              'aria-pressed': selected,
              'data-quiz-tone': tone,
              disabled: graded,
              onClick: () => choose(idx, oi),
              style: {
                display: 'flex',
                gap: '10px',
                alignItems: 'center',
                width: '100%',
                maxWidth: '100%',
                minHeight: '44px',
                boxSizing: 'border-box',
                textAlign: 'left',
                lineHeight: 1.55,
                padding: q.type === '判断' ? '8px 13px' : '8px 12px',
                border: (isCorrect || isWrong || selected || !graded ? '1.5px' : '1px') + ' solid ' + toneBorder,
                borderRadius: '10px',
                background: toneBg,
                color: T.ink,
                font: 'inherit',
                fontSize: '14px',
                fontWeight: selected || isCorrect || isWrong ? 600 : 500,
                cursor: graded ? 'default' : 'pointer',
                opacity: 1,
                transition: 'background-color 120ms ease, border-color 120ms ease',
              },
            },
              q.type !== '判断' ? h('span', {
                'aria-hidden': 'true',
                style: {
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '26px',
                  height: '26px',
                  flex: 'none',
                  borderRadius: '8px',
                  border: '1px solid ' + badgeBorder,
                  background: badgeBg,
                  color: T.ink,
                  fontSize: '12.5px',
                  fontWeight: 700,
                  lineHeight: 1,
                  fontVariantNumeric: 'tabular-nums',
                },
              }, keyText) : null,
              h('span', { style: { flex: '1 1 auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', minWidth: 0 } }, text),
              mark ? h('span', {
                'aria-hidden': 'true',
                style: {
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  marginLeft: 'auto',
                  flex: 'none',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: markColor,
                  whiteSpace: 'nowrap',
                },
              }, mark) : null
            );
          })
        );

        const fillAnswerLine = isFill && graded && info ? h('div', {
          'data-quiz-correct-answer': info.correctKey,
          style: {
            margin: '-2px 0 4px',
            padding: '8px 10px',
            borderLeft: '3px solid ' + T.success,
            borderRadius: '8px',
            background: T.successBg,
            fontSize: '13px',
            lineHeight: 1.7,
            color: T.ink,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          },
        },
          h('span', { style: { color: T.muted, marginRight: '6px' } }, '正确答案'),
          h('b', { style: { fontWeight: 600 } }, info.correctNorm.some(Boolean) ? fillDisplay(info.correctParts) : '未提供')
        ) : null;

        const isFocused = !!(focusState && focusState.idx === idx);
        return h('section', {
          key: idx,
          'data-quiz-item': idx,
          'data-quiz-focused': isFocused ? '1' : undefined,
          'aria-label': '第' + q.number + '题，' + q.type,
          style: {
            marginBottom: '10px',
            // scrollIntoView 时给上下方固定栏留出空间，避免跳到的题目被输入框/任务条遮住。
            scrollMarginTop: '16px',
            scrollMarginBottom: '170px',
            minWidth: 0,
            padding: '13px 14px',
            background: T.cardAlt,
            border: (isFocused ? '1.5px' : '1px') + ' solid ' + (isFocused ? T.brandBorder : T.line),
            borderRadius: '12px',
            boxShadow: isFocused ? '0 0 0 3px ' + T.brandBg : 'none',
          },
        }, stemEl, fillAnswerLine, tray, choices);
      }

      const startIdx = Math.min(page * pageSize, Math.max(0, total - 1));
      const endIdx = Math.min(startIdx + pageSize, total);
      const visibleIdx = [];
      for (let i = startIdx; i < endIdx; i += 1) visibleIdx.push(i);

      const mapSection = h('section', { 'aria-label': '查看全卷', style: { marginTop: '4px' } },
        h('h3', { style: { margin: '0 0 10px', fontSize: '13px', fontWeight: 600, color: T.ink } }, graded ? '点击题号查看对应题目' : '点击题号返回作答'),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '0 0 12px' } },
          questions.map((q, idx) => {
            const ans = answerOf(q, idx);
            const info = gradeInfoOf(idx);
            const tone = info
              ? (info.status === 'correct' ? 'correct' : info.status === 'wrong' ? 'wrong' : 'neutral')
              : 'neutral';
            const gradeWord = info
              ? (info.status === 'correct' ? '，回答正确' : info.status === 'wrong' ? '，回答错误' : '，未作答')
              : '';
            const tileBg = tone === 'correct' ? T.successBg : tone === 'wrong' ? T.dangerBg : T.soft;
            const tileBorder = tone === 'correct' ? T.success : tone === 'wrong' ? T.danger : T.line;
            return h('button', {
              key: idx,
              type: 'button',
              'aria-label': '第' + q.number + '题，' + (ans || '未答') + gradeWord + (graded ? '，返回查看' : '，返回修改'),
              'data-quiz-map-tone': tone,
              onClick: () => jumpTo(idx),
              style: {
                display: 'inline-flex',
                alignItems: 'baseline',
                gap: '5px',
                border: '1.5px solid ' + tileBorder,
                background: tileBg,
                borderRadius: '9px',
                padding: '5px 10px',
                color: T.ink,
                font: 'inherit',
                fontSize: '13px',
                lineHeight: 1.5,
                cursor: 'pointer',
              },
            },
              h('span', null, q.number + '.'),
              h('b', {
                style: {
                  fontWeight: ans || tone !== 'neutral' ? 600 : 500,
                  color: ans || tone !== 'neutral' ? T.ink : T.muted,
                },
              }, ans || '未答')
            );
          })
        ),
        h('p', { style: { margin: '0 0 6px', fontSize: '12.5px', color: T.muted } }, graded ? '作答预览' : '输入框预览'),
        h('div', {
          style: {
            padding: '11px 12px',
            background: T.cardAlt,
            border: '1px solid ' + T.line,
            borderRadius: '10px',
            fontSize: '13px',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            fontVariantNumeric: 'tabular-nums',
            color: T.ink,
          },
        }, compact)
      );

      const nav = pageCount > 1 ? h('nav', {
        'aria-label': '试卷翻页',
        style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginTop: '12px', marginBottom: '2px' },
      },
        h('button', {
          type: 'button',
          disabled: page === 0,
          onClick: () => goPage(page - 1),
          style: ghostButtonStyle({ fontSize: '12.5px', padding: '3px 9px', opacity: page === 0 ? 0.45 : 1, cursor: page === 0 ? 'default' : 'pointer' }),
        }, '上一页'),
        h('span', {
          style: { fontSize: '12.5px', color: T.muted, fontVariantNumeric: 'tabular-nums' },
        }, '第 ' + (page + 1) + ' / ' + pageCount + ' 页'),
        h('button', {
          type: 'button',
          disabled: page === pageCount - 1,
          onClick: () => goPage(page + 1),
          style: ghostButtonStyle({ fontSize: '12.5px', padding: '3px 9px', opacity: page === pageCount - 1 ? 0.45 : 1, cursor: page === pageCount - 1 ? 'default' : 'pointer' }),
        }, '下一页')
      ) : null;

      const statsRow = graded ? h('div', {
        role: 'group',
        'aria-label': '分题型正确率',
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
          gap: '8px',
          alignItems: 'stretch',
          margin: '10px 0 12px',
        },
      },
        h('div', {
          style: { gridColumn: '1 / -1', fontSize: '12px', fontWeight: 600, color: T.muted, marginBottom: '-1px' },
        }, '分题型正确率 · 点击跳转'),
        typeStats.map((s) => {
          const toneBg = s.pct === 100 ? T.successBg : s.pct === 0 ? T.dangerBg : T.soft;
          const toneBorder = s.pct === 100 ? T.success : s.pct === 0 ? T.danger : T.line;
          const target = nextStatTarget(s);
          const targetNumber = questions[target].number;
          const targetHint = s.indices.length > 1
            ? '点击跳转到第 ' + targetNumber + ' 题；再次点击切换到下一道' + s.type + '题'
            : '点击跳转到第 ' + targetNumber + ' 题';
          return h('button', {
            key: s.type,
            type: 'button',
            'data-quiz-stat': s.type,
            'data-quiz-stat-target': String(targetNumber),
            'aria-label': s.type + '题，正确 ' + s.correct + ' / ' + s.total + '，' + s.pct + '%。' + targetHint,
            title: targetHint,
            onClick: () => jumpStat(s),
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              width: '100%',
              boxSizing: 'border-box',
              border: '1px solid ' + toneBorder,
              background: toneBg,
              color: T.ink,
              borderRadius: '10px',
              padding: '7px 10px',
              font: 'inherit',
              fontSize: '12.5px',
              lineHeight: 1.5,
              fontVariantNumeric: 'tabular-nums',
              textAlign: 'left',
              cursor: 'pointer',
              transition: 'border-color 120ms ease, box-shadow 120ms ease',
            },
          },
            h('span', { style: { display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, width: '100%' } },
              h('span', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' } },
                h('span', { style: { color: T.muted, fontWeight: 600, whiteSpace: 'nowrap' } }, s.type),
                h('span', {
                  style: {
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '2px',
                    color: T.ink,
                    fontSize: '11.5px',
                    fontWeight: 600,
                    background: T.card,
                    border: '1px solid ' + T.line,
                    borderRadius: '999px',
                    padding: '0 6px',
                    whiteSpace: 'nowrap',
                  },
                }, '第' + targetNumber + '题', h('span', { 'aria-hidden': 'true', style: { color: T.muted, marginLeft: '1px' } }, '›'))
              ),
              h('b', { style: { fontWeight: 700, color: T.ink, whiteSpace: 'nowrap' } }, s.correct + '/' + s.total + ' · ' + s.pct + '%')
            )
          );
        })
      ) : null;

      return h('div', {
        ref: cardRef,
        className: 'dsh-quiz-draft',
        'data-quiz-draft': '1',
        role: 'region',
        'aria-label': '随堂点答：' + sheet.title,
        style: CARD_STYLE,
      },
        h('header', {
          style: { display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
            h('span', {
              style: {
                display: 'inline-flex',
                alignItems: 'center',
                fontSize: '11.5px',
                fontWeight: 700,
                lineHeight: 1.6,
                letterSpacing: '.08em',
                color: T.brand,
                background: T.brandBg,
                border: '1px solid ' + T.brandBorder,
                borderRadius: '999px',
                padding: '1px 9px',
                whiteSpace: 'nowrap',
              },
            }, '随堂点答'),
            h('span', { style: { fontSize: '12px', color: T.muted, fontWeight: 500 } }, graded ? '批改结果' : '互动练习'),
            typeof onCollapse === 'function' ? h('button', {
              type: 'button',
              title: '收起答题面板，题目仍保留在对话记录中',
              onClick: onCollapse,
              style: ghostButtonStyle({ marginLeft: 'auto', fontSize: '12px', padding: '3px 10px', minHeight: '28px', color: T.muted }),
            }, '收起') : null
          ),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
            h('h2', {
              style: { margin: 0, fontSize: '17px', fontWeight: 700, lineHeight: 1.45, color: T.ink, minWidth: 0, overflowWrap: 'anywhere', flex: '1 1 200px' },
            }, sheet.title),
            h('span', {
              style: {
                flex: 'none',
                fontSize: '12.5px',
                fontWeight: 600,
                color: T.ink,
                background: T.soft,
                border: '1px solid ' + T.line,
                borderRadius: '999px',
                padding: '3px 11px',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              },
            }, graded
              ? '正确 ' + correctCount + ' / ' + total + ' · ' + correctPct + '%'
              : '已答 ' + answeredCount + ' / ' + total)
          )
        ),
        statsRow,
        mapMode ? null : h('p', {
          style: { margin: '0 0 12px', fontSize: '13px', color: T.muted, lineHeight: 1.65 },
        }, guide),
        !mapMode && sheet.passage ? h('div', {
          style: {
            whiteSpace: 'pre-wrap',
            margin: '0 0 14px',
            border: '1px solid ' + T.line,
            borderLeft: '3px solid ' + T.brand,
            borderRadius: '10px',
            padding: '10px 12px',
            background: T.cardAlt,
            color: T.ink,
            lineHeight: 1.75,
          },
        }, sheet.passage) : null,
        mapMode ? mapSection : h('div', null, visibleIdx.map(renderQuestion), nav),
        h('footer', {
          style: {
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
            flexWrap: 'wrap',
            marginTop: '14px',
            paddingTop: '12px',
            borderTop: '1px solid ' + T.line,
          },
        },
          h('button', {
            type: 'button',
            disabled: busy,
            onClick: toggleMap,
            style: ghostButtonStyle({ opacity: busy ? 0.5 : 1, cursor: busy ? 'default' : 'pointer' }),
          }, mapMode ? '返回做题' : '查看全卷'),
          graded ? null : h('button', {
            type: 'button',
            disabled: fillDisabled,
            onClick: handleFill,
            style: {
              font: 'inherit',
              fontSize: '13px',
              fontWeight: 600,
              lineHeight: 1.5,
              color: T.primaryInk,
              background: T.primaryBg,
              border: 0,
              borderRadius: '10px',
              padding: '7px 14px',
              minHeight: '34px',
              boxSizing: 'border-box',
              opacity: fillDisabled ? 0.45 : 1,
              cursor: fillDisabled ? 'default' : 'pointer',
              whiteSpace: 'nowrap',
            },
          }, fillLabel),
          graded ? h('button', {
            type: 'button',
            'data-quiz-export': 'txt',
            title: '导出包含题目、你的作答与正确答案的 TXT 文件',
            onClick: () => handleExport('txt'),
            style: ghostButtonStyle({ fontSize: '12.5px', padding: '4px 10px' }),
          }, '导出 TXT') : null,
          graded ? h('button', {
            type: 'button',
            'data-quiz-export': 'md',
            title: '导出包含题目、你的作答与正确答案的 Markdown 文件',
            onClick: () => handleExport('md'),
            style: ghostButtonStyle({ fontSize: '12.5px', padding: '4px 10px' }),
          }, '导出 MD') : null
        ),
        h('p', {
          role: 'status',
          'aria-live': 'polite',
          style: {
            margin: '8px 0 0',
            fontSize: '12.5px',
            lineHeight: 1.55,
            color: statusNote ? T.danger : T.muted,
          },
        }, statusText)
      );
    }

    function QuizView(props) {
      const { block, phase, inputActions, sessionId } = props || {};
      const sheet = useMemo(() => (block ? readSheet(block) : null), [block]);
      const panelKey = String((block && (block.callId || block.seq)) || 'quiz');
      const ready = phase === 'result' && !!sheet && !(block && block.isError);

      useEffect(() => {
        if (!ready) return;
        publishQuiz(sessionId, { key: panelKey, sheet, inputActions });
      }, [ready, panelKey, sheet, inputActions, sessionId]);

      if (phase !== 'result') {
        return h('div', {
          style: Object.assign({}, CARD_STYLE, {
            padding: '10px 12px',
            color: T.muted,
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }),
        },
          h('span', {
            style: { display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: T.brand, flex: 'none' },
            'aria-hidden': 'true',
          }),
          '正在生成随堂点答试卷…'
        );
      }

      if (block && block.isError) {
        const detail = errorTextOf(block);
        return h('div', {
          role: 'alert',
          style: Object.assign({}, CARD_STYLE, { borderColor: T.danger }),
        },
          h('div', { style: { fontWeight: 600, color: T.danger, marginBottom: '4px' } }, '随堂点答未能生成'),
          detail ? h('div', { style: { whiteSpace: 'pre-wrap', fontSize: '13px' } }, detail) : null,
          h('div', { style: { marginTop: '6px', fontSize: '12.5px', color: T.muted } }, '请调整题目内容或数量后重试。')
        );
      }

      if (!sheet) {
        return h('div', {
          style: Object.assign({}, CARD_STYLE, { padding: '10px 12px' }),
        },
          h('div', { style: { fontWeight: 600, marginBottom: '4px' } }, '答题卡片数据不完整'),
          h('div', { style: { fontSize: '12.5px', color: T.muted } }, '请重新调用 show_quiz 生成试卷。')
        );
      }

      // 完整答题卡在对话流本条回复的末尾渲染；过程组里仅保留说明。
      return h('div', {
        className: 'dsh-quiz-draft-anchor',
        'data-quiz-draft-anchor': '1',
        style: Object.assign({}, CARD_STYLE, {
          padding: '9px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
          maxHeight: 'none',
          overflow: 'visible',
        }),
      },
        h('span', {
          style: { fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' },
        }, '随堂点答：' + sheet.title),
        h('span', {
          style: { fontSize: '12.5px', color: T.muted, minWidth: 0 },
        }, '共 ' + sheet.questions.length + ' 题 · 答题卡片见本条回复下方。'),
      );
    }

    function GradeView(props) {
      const { block, phase } = props || {};
      const grade = useMemo(() => (block ? readGrading(block) : null), [block]);

      if (phase !== 'result') {
        return h('div', {
          style: Object.assign({}, CARD_STYLE, {
            padding: '10px 12px',
            color: T.muted,
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }),
        },
          h('span', {
            style: { display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: T.brand, flex: 'none' },
            'aria-hidden': 'true',
          }),
          '正在批改随堂点答…'
        );
      }

      if (block && block.isError) {
        return h('div', {
          role: 'alert',
          style: Object.assign({}, CARD_STYLE, { borderColor: T.danger }),
        },
          h('div', { style: { fontWeight: 600, color: T.danger, marginBottom: '4px' } }, '随堂点答未能完成批改'),
          errorTextOf(block) ? h('div', { style: { whiteSpace: 'pre-wrap', fontSize: '13px' } }, errorTextOf(block)) : null,
          h('div', { style: { marginTop: '6px', fontSize: '12.5px', color: T.muted } }, '请按工具提示修正题号或答案后重试。')
        );
      }

      if (!grade) {
        return h('div', {
          style: Object.assign({}, CARD_STYLE, { padding: '10px 12px' }),
        },
          h('div', { style: { fontWeight: 600, marginBottom: '4px' } }, '批改数据不完整'),
          h('div', { style: { fontSize: '12.5px', color: T.muted } }, '请重新调用 grade_quiz 提交批改结果。')
        );
      }

      return h('div', {
        className: 'dsh-quiz-draft-grade-anchor',
        'data-quiz-draft-grade-anchor': '1',
        style: Object.assign({}, CARD_STYLE, {
          padding: '9px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
          maxHeight: 'none',
          overflow: 'visible',
        }),
      },
        h('span', {
          style: { fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' },
        }, grade.title ? '随堂点答批改：' + grade.title : '随堂点答批改完成'),
        h('span', {
          style: { fontSize: '12.5px', color: T.muted, minWidth: 0 },
        }, '共 ' + grade.results.length + ' 题 · 着色与分题型正确率已同步到答题卡片。'),
      );
    }

    /**
     * 对话内答题卡片：注册在 conversation.chat.turnTail。
     * 未批改时跟随最近一次 show_quiz 所在回复；批改后切到最近一次 grade_quiz 所在回复，
     * 使用原试卷和批改数据渲染只读着色卡。
     */
    function QuizTail(props) {
      const { turn, sessionId, inputActions, useChat } = props || {};
      const selection = (useChat ? useChat(selectLatestQuizState) : null) || EMPTY_SELECTION;
      const { quizNode, gradeNode, quizRoot, gradeRoot, sheet, grade } = selection;
      const gradeMatches = !!(sheet && grade
        && (!grade.title || grade.title === sheet.title)
        && nodeSeq(gradeNode) >= nodeSeq(quizNode));
      const activeNode = gradeMatches ? gradeNode : quizNode;
      const activeRoot = gradeMatches ? gradeRoot : quizRoot;
      const grading = gradeMatches ? grade : null;
      const key = String((activeRoot && (activeRoot.callId || activeRoot.seq)) || 'quiz');
      const nodeTurn = turnNumberOfNode(activeNode);
      const currentTurn = turn && typeof turn === 'object' ? turn.turn : undefined;
      const ready = !!sheet && nodeTurn !== undefined && nodeTurn === currentTurn;

      useEffect(() => {
        if (!ready) return;
        publishQuiz(sessionId, { key, sheet, inputActions });
      }, [ready, key, sheet, inputActions, sessionId]);

      if (!ready) return null;
      return h(QuizPanelBody, {
        key,
        cardKey: key,
        sessionId,
        inputActions,
        sheet,
        grading,
      });
    }

    /** 只在当前回复确实挂载了题卡时订阅面板 store，避免历史里每个 turnTail 都监听全局更新。 */
    function QuizPanelBody(props) {
      const { cardKey, sessionId, inputActions, sheet, grading } = props || {};
      const entry = useQuizPanel(sessionId);
      const key = cardKey;
      const sid = sessionKey(sessionId);
      const sameEntry = !!(entry && entry.key === key);
      const hidden = sameEntry && !!entry.hidden;
      const actions = inputActions || (sameEntry ? entry.inputActions : undefined);
      return h('div', {
        className: 'dsh-quiz-draft-inline',
        'data-quiz-draft-inline': hidden ? 'collapsed' : '1',
        style: {
          boxSizing: 'border-box',
          width: '100%',
          maxWidth: '100%',
          minWidth: 0,
          margin: '10px 0 4px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: '6px',
        },
      },
      hidden ? h('button', {
        type: 'button',
        'data-quiz-draft-reopen': '1',
        onClick: () => publishQuiz(sid, {
          key,
          sheet,
          inputActions: actions,
        }, true),
        style: {
          maxWidth: '100%',
          minWidth: 0,
          padding: '5px 12px',
          border: '1px solid ' + T.line,
          borderRadius: '999px',
          background: T.soft,
          color: T.ink,
          font: 'inherit',
          fontSize: '12.5px',
          lineHeight: 1.5,
          cursor: 'pointer',
          overflowWrap: 'anywhere',
          textAlign: 'center',
        },
      }, '随堂点答 · ' + sheet.title + ' · 展开答题面板') : null,
      h('div', {
        'data-quiz-draft-card': hidden ? 'hidden' : 'shown',
        'aria-hidden': hidden ? 'true' : undefined,
        style: {
          display: hidden ? 'none' : 'block',
          width: '100%',
          minWidth: 0,
        },
      }, h(QuizCard, {
        key,
        sheet,
        inputActions: actions,
        onCollapse: () => hideQuiz(sid, key),
        grading,
      })));
    }

    function apply(ctx) {
      const slots = ctx.slots ?? (typeof ctx.get === 'function' ? ctx.get('slots') : undefined);
      if (!slots || typeof slots.inject !== 'function' || typeof slots.register !== 'function') {
        console.error('[dsh-quiz-draft] slots 服务不可用，答题卡片未注册');
        return;
      }
      slots.inject('tool.call.toolview', () => slots.register(
        {
          name: 'tool.call.toolview',
          key: 'show_quiz',
          label: '随堂点答',
        },
        QuizView
      ));
      slots.inject('tool.call.toolview', () => slots.register(
        {
          name: 'tool.call.toolview',
          key: 'grade_quiz',
          label: '随堂点答批改',
        },
        GradeView
      ));
      slots.inject('conversation.chat.turnTail', () => slots.register(
        {
          name: 'conversation.chat.turnTail',
          id: 'dsh-quiz-draft-panel',
          order: 10,
          label: '随堂点答答题面板',
        },
        QuizTail
      ));
    }

    return {
      inject: ['slots'],
      apply,
    };
  },
});
