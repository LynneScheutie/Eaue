// eaue-exam 主观题训练：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

const CARD_MIN = 4;
const QUESTION_CARD_MIN = 1;

const TYPES = new Set(["案例分析", "论述", "法律文书"]);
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
const BLANK_ANSWER = "未作答";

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

// 判断考生作答是否为空：空白或字面「未作答」视为空作答。
export function isBlankAnswer(text) {
  const v = String(text ?? "").trim();
  return v === "" || v === BLANK_ANSWER;
}

function parsePositiveInt(value, label) {
  const v = String(value ?? "").trim();
  if (!/^\d+$/.test(v)) return { ok: false, reason: `${label}必须为正整数：${v || "（空）"}` };
  const n = Number(v);
  if (n <= 0) return { ok: false, reason: `${label}必须大于 0：${v}` };
  return { ok: true, value: n };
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

// ---------- exam.md 解析 ----------

function emptyQuestion(id) {
  return {
    id,
    type: "",
    score: null,
    stem: "",
    mine: "",
    got: null,
    points: [],
    gaps: [],
    model: "",
    structure: "",
    minutes: "",
    cards: [],
  };
}

export function parseExam(text) {
  const out = { title: "", questions: [] };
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
      case "title":
        out.title = args[0] ?? "";
        break;
      case "q": {
        current = emptyQuestion(args[0] ?? "");
        out.questions.push(current);
        const score = parsePositiveInt(args[2], "题目分值");
        current.type = args[1] ?? "";
        current.score = score.ok ? score.value : null;
        current.scoreError = score.ok ? "" : score.reason;
        break;
      }
      case "stem":
        if (current) current.stem = args[0] ?? "";
        break;
      case "mine":
        if (current) current.mine = args[0] ?? "";
        break;
      case "got":
        if (current) current.got = args[0] ?? "";
        break;
      case "point": {
        if (!current) break;
        const [id, pointText, scoreText, basis] = args;
        current.points.push({
          id: id ?? "",
          text: pointText ?? "",
          scoreText: scoreText ?? "",
          basis: basis ?? "",
          refs: refsOf(record.body),
        });
        break;
      }
      case "gap": {
        if (!current) break;
        const [id, point, reason, fix] = args;
        current.gaps.push({ id: id ?? "", point: point ?? "", reason: reason ?? "", fix: fix ?? "" });
        break;
      }
      case "model":
        if (current) current.model = args[0] ?? "";
        break;
      case "structure":
        if (current) current.structure = args[0] ?? "";
        break;
      case "minutes":
        if (current) current.minutes = args[0] ?? "";
        break;
      case "card": {
        if (!current) break;
        const [q, a] = args;
        current.cards.push({ q: q ?? "", a: a ?? "" });
        break;
      }
      default:
        out.unknown = (out.unknown ?? []).concat([`未识别命令 \\${cmd}`]);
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

  if (parsed.unknown) errors.push(...parsed.unknown);

  if (!parsed.title) errors.push("缺少 \\title{} 标题");
  if (parsed.questions.length === 0) errors.push("至少需要一道题目 \\q{}");

  const qCheck = continuousIds(parsed.questions.map((q) => q.id), "Q");
  if (!qCheck.ok) errors.push(`题号：${qCheck.reason}`);

  for (const q of parsed.questions) {
    if (q.scoreError) errors.push(`${q.id} ${q.scoreError}`);
    if (!TYPES.has(q.type)) {
      errors.push(`${q.id} 题型必须为 案例分析 / 论述 / 法律文书，当前为：${q.type || "（空）"}`);
    }
    if (!q.stem) errors.push(`${q.id} 题干 \\stem{} 不能为空`);
    if (!q.model) errors.push(`${q.id} 示范作答 \\model{} 不能为空`);
    if (!q.structure) errors.push(`${q.id} 答题结构建议 \\structure{} 不能为空`);

    const minutes = parsePositiveInt(q.minutes, "建议用时");
    if (!minutes.ok) errors.push(`${q.id} ${minutes.reason}`);

    // 自评得分：非负整数，且不超过题目分值
    if (q.got !== null && q.got !== "") {
      if (!/^\d+$/.test(String(q.got).trim())) {
        errors.push(`${q.id} 自评得分必须为非负整数：${q.got || "（空）"}`);
      } else {
        const gotValue = Number(q.got);
        if (q.score !== null && gotValue > q.score) {
          errors.push(`${q.id} 自评得分 ${gotValue} 不能超过题目分值 ${q.score}`);
        }
      }
    }

    // 采分点
    if (q.points.length === 0) errors.push(`${q.id} 至少需要一个 \\point{} 采分点`);
    const pCheck = continuousIds(q.points.map((p) => p.id), "P");
    if (!pCheck.ok) errors.push(`${q.id} 采分点编号：${pCheck.reason}`);

    let pointSum = 0;
    for (const p of q.points) {
      if (!p.text) errors.push(`${q.id} 采分点 ${p.id} 表述为空`);
      const ps = parsePositiveInt(p.scoreText, `采分点 ${p.id} 分值`);
      if (!ps.ok) errors.push(`${q.id} ${ps.reason}`);
      else pointSum += ps.value;
      const hasRef = p.refs.length > 0;
      const isPending = p.basis.trim() === "待核验";
      if (!hasRef && !isPending) {
        errors.push(`${q.id} 采分点 ${p.id} 必须有依据标记 [S#@…] 或写「待核验」`);
      }
    }
    if (q.score !== null && q.points.length > 0 && pointSum !== q.score) {
      errors.push(`${q.id} 采分点分值之和（${pointSum}）不等于题目分值（${q.score}）`);
    }

    // 失分诊断：非空作答至少 1 条；空作答允许 0 条
    const answered = !isBlankAnswer(q.mine);
    if (answered) {
      if (q.gaps.length === 0) errors.push(`${q.id} 已有作答，至少需要一条 \\gap{} 失分诊断`);
      const dCheck = continuousIds(q.gaps.map((g) => g.id), "D");
      if (!dCheck.ok) errors.push(`${q.id} 失分诊断编号：${dCheck.reason}`);
      for (const g of q.gaps) {
        if (!g.point || !g.reason || !g.fix) {
          errors.push(`${q.id} 失分诊断 ${g.id} 的失分点、原因、改进均不能为空`);
        }
      }
    } else if (q.gaps.length > 0) {
      errors.push(`${q.id} 为空作答，不允许填写 \\gap{} 失分诊断`);
    }

    // 卡片：每题至少 1 张
    if (q.cards.length < QUESTION_CARD_MIN) errors.push(`${q.id} 至少需要一张 \\card{} 考点卡`);
    for (const card of q.cards) {
      if (!card.q || !card.a) errors.push(`${q.id} 卡片的问题或答案为空`);
    }
  }

  const totalCards = parsed.questions.reduce((n, q) => n + q.cards.length, 0);
  if (totalCards < CARD_MIN) errors.push(`卡片至少 ${CARD_MIN} 张，当前 ${totalCards} 张`);

  // 来源引用校验
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  for (const q of parsed.questions) {
    collectRefs(q.stem);
    collectRefs(q.mine);
    collectRefs(q.model);
    collectRefs(q.structure);
    for (const p of q.points) for (const ref of p.refs) referenced.add(ref.id);
    for (const g of q.gaps) collectRefs(g.reason);
  }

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

function basisText(point) {
  const cleaned = point.basis.replace(REF_RE, "").trim();
  const parts = cleaned ? [cleaned] : [];
  for (const ref of point.refs) parts.push(`[${ref.id}@${ref.locator || "…"}]`);
  return parts.join(" ");
}

export function render(parsed, ledger) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];

  // 汇总提示只针对正文实际引用的来源；台账留痕但未引用的来源在表格中显示状态即可。
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  for (const q of parsed.questions) {
    collectRefs(q.stem);
    collectRefs(q.mine);
    collectRefs(q.model);
    collectRefs(q.structure);
    for (const p of q.points) for (const ref of p.refs) referenced.add(ref.id);
    for (const g of q.gaps) collectRefs(g.reason);
  }
  const unverified = sourceList.filter((s) => s.status === "unverified" && referenced.has(s.id));
  const notFound = sourceList.filter((s) => s.status === "not_found" && referenced.has(s.id));
  const totalCards = parsed.questions.reduce((n, q) => n + q.cards.length, 0);

  const md = [];
  md.push(`# ${parsed.title}`);
  md.push("");
  md.push(`> 共 ${parsed.questions.length} 题｜考点卡片 ${totalCards} 张`);
  md.push("");

  parsed.questions.forEach((q, idx) => {
    md.push(`## 第 ${idx + 1} 题（${q.type}，${q.score} 分）`);
    md.push("");
    md.push("### 题目");
    md.push("");
    md.push(q.stem);
    md.push("");

    md.push("### 采分点表");
    md.push("");
    md.push("| 编号 | 采分点 | 分值 | 依据 |");
    md.push("|---|---|---|---|");
    for (const p of q.points) {
      md.push(`| ${p.id} | ${escapeCell(p.text)} | ${p.scoreText} | ${escapeCell(basisText(p))} |`);
    }
    md.push("");

    md.push("### 我的作答 / 自评");
    md.push("");
    if (isBlankAnswer(q.mine)) {
      md.push("（本题为空作答，进入示范作答与模板训练）");
    } else {
      md.push(q.mine);
      md.push("");
      if (q.got !== null && q.got !== "") md.push(`自评得分：${q.got} / ${q.score}`);
    }
    md.push("");

    if (q.gaps.length > 0) {
      md.push("### 失分诊断");
      md.push("");
      md.push("| 编号 | 失分点 | 失分原因 | 改进 |");
      md.push("|---|---|---|---|");
      for (const g of q.gaps) {
        md.push(`| ${g.id} | ${escapeCell(g.point)} | ${escapeCell(g.reason)} | ${escapeCell(g.fix)} |`);
      }
      md.push("");
    }

    md.push("### 示范作答");
    md.push("");
    md.push(q.model);
    md.push("");

    md.push("### 答题结构模板");
    md.push("");
    md.push(q.structure);
    md.push("");

    md.push(`### 限时建议`);
    md.push("");
    md.push(`建议用时：${q.minutes} 分钟`);
    md.push("");
  });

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
  for (const q of parsed.questions) {
    for (const card of q.cards) {
      tsvRows.push([escapeCell(card.q), escapeCell(card.a), `eaue-exam ${q.type}`].join("\t"));
    }
  }

  const json = {
    title: parsed.title,
    questions: parsed.questions.map((q) => ({
      id: q.id,
      type: q.type,
      score: q.score,
      stem: q.stem,
      mine: q.mine,
      answered: !isBlankAnswer(q.mine),
      got: q.got === null || q.got === "" ? null : Number(q.got),
      points: q.points,
      gaps: q.gaps,
      model: q.model,
      structure: q.structure,
      minutes: q.minutes,
      cards: q.cards,
    })),
    cards: totalCards,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), tsv: tsvRows.join("\n") + "\n", json };
}
