// eaue-drill 共享核心：解析、校验、来源台账、间隔重复调度。
// 只用 node: 内置模块；不联网；日期一律来自参数，不读取系统当前时间。
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export const SKILL_NAME = "eaue-drill";

export const QUESTION_TYPES = ["single", "multi", "tf", "essay"];
export const CAUSES = ["概念不清", "记忆混淆", "审题失误", "法条理解错误", "推理跳跃", "表述不规范"];
export const GRADES = ["again", "hard", "good", "easy"];
export const KIND_VALUES = ["statute", "judicial_interpretation", "case", "book", "journal", "web", "report", "other"];
export const STATUS_VALUES = ["verified", "unverified", "not_found"];

export const EASE_INIT = 2.5;
export const EASE_MIN = 1.3;
export const EASE_MAX = 3.0;

// 校验失败：退出码 1（不落盘）；用法/路径错误：退出码 2。
export class ValidationError extends Error {}
export class UsageError extends Error {}

const REF_RE = /\[S(\d+)@([^\]]*)\]/g;

// ---------- 解析 questions.md ----------

function parseCommand(line) {
  const trimmed = line.trim();
  const match = /^\\([A-Za-z]+)/.exec(trimmed);
  if (!match) return null;
  const cmd = match[1];
  const rest = trimmed.slice(match[0].length);
  const args = [...rest.matchAll(/\{([^{}]*)\}/g)].map((x) => x[1]);
  return { cmd, args, rest };
}

export function refsIn(text) {
  return [...text.matchAll(REF_RE)].map((m) => ({ id: `S${m[1]}`, locator: m[2] }));
}

export function parseQuestions(text) {
  const lines = text.split(/\r?\n/);
  const questions = [];
  let current = null;
  let currentField = null;

  const pushQuestion = () => {
    if (current) {
      const allText = [
        current.stem,
        current.explain,
        current.basis,
        current.trap,
        current.variant,
        ...Object.values(current.options),
      ].join("\n");
      const known = new Set(current.basisRefs.map((r) => `${r.id}@${r.locator}`));
      for (const ref of refsIn(allText)) {
        if (!known.has(`${ref.id}@${ref.locator}`)) current.basisRefs.push(ref);
      }
      questions.push(current);
    }
  };

  for (const line of lines) {
    const parsed = parseCommand(line);
    if (!parsed) {
      // 多行续写：并入当前字段。
      if (current && currentField && line.trim() !== "") {
        current[currentField] = `${current[currentField]}${current[currentField] ? "\n" : ""}${line.trim()}`;
      }
      continue;
    }
    const { cmd, args } = parsed;
    if (cmd === "q") {
      pushQuestion();
      current = {
        id: args[0] ?? "",
        type: args[1] ?? "",
        subject: args[2] ?? "",
        stem: args[3] ?? "",
        options: {},
        ans: "",
        mine: "",
        explain: "",
        basis: "",
        basisRefs: [],
        trap: "",
        variant: "",
        cause: "",
        cards: [],
      };
      currentField = null;
    } else if (!current) {
      throw new ValidationError(`命令 \\${cmd} 出现在题块之外`);
    } else {
      switch (cmd) {
        case "opt":
          current.options[args[0] ?? ""] = args[1] ?? "";
          currentField = null;
          break;
        case "ans":
          current.ans = (args[0] ?? "").trim();
          currentField = "ans";
          break;
        case "mine":
          current.mine = (args[0] ?? "").trim();
          currentField = "mine";
          break;
        case "explain":
          current.explain = args[0] ?? "";
          currentField = "explain";
          break;
        case "basis":
          current.basis = args[0] ?? "";
          current.basisRefs = refsIn(parsed.rest);
          currentField = "basis";
          break;
        case "trap":
          current.trap = args[0] ?? "";
          currentField = "trap";
          break;
        case "variant":
          current.variant = args[0] ?? "";
          currentField = "variant";
          break;
        case "cause":
          current.cause = (args[0] ?? "").trim();
          currentField = "cause";
          break;
        case "card":
          current.cards.push({ front: args[0] ?? "", back: args[1] ?? "" });
          currentField = null;
          break;
        default:
          throw new ValidationError(`未知命令 \\${cmd}`);
      }
    }
  }
  pushQuestion();
  return questions;
}

// ---------- 解析来源台账 sources.md ----------

export function parseSources(text) {
  const rows = [];
  let headerSeen = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // 分隔行
    if (!headerSeen) {
      if (cells[0] === "id") {
        headerSeen = true;
        continue;
      }
      continue;
    }
    if (cells.length < 10) continue;
    rows.push({
      id: cells[0],
      kind: cells[1],
      title: cells[2],
      creator: cells[3],
      date: cells[4],
      container: cells[5],
      locator: cells[6],
      url: cells[7],
      status: cells[8],
      note: cells[9],
    });
  }
  return rows;
}

// ---------- 校验 ----------

function normalizeLetters(answer) {
  return [...answer.replace(/[^A-Za-z]/g, "").toUpperCase()].sort().join("");
}

