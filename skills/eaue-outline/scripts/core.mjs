// eaue-outline 法学知识体系与复习提纲：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

const PURPOSES = new Set(["期末", "法考", "考研", "竞赛"]);
const KINDS = new Set([
  "statute",
  "judicial_interpretation",
  "case",
  "book",
  "journal",
  "web",
  "report",
  "other",
]);
const STATUSES = new Set(["verified", "unverified", "not_found"]);
const LEDGER_COLUMNS = [
  "id",
  "kind",
  "title",
  "creator",
  "date",
  "container",
  "locator",
  "url",
  "status",
  "note",
];

const ARG_RE = /\{([^{}]*)\}/g;
const REF_RE = /\[S(\d+)(?:@([^\]]*))?\]/g;

const CARD_MIN = 4;
const STATUTE_MIN = 2;
const COMPARE_MIN = 3;
const PITFALL_MIN = 2;
const QUIZ_MIN = 5;

function argsOf(line) {
  const out = [];
  let m;
  ARG_RE.lastIndex = 0;
  while ((m = ARG_RE.exec(line)) !== null) out.push(m[1].trim());
  return out;
}

function refsOf(text) {
  const refs = [];
  let m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text)) !== null) {
    refs.push({ id: `S${m[1]}`, locator: (m[2] ?? "").trim() });
  }
  return refs;
}

export function escapeCell(text) {
  return String(text ?? "").replace(/[\t\r\n]+/g, " ").trim();
}

function hasBasis(basis) {
  const v = String(basis ?? "").trim();
  return refsOf(v).length > 0 || v.includes("待核验");
}

// ---------- 台账解析 ----------

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((s) => s.trim());
}

export function parseLedger(text) {
  const rows = [];
  const errors = [];
  const lines = (text ?? "").split(/\r?\n/);
  const tableLines = lines.filter((l) => l.trim().startsWith("|"));

  if (tableLines.length === 0) {
    errors.push("sources.md 缺少台账表格");
    return { sources: new Map(), errors };
  }

  const header = splitRow(tableLines[0]);
  if (header.length !== LEDGER_COLUMNS.length || header.some((h, i) => h !== LEDGER_COLUMNS[i])) {
    errors.push(`台账表头必须为：${LEDGER_COLUMNS.join(" | ")}`);
  }

  for (const line of tableLines.slice(2)) {
    const cells = splitRow(line);
    if (cells.length !== LEDGER_COLUMNS.length) {
      errors.push(`台账行列数不为 ${LEDGER_COLUMNS.length}：${line.trim()}`);
      continue;
    }
    const [id, kind, title, creator, date, container, locator, url, status, note] = cells;
    if (!/^S\d+$/.test(id)) errors.push(`台账编号非法：${id || "（空）"}`);
    if (!KINDS.has(kind)) errors.push(`来源类型非法：${id} ${kind}`);
    if (!STATUSES.has(status)) errors.push(`核验状态非法：${id} ${status}`);
    if (!title) errors.push(`来源标题为空：${id}`);
    rows.push({ id, kind, title, creator, date, container, locator, url, status, note });
  }

  const sources = new Map(rows.map((r) => [r.id, r]));
  return { sources, errors };
}

// ---------- outline.md 解析 ----------

