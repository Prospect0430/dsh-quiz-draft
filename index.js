// dsh-quiz-draft · Host side
// 随堂点答：把原 ChatGPT 桌面版 MCP Apps 插件「quiz-draft」移植为 DSH 原生插件。
// 只生成并规范化试卷；作答、回填草稿由 client.js 的原生答题卡片完成（不自动发送）。

export const inject = ['tools'];

const TYPES = new Set(['单选', '多选', '判断']);
const MAX_QUESTIONS = 100;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 8;
const LETTERS = 'ABCDEFGH';

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** 去掉模型可能带上的选项前缀（如 "A." "A、" "A)"），避免卡片上出现 "A A."。 */
function stripOptionLabel(text, index) {
  const letter = LETTERS[index];
  if (!letter) return text.trim();
  const pattern = new RegExp('^' + letter + '\\s*[.．、:：)）]\\s*', 'u');
  return text.replace(pattern, '').trim();
}

/**
 * 校验并规范化输入，返回试卷对象。
 * 结构化输出：
 *   { title: string, passage?: string, questions: [{ number, type, stem, options }] }
 * 判断题的 options 固定为 ["正确", "错误"]，不采用调用方传入的选项。
 */
export function normalizeQuiz(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('题目数据无效：需要一个包含 title 与 questions 的对象');
  }
  const title = cleanText(input.title);
  if (!title) throw new Error('试卷标题不能为空');
  if (title.length > 200) throw new Error('试卷标题过长（最多 200 个字符）');

  const passage = cleanText(input.passage);
  if (passage.length > 20000) throw new Error('阅读材料过长（最多 20000 个字符）');

  const rawQuestions = input.questions;
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    throw new Error('至少需要 1 道题（questions 不能为空）');
  }
  if (rawQuestions.length > MAX_QUESTIONS) {
    throw new Error('一次最多生成 ' + MAX_QUESTIONS + ' 道题，请分批出题（当前 ' + rawQuestions.length + ' 题）');
  }

  const usedNumbers = new Set();
  const questions = rawQuestions.map((raw, index) => {
    const ordinal = index + 1;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('第 ' + ordinal + ' 题格式无效');
    }

    const type = cleanText(raw.type);
    if (!TYPES.has(type)) {
      throw new Error('第 ' + ordinal + ' 题的 type 必须是「单选」「多选」「判断」之一');
    }

    const stem = typeof raw.stem === 'string' ? raw.stem.trim() : '';
    if (!stem) throw new Error('第 ' + ordinal + ' 题的题干（stem）不能为空');

    let number = ordinal;
    if (raw.number !== undefined && raw.number !== null) {
      number = Number(raw.number);
      if (!Number.isInteger(number) || number < 1 || number > 10000) {
        throw new Error('第 ' + ordinal + ' 题的题号（number）必须是 1–10000 的正整数');
      }
    }
    if (usedNumbers.has(number)) {
      throw new Error('题号 ' + number + ' 重复，请保证每题 number 唯一');
    }
    usedNumbers.add(number);

    let options;
    if (type === '判断') {
      options = ['正确', '错误'];
    } else {
      if (!Array.isArray(raw.options)) {
        throw new Error('第 ' + ordinal + ' 题是' + type + '题，必须提供 options 数组');
      }
      if (raw.options.length < MIN_OPTIONS || raw.options.length > MAX_OPTIONS) {
        throw new Error('第 ' + ordinal + ' 题的选项数量必须在 ' + MIN_OPTIONS + '–' + MAX_OPTIONS + ' 之间（当前 ' + raw.options.length + ' 个）');
      }
      options = raw.options.map((item, optionIndex) => {
        const text = typeof item === 'string' ? item.trim() : '';
        if (!text) {
          throw new Error('第 ' + ordinal + ' 题的第 ' + (optionIndex + 1) + ' 个选项不能为空');
        }
        return stripOptionLabel(text, optionIndex);
      });
      if (options.some((item) => !item)) {
        throw new Error('第 ' + ordinal + ' 题存在只有选项前缀、没有内容的选项');
      }
      if (new Set(options).size !== options.length) {
        throw new Error('第 ' + ordinal + ' 题存在重复的选项');
      }
    }

    return { number, type, stem, options };
  });

  const sheet = { title, questions };
  if (passage) sheet.passage = passage;
  return sheet;
}

const MAX_ANSWER_LENGTH = 200;
const MAX_GRADE_RESULTS = 100;

/**
 * 把用户答案/正确答案归一化，便于比较。
 * 单选、多选：只保留 A–H 字母并转大写、去重、按字母排序（AC 与 CA 等价）。
 * 判断：把「对/错/√/×/true/false」等常见写法统一为「正确」「错误」。
 * 空字符串、-、—、－ 表示未作答。
 */