function validateQuestion(q, index, sources) {
  const where = `第 ${index + 1} 题（${q.id || "无编号"}）`;
  if (!q.id) throw new ValidationError(`${where}：缺少题目编号`);
  if (!QUESTION_TYPES.includes(q.type)) {
    throw new ValidationError(`${where}：题型非法（${q.type}），应为 ${QUESTION_TYPES.join("/")}`);
  }
  if (!q.subject.trim()) throw new ValidationError(`${where}：缺少科目`);
  if (!q.stem.trim()) throw new ValidationError(`${where}：缺少题干`);
  if (!q.ans) throw new ValidationError(`${where}：缺少参考答案 \\ans`);
  if (!q.mine) q.mine = "未作答";
  if (!q.explain.trim()) throw new ValidationError(`${where}：缺少解析 \\explain`);
  if (!q.basis.trim()) throw new ValidationError(`${where}：缺少依据 \\basis（无原文时写「待核验：…」）`);

  const ansLetters = normalizeLetters(q.ans);
  if (q.type === "single") {
    if (!/^[A-Z]$/.test(ansLetters)) throw new ValidationError(`${where}：单选答案应为 1 个字母，实为「${q.ans}」`);
    if (Object.keys(q.options).length < 2) throw new ValidationError(`${where}：单选题至少给出 2 个选项`);
  } else if (q.type === "multi") {
    const raw = q.ans.replace(/[^A-Za-z]/g, "").toUpperCase().split("");
    if (raw.length < 2) throw new ValidationError(`${where}：多选答案至少 2 个字母，实为「${q.ans}」`);
    if (new Set(raw).size !== raw.length) throw new ValidationError(`${where}：多选答案字母重复，实为「${q.ans}」`);
    const sorted = [...raw].sort().join("");
    if (sorted !== raw.join("")) throw new ValidationError(`${where}：多选答案字母应升序排列，实为「${q.ans}」`);
    if (Object.keys(q.options).length < 2) throw new ValidationError(`${where}：多选题至少给出 2 个选项`);
  } else if (q.type === "tf") {
    if (!["T", "F"].includes(q.ans)) throw new ValidationError(`${where}：判断题答案应为 T/F，实为「${q.ans}」`);
  }

  // 依据标记悬空校验。
  const sourceMap = new Map(sources.map((s) => [s.id, s]));
  for (const ref of q.basisRefs) {
    const source = sourceMap.get(ref.id);
    if (!source) throw new ValidationError(`${where}：依据 [${ref.id}@${ref.locator}] 在 sources.md 台账中不存在`);
    if (source.status === "not_found") throw new ValidationError(`${where}：依据 ${ref.id} 状态为 not_found，不得作为依据使用`);
  }

  // 判错与错因校验。
  let status;
  if (q.type === "essay") {
    status = q.mine === "未作答" ? "首次练习" : "待自评";
  } else if (q.mine === "未作答") {
    status = "首次练习";
  } else {
    const mineLetters = normalizeLetters(q.mine);
    const correct = q.type === "tf" ? q.mine === q.ans : mineLetters === ansLetters;
    status = correct ? "答对" : "答错";
  }
  q.status = status;

  if (status === "答错") {
    if (!q.cause) throw new ValidationError(`${where}：答错必须填写错因 \\cause`);
    if (!CAUSES.includes(q.cause)) throw new ValidationError(`${where}：错因非法（${q.cause}），应为 ${CAUSES.join("/")}`);
  } else if (q.cause) {
    if (!CAUSES.includes(q.cause)) throw new ValidationError(`${where}：错因非法（${q.cause}），应为 ${CAUSES.join("/")}`);
  }

  // 卡片校验：两参数、无原始 Tab/换行。
  for (const card of q.cards) {
    if (!card.front.trim() || !card.back.trim()) throw new ValidationError(`${where}：卡片正面/背面不能为空`);
    if (/[\t\n]/.test(card.front) || /[\t\n]/.test(card.back)) {
      throw new ValidationError(`${where}：卡片内容不得包含原始 Tab 或换行`);
    }
  }
  return status;
}

export function validateSources(sources) {
  const ids = new Set();
  for (const s of sources) {
    if (!/^S\d+$/.test(s.id)) throw new ValidationError(`台账来源编号非法：${s.id}`);
    if (ids.has(s.id)) throw new ValidationError(`台账来源编号重复：${s.id}`);
    ids.add(s.id);
    if (!KIND_VALUES.includes(s.kind)) throw new ValidationError(`${s.id}：kind 非法（${s.kind}）`);
    if (!STATUS_VALUES.includes(s.status)) throw new ValidationError(`${s.id}：status 非法（${s.status}）`);
  }
}

// ---------- 任务装配 ----------