export function parseOutline(text) {
  const out = {
    subject: "",
    purpose: "",
    text: "",
    chapters: [],
    statutes: [],
    compares: [],
    pitfalls: [],
    quizzes: [],
    cards: [],
    unknown: [],
  };
  let current = null;

  const records = [];
  let pending = null;
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\\[a-z]+/.test(line)) {
      pending = { cmd: /^\\([a-z]+)/.exec(line)[1], body: line };
      records.push(pending);
    } else if (pending) {
      pending.body += `\n${line}`;
    }
  }

  for (const record of records) {
    const cmd = record.cmd;
    const args = argsOf(record.body);

    switch (cmd) {
      case "subject":
        out.subject = args[0] ?? "";
        break;
      case "purpose":
        out.purpose = args[0] ?? "";
        break;
      case "text":
        out.text = args[0] ?? "";
        break;
      case "chapter": {
        current = { id: args[0] ?? "", name: args[1] ?? "", points: [] };
        out.chapters.push(current);
        break;
      }
      case "point": {
        const [cid, pid, name, point, basis] = args;
        const entry = {
          chapter: cid ?? "",
          id: pid ?? "",
          name: name ?? "",
          point: point ?? "",
          basis: basis ?? "",
          refs: refsOf(record.body),
        };
        if (current) current.points.push(entry);
        out._points = (out._points ?? []).concat([entry]);
        break;
      }
      case "statute": {
        const [id, name, gist, basis] = args;
        out.statutes.push({
          id: id ?? "",
          name: name ?? "",
          gist: gist ?? "",
          basis: basis ?? "",
          refs: refsOf(record.body),
        });
        break;
      }
      case "compare": {
        const [id, a, b, diff] = args;
        out.compares.push({ id: id ?? "", a: a ?? "", b: b ?? "", diff: diff ?? "" });
        break;
      }
      case "pitfall": {
        const [id, trap, fix] = args;
        out.pitfalls.push({ id: id ?? "", trap: trap ?? "", fix: fix ?? "" });
        break;
      }
      case "quiz": {
        const [id, question, answer, refP] = args;
        out.quizzes.push({
          id: id ?? "",
          question: question ?? "",
          answer: answer ?? "",
          refP: refP ?? "",
        });
        break;
      }
      case "card": {
        const [q, a] = args;
        out.cards.push({ q: q ?? "", a: a ?? "" });
        break;
      }
      default:
        out.unknown.push(`未识别命令 \\${cmd}`);
    }
  }
  return out;
}

// ---------- 编号连续性 ----------

function continuousIds(ids, prefix) {
  const nums = ids.map((id) => {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    return m ? Number(m[1]) : NaN;
  });
  if (nums.some(Number.isNaN)) return { ok: false, reason: "编号格式非法" };
  for (let i = 0; i < nums.length; i += 1) {
    if (nums[i] !== i + 1) return { ok: false, reason: `${prefix} 编号未从 1 连续排列` };
  }
  return { ok: true };
}

// ---------- 校验 ----------