export function normalizeAnswerKey(value) {
  const raw = cleanText(value);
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

/**
 * 校验并规范化助手的批改结果。
 * 只包含用户实际作答和正确选项，不生成/泄露答案给未作答者；由助手完成判断后回传。
 */
export function normalizeGrade(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('批改数据无效：需要一个包含 title 与 results 的对象');
  }
  const title = cleanText(input.title);
  if (!title) throw new Error('批改数据缺少试卷标题（title）');
  if (title.length > 200) throw new Error('试卷标题过长（最多 200 个字符）');

  const rawResults = input.results;
  if (!Array.isArray(rawResults) || rawResults.length === 0) {
    throw new Error('至少需要 1 条批改结果（results 不能为空）');
  }
  if (rawResults.length > MAX_GRADE_RESULTS) {
    throw new Error('一次最多提交 ' + MAX_GRADE_RESULTS + ' 条批改结果');
  }

  const usedNumbers = new Set();
  const results = rawResults.map((raw, index) => {
    const ordinal = index + 1;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('第 ' + ordinal + ' 条批改结果格式无效');
    }
    const number = Number(raw.number);
    if (!Number.isInteger(number) || number < 1 || number > 10000) {
      throw new Error('第 ' + ordinal + ' 条批改结果的题号（number）必须是 1–10000 的正整数');
    }
    if (usedNumbers.has(number)) {
      throw new Error('批改结果中的题号 ' + number + ' 重复');
    }
    usedNumbers.add(number);

    const correctAnswer = typeof raw.correctAnswer === 'string' ? raw.correctAnswer.trim() : '';
    if (!correctAnswer) throw new Error('第 ' + number + ' 题缺少正确答案（correctAnswer）');
    if (correctAnswer.length > MAX_ANSWER_LENGTH) {
      throw new Error('第 ' + number + ' 题的正确答案过长（最多 ' + MAX_ANSWER_LENGTH + ' 个字符）');
    }
    const userAnswer = raw.userAnswer === undefined || raw.userAnswer === null
      ? ''
      : (typeof raw.userAnswer === 'string' ? raw.userAnswer.trim() : String(raw.userAnswer).trim());
    if (userAnswer.length > MAX_ANSWER_LENGTH) {
      throw new Error('第 ' + number + ' 题的用户答案过长（最多 ' + MAX_ANSWER_LENGTH + ' 个字符）');
    }

    const correctKey = normalizeAnswerKey(correctAnswer);
    if (!correctKey) throw new Error('第 ' + number + ' 题的正确答案无效');
    const userKey = normalizeAnswerKey(userAnswer);
    const status = userKey === '' ? 'unanswered' : (userKey === correctKey ? 'correct' : 'wrong');
    return { number, userAnswer, correctAnswer, status };
  });

  return { title, results };
}

const parameters = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: '试卷标题，例如「三年级英语随堂点答」。',
    },
    passage: {
      type: 'string',
      description: '可选的阅读材料/短文/语段，显示在题目上方，保留换行。',
    },
    questions: {
      type: 'array',
      description: '题目列表，1–100 道题。',
      items: {
        type: 'object',
        properties: {
          number: {
            type: 'integer',
            description: '题号（正整数，全卷唯一）；省略时按顺序 1、2、3… 自动编号。',
          },
          type: {
            type: 'string',
            enum: ['单选', '多选', '判断'],
            description: '题型：单选、多选或判断。',
          },
          stem: {
            type: 'string',
            description: '题干。可在需要填写答案的位置用「（ ）」或「()」留出空位。',
          },
          options: {
            type: 'array',
            description: '仅单选/多选题需要：2–8 个互不相同的非空选项，不要带 A. / B. 前缀；判断题可省略（固定为 正确/错误）。',
            items: { type: 'string' },
          },
        },
        required: ['type', 'stem'],
      },
    },
  },
  required: ['title', 'questions'],
};

const output = {
  schema: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      passage: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer' },
            type: { type: 'string', enum: ['单选', '多选', '判断'] },
            stem: { type: 'string' },
            options: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['number', 'type', 'stem', 'options'],
        },
      },
    },
    required: ['title', 'questions'],
  },
  render(_args, value) {
    const sheet = value;
    const count = sheet && Array.isArray(sheet.questions) ? sheet.questions.length : 0;
    const label = sheet && typeof sheet.title === 'string' ? '《' + sheet.title + '》' : '';
    return [
      {
        type: 'text',
        text: '已生成随堂点答' + label + '，共 ' + count + ' 题。答题卡片已显示给用户：请等待用户在卡片中作答后点击「填入输入框」并自行发送答案，再根据用户发送的作答内容批改和讲解，不要替用户作答或自动提交。批改后请调用 grade_quiz，逐题传回用户实际作答（userAnswer）与正确答案（correctAnswer），以便答题卡片着色并显示分题型正确率；未作答的题也要列入，userAnswer 用 - 表示。',
      },
    ];
  },
  presentationMeta(_args, value) {
    return value;
  },
};