export function loadTask(taskDir) {
  const questionsPath = join(taskDir, "questions.md");
  const sourcesPath = join(taskDir, "sources.md");
  if (!existsSync(questionsPath)) throw new UsageError(`任务目录缺少 questions.md：${taskDir}`);

  const questionsText = readFileSync(questionsPath, "utf8");
  const sourcesText = existsSync(sourcesPath) ? readFileSync(sourcesPath, "utf8") : "";
  const sources = parseSources(sourcesText);
  validateSources(sources);

  const questions = parseQuestions(questionsText);
  if (questions.length === 0) throw new ValidationError("questions.md 中没有题目");

  const seenIds = new Set();
  questions.forEach((q, i) => {
    if (seenIds.has(q.id)) throw new ValidationError(`题目编号重复：${q.id}`);
    seenIds.add(q.id);
    validateQuestion(q, i, sources);
  });

  const warnings = [];
  const unverified = sources.filter((s) => s.status === "unverified").map((s) => s.id);
  if (unverified.length > 0) warnings.push(`以下来源标为 unverified，使用前请回到原文核验：${unverified.join("、")}`);
  for (const q of questions) {
    if (q.basis.startsWith("待核验")) warnings.push(`${q.id}：依据尚未核验（${q.basis}）`);
  }
  return { questions, sources, warnings };
}

// ---------- 间隔重复调度 ----------

function toISODate(dt) {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (![y, m, d].every(Number.isFinite)) throw new UsageError(`日期格式非法：${dateStr}（应为 YYYY-MM-DD）`);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return toISODate(dt);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// 调度规则（与 references/review-method.md 一致）：
// 首次复习（reviews=0）：again/hard/good → interval 1；easy → interval 2；ease 保持初始 2.5。
// 后续：again → ease-0.2（下限 1.3）、interval 1；
//       hard  → ease-0.15（下限 1.3）、interval=max(interval+1, ceil(interval*1.2))；
//       good  → ease 不变、interval=max(interval+1, round(interval*ease))；
//       easy  → ease+0.15（上限 3.0）、interval=max(interval+1, round(interval*ease*1.3))。
// due = today + interval；日期纯 UTC 计算，不受时区/DST 影响。
export function scheduleItem(state, qid, grade, today) {
  if (!GRADES.includes(grade)) throw new UsageError(`评级非法：${grade}（应为 ${GRADES.join("/")}）`);
  const item = state.items[qid] ?? { ease: EASE_INIT, interval: 0, reviews: 0, due: null, history: [] };
  const first = item.reviews === 0;
  let ease = item.ease;
  let interval;

  if (grade === "again") {
    ease = Math.max(EASE_MIN, ease - 0.2);
    interval = 1;
  } else if (grade === "hard") {
    ease = Math.max(EASE_MIN, ease - 0.15);
    interval = first ? 1 : Math.max(item.interval + 1, Math.ceil(item.interval * 1.2));
  } else if (grade === "good") {
    interval = first ? 1 : Math.max(item.interval + 1, Math.round(item.interval * ease));
  } else {
    ease = Math.min(EASE_MAX, ease + 0.15);
    interval = first ? 2 : Math.max(item.interval + 1, Math.round(item.interval * ease * 1.3));
  }

  const due = addDays(today, interval);
  item.ease = round2(ease);
  item.interval = interval;
  item.due = due;
  item.reviews += 1;
  item.lastGrade = grade;
  item.history.push({ date: today, grade, interval, due });
  state.items[qid] = item;
  return item;
}

// ---------- 卡片 TSV 构建（compile 与 export-cards 共用） ----------

function escapeTsvCell(text) {
  return String(text).replace(/[\t\n\r]/g, " ");
}

export function buildCards(questions, state) {
  const rows = [];
  for (const q of questions) {
    const review = state?.items?.[q.id];
    const due = review?.due ?? "";
    for (const card of q.cards) {
      rows.push({
        front: escapeTsvCell(card.front),
        back: escapeTsvCell(card.back),
        tags: `${SKILL_NAME} ${q.subject}`.trim(),
        due,
      });
    }
  }
  rows.sort((a, b) => {
    if (a.due === b.due) return a.front.localeCompare(b.front, "zh-CN");
    if (!a.due) return 1;
    if (!b.due) return -1;
    return a.due.localeCompare(b.due);
  });
  return rows;
}

export function cardsTsv(rows) {
  const lines = [
    "#separator:tab",
    "#html:false",
    "#columns:Front\tBack\tTags",
    "#order:due-asc（未排程卡片置于末尾）",
  ];
  for (const row of rows) lines.push([row.front, row.back, row.tags].join("\t"));
  return lines.join("\n") + "\n";
}

export function emptyState() {
  return { version: 1, items: {} };
}

export function loadState(statePath) {
  if (!existsSync(statePath)) return emptyState();
  const parsed = JSON.parse(readFileSync(statePath, "utf8"));
  if (!parsed || typeof parsed !== "object" || !parsed.items) return emptyState();
  return parsed;
}

// 确定性序列化：键排序，\n 换行。
export function serializeState(state) {
  const sortedItems = {};
  for (const id of Object.keys(state.items).sort()) sortedItems[id] = state.items[id];
  return JSON.stringify({ version: state.version ?? 1, items: sortedItems }, null, 2) + "\n";
}