export function validate(parsed, ledger) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;

  if (parsed.unknown.length) errors.push(...parsed.unknown);

  if (!parsed.subject) errors.push("缺少 \\subject{} 科目，且科目不能为空");
  if (!parsed.text) errors.push("缺少 \\text{} 教材或来源说明，且不能为空");
  if (!PURPOSES.has(parsed.purpose)) {
    errors.push(`用途 \\purpose{} 必须为 期末 / 法考 / 考研 / 竞赛，当前为：${parsed.purpose || "（空）"}`);
  }

  // 章节连续性与数量
  if (parsed.chapters.length < 2) errors.push(`章节至少 2 章，当前 ${parsed.chapters.length} 章`);
  const cCheck = continuousIds(parsed.chapters.map((c) => c.id), "C");
  if (!cCheck.ok) errors.push(`章节编号：${cCheck.reason}`);

  const chapterIds = new Set(parsed.chapters.map((c) => c.id));
  const globalP = new Map();
  const allPoints = parsed._points ?? [];

  for (const chapter of parsed.chapters) {
    if (!chapter.name) errors.push(`${chapter.id} 章名 \\chapter{} 不能为空`);
    if (chapter.points.length < 2) errors.push(`${chapter.id} 章节至少需要 2 个知识点 \\point{}，当前 ${chapter.points.length} 个`);
  }

  for (const p of allPoints) {
    if (!chapterIds.has(p.chapter)) {
      errors.push(`知识点 ${p.id || "（空）"} 所属章节 ${p.chapter || "（空）"} 不存在`);
    }
    if (!/^P\d+$/.test(p.id)) {
      errors.push(`知识点编号格式非法：${p.id || "（空）"}（应为 P1、P2…）`);
    } else if (globalP.has(p.id)) {
      errors.push(`知识点编号全篇重复：${p.id}`);
    } else {
      globalP.set(p.id, p);
    }
    if (!p.name) errors.push(`知识点 ${p.id} 名称为空`);
    if (!p.point) errors.push(`知识点 ${p.id} 一句话要点为空`);
    if (!hasBasis(p.basis)) {
      errors.push(`知识点 ${p.id} 必须有依据标记 [S#@…] 或写「待核验」`);
    }
  }

  // 重点法条
  if (parsed.statutes.length < STATUTE_MIN) {
    errors.push(`重点法条至少 ${STATUTE_MIN} 条，当前 ${parsed.statutes.length} 条`);
  }
  const lCheck = continuousIds(parsed.statutes.map((s) => s.id), "L");
  if (!lCheck.ok) errors.push(`法条编号：${lCheck.reason}`);
  for (const s of parsed.statutes) {
    if (!s.name) errors.push(`法条 ${s.id} 名称为空`);
    if (!s.gist) errors.push(`法条 ${s.id} 条文要旨为空`);
    if (!hasBasis(s.basis)) errors.push(`法条 ${s.id} 必须有依据标记 [S#@…] 或写「待核验」`);
  }

  // 易混对比
  if (parsed.compares.length < COMPARE_MIN) {
    errors.push(`易混对比至少 ${COMPARE_MIN} 组，当前 ${parsed.compares.length} 组`);
  }
  const bCheck = continuousIds(parsed.compares.map((c) => c.id), "B");
  if (!bCheck.ok) errors.push(`对比编号：${bCheck.reason}`);
  for (const c of parsed.compares) {
    if (!c.a || !c.b) errors.push(`对比 ${c.id} 的两个概念不能为空`);
    if (c.a && c.b && c.a === c.b) errors.push(`对比 ${c.id} 的两个概念相同：${c.a}`);
    if (!c.diff) errors.push(`对比 ${c.id} 区别要点为空`);
  }

  // 易错点
  if (parsed.pitfalls.length < PITFALL_MIN) {
    errors.push(`易错点至少 ${PITFALL_MIN} 条，当前 ${parsed.pitfalls.length} 条`);
  }
  const wCheck = continuousIds(parsed.pitfalls.map((w) => w.id), "W");
  if (!wCheck.ok) errors.push(`易错点编号：${wCheck.reason}`);
  for (const w of parsed.pitfalls) {
    if (!w.trap) errors.push(`易错点 ${w.id} 易错点表述为空`);
    if (!w.fix) errors.push(`易错点 ${w.id} 纠正建议为空`);
  }

  // 自测题
  if (parsed.quizzes.length < QUIZ_MIN) {
    errors.push(`自测题至少 ${QUIZ_MIN} 道，当前 ${parsed.quizzes.length} 道`);
  }
  const qCheck = continuousIds(parsed.quizzes.map((q) => q.id), "Q");
  if (!qCheck.ok) errors.push(`自测题编号：${qCheck.reason}`);
  for (const q of parsed.quizzes) {
    if (!q.question) errors.push(`自测题 ${q.id} 题干为空`);
    if (!q.answer) errors.push(`自测题 ${q.id} 参考答案为空`);
    if (!/^P\d+$/.test(q.refP)) {
      errors.push(`自测题 ${q.id} 关联知识点编号格式非法：${q.refP || "（空）"}（应为 P1、P2…）`);
    } else if (!globalP.has(q.refP)) {
      errors.push(`自测题 ${q.id} 关联的知识点 ${q.refP} 不存在`);
    }
  }

  // 卡片
  if (parsed.cards.length < CARD_MIN) errors.push(`卡片至少 ${CARD_MIN} 张，当前 ${parsed.cards.length} 张`);
  for (const card of parsed.cards) {
    if (!card.q || !card.a) errors.push("卡片的问题或答案为空");
  }

  // 来源引用校验
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  collectRefs(parsed.text);
  for (const p of allPoints) for (const ref of p.refs) referenced.add(ref.id);
  for (const s of parsed.statutes) for (const ref of s.refs) referenced.add(ref.id);

  for (const id of referenced) {
    const source = sources.get(id);
    if (!source) {
      errors.push(`正文引用的来源 ${id} 不在 sources.md 台账中`);
    } else if (source.status === "not_found") {
      errors.push(`来源 ${id} 状态为 not_found，不得在正文中作为依据使用`);
    } else if (source.status === "unverified") {
      warnings.push(`来源 ${id}（${source.title}）尚未核验，引用内容待查原文`);
    }
  }

  return { errors, warnings };
}

// ---------- 交付物渲染 ----------

function sourceLine(source) {
  const loc = source.locator ? `｜定位：${source.locator}` : "";
  return `- ${source.id}｜${source.kind}｜${source.title}${loc}｜核验状态：${source.status}`;
}

function basisText(basis, refs) {
  const cleaned = basis.replace(REF_RE, "").trim();
  const parts = cleaned ? [cleaned] : [];
  for (const ref of refs) parts.push(`[${ref.id}@${ref.locator || "…"}]`);
  return parts.join(" ");
}