export function apply(ctx) {
  const tools = ctx.tools ?? (typeof ctx.get === 'function' ? ctx.get('tools') : undefined);
  if (!tools || typeof tools.register !== 'function') {
    console.error('[dsh-quiz-draft] tools 服务不可用，插件未注册');
    return;
  }

  tools.register({
    name: 'show_quiz',
    description:
      '生成一份可交互的随堂点答试卷，由 DSH 原生答题卡片呈现（支持单选、多选、判断、翻页、查看全卷、修改答案，以及把作答结果填入当前输入框草稿，不自动发送）。' +
      '当用户要求随堂点答、听写、小测、出题并作答、先作答再批改时调用。只出题、不提供答案、不替用户作答；用户自行发送答案后，再依据用户发送的作答内容批改讲解。' +
      'questions 至少 1 题、最多 100 题；每题 type 为「单选」「多选」「判断」；单选/多选必须给出 2–8 个互不相同的 options（不带 A. 前缀）；判断题 options 可省略（固定显示 正确/错误）。题干可用「（ ）」留出答案空位。',
    parameters,
    output,
    async execute(args) {
      return normalizeQuiz(args);
    },
    isConcurrencySafe() {
      return true;
    },
  });

  const gradeParameters = {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: '试卷标题，必须与 show_quiz 生成的原试卷标题一致。',
      },
      results: {
        type: 'array',
        description: '逐题批改结果，应覆盖原试卷的全部题号（未作答的题也要列出）。',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer', description: '原试卷的题号。' },
            userAnswer: {
              type: 'string',
              description: '用户实际发送的该题作答：单选/多选用大写字母（多选如 AC），判断用「正确」或「错误」；未作答写 - 或留空。',
            },
            correctAnswer: {
              type: 'string',
              description: '该题的正确答案，格式同 userAnswer：单选/多选用大写字母（多选如 AC），判断用「正确」或「错误」。',
            },
          },
          required: ['number', 'userAnswer', 'correctAnswer'],
        },
      },
    },
    required: ['title', 'results'],
  };

  const gradeOutput = {
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        results: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              number: { type: 'integer' },
              userAnswer: { type: 'string' },
              correctAnswer: { type: 'string' },
              status: { type: 'string', enum: ['correct', 'wrong', 'unanswered'] },
            },
            required: ['number', 'userAnswer', 'correctAnswer', 'status'],
          },
        },
      },
      required: ['title', 'results'],
    },
    render(_args, value) {
      const grade = value;
      const total = grade.results.length;
      let correct = 0;
      let wrong = 0;
      let unanswered = 0;
      for (const item of grade.results) {
        if (item.status === 'correct') correct += 1;
        else if (item.status === 'wrong') wrong += 1;
        else unanswered += 1;
      }
      return [
        {
          type: 'text',
          text: '已记录《' + grade.title + '》的批改结果：共 ' + total + ' 题，答对 ' + correct + ' 题，答错 ' + wrong + ' 题，未答 ' + unanswered + ' 题。答题卡片已切换为批改视图：正确选项高亮、错选项标红，并显示分题型正确率。请同时用文字对错题进行讲解。',
        },
      ];
    },
    presentationMeta(_args, value) {
      return value;
    },
  };

  tools.register({
    name: 'grade_quiz',
    description:
      '用户发送随堂点答的作答后，由助手批改并调用本工具，把逐题批改结果写回答题卡片：正确选项高亮、错选标红，并展示各题型正确率。 ' +
      '仅在用户已经发送答案后调用；不要替用户作答。title 必须与最近一次 show_quiz 的标题一致。results 必须覆盖原试卷全部题号（未答也列出，userAnswer 用 - 或空）。' +
      '每个 result 提供 number、userAnswer（用户实际发送的答案）和 correctAnswer（正确答案）；单选/多选用大写字母（多选如 AC），判断用「正确」或「错误」。',
    parameters: gradeParameters,
    output: gradeOutput,
    async execute(args) {
      return normalizeGrade(args);
    },
    isConcurrencySafe() {
      return true;
    },
  });
}