export function render(parsed, ledger) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];

  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  collectRefs(parsed.text);
  for (const p of (parsed._points ?? [])) for (const ref of p.refs) referenced.add(ref.id);
  for (const s of parsed.statutes) for (const ref of s.refs) referenced.add(ref.id);

  const unverified = sourceList.filter((s) => s.status === "unverified" && referenced.has(s.id));
  const notFound = sourceList.filter((s) => s.status === "not_found" && referenced.has(s.id));
  const totalCards = parsed.cards.length;

  const md = [];
  md.push(`# 复习提纲：${parsed.subject}（${parsed.purpose}）`);
  md.push("");
  md.push("## 科目与范围");
  md.push("");
  md.push(parsed.text);
  md.push("");

  md.push("## 树状知识大纲");
  md.push("");
  for (const chapter of parsed.chapters) {
    md.push(`- ${chapter.id} ${chapter.name}`);
    for (const p of chapter.points) {
      md.push(`  - ${p.id} ${p.name}：${p.point}`);
    }
  }
  md.push("");

  md.push("## 重点法条表");
  md.push("");
  md.push("| 编号 | 重点法条 | 条文要旨 | 依据 |");
  md.push("|---|---|---|---|");
  for (const s of parsed.statutes) {
    md.push(`| ${s.id} | ${escapeCell(s.name)} | ${escapeCell(s.gist)} | ${escapeCell(basisText(s.basis, s.refs))} |`);
  }
  md.push("");

  md.push("## 易混对比表");
  md.push("");
  md.push("| 编号 | 概念甲 | 概念乙 | 区别要点 |");
  md.push("|---|---|---|---|");
  for (const c of parsed.compares) {
    md.push(`| ${c.id} | ${escapeCell(c.a)} | ${escapeCell(c.b)} | ${escapeCell(c.diff)} |`);
  }
  md.push("");

  md.push("## 易错点");
  md.push("");
  md.push("| 编号 | 易错点 | 纠正 |");
  md.push("|---|---|---|");
  for (const w of parsed.pitfalls) {
    md.push(`| ${w.id} | ${escapeCell(w.trap)} | ${escapeCell(w.fix)} |`);
  }
  md.push("");

  md.push("## 自测题");
  md.push("");
  for (const q of parsed.quizzes) {
    md.push(`### ${q.id} ${q.question}`);
    md.push("");
    md.push(`- 参考答案：${q.answer}`);
    md.push(`- 对应知识点：${q.refP}`);
    md.push("");
  }

  md.push("## 卡片清单");
  md.push("");
  md.push("| 编号 | 问题 | 答案 |");
  md.push("|---|---|---|");
  parsed.cards.forEach((card, idx) => {
    md.push(`| K${idx + 1} | ${escapeCell(card.q)} | ${escapeCell(card.a)} |`);
  });
  md.push("");

  md.push("## 来源与核验状态");
  md.push("");
  for (const source of sourceList) md.push(sourceLine(source));
  if (unverified.length) {
    md.push("");
    md.push(`未核验来源 ${unverified.length} 条：${unverified.map((s) => s.id).join("、")}；引用内容须回到官方原文复核后再使用。`);
  }
  if (notFound.length) {
    md.push("");
    md.push(`未找到原文的来源 ${notFound.length} 条：${notFound.map((s) => s.id).join("、")}；未作为依据引用。`);
  }
  md.push("");

  // TSV（Anki 兼容）
  const tsvRows = [
    "#separator:tab",
    "#html:false",
    "#columns:Front\tBack\tTags",
  ];
  for (const card of parsed.cards) {
    tsvRows.push([escapeCell(card.q), escapeCell(card.a), `eaue-outline ${parsed.subject}`].join("\t"));
  }

  const json = {
    subject: parsed.subject,
    purpose: parsed.purpose,
    scope: parsed.text,
    chapters: parsed.chapters.map((c) => ({
      id: c.id,
      name: c.name,
      points: c.points.map((p) => ({
        id: p.id,
        name: p.name,
        point: p.point,
        basis: p.basis,
      })),
    })),
    statutes: parsed.statutes,
    compares: parsed.compares,
    pitfalls: parsed.pitfalls,
    quizzes: parsed.quizzes,
    cards: parsed.cards,
    cardsCount: totalCards,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), tsv: tsvRows.join("\n") + "\n", json };
}
