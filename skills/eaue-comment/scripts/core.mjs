// eaue-comment 判例评释：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
const AUDIT_ROUNDS = new Set(["pass", "fail", "unverified"]);
const QUOTE_KINDS = new Set(["case", "statute", "book", "journal"]);

const SECTIONS = [
  "案件事实与程序",
  "裁判要旨与争点",
  "裁判逻辑评析",
  "学理争议",
  "比较法与类案",
  "结论与启示",
];

const ARG_RE = /\{([^{}]*)\}/g;
const REF_RE = /\[S(\d+)(?:@([^\]]*))?\]/g;

export const DEFAULT_TARGET = 2500;

export function argsOf(line) {
  const out = [];
  let m;
  ARG_RE.lastIndex = 0;
  while ((m = ARG_RE.exec(line)) !== null) out.push(m[1].trim());
  return out;
}

export function refsOf(text) {
  const refs = [];
  let m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text)) !== null) {
    refs.push({ id: `S${m[1]}`, locator: (m[2] ?? "").trim() });
  }
  return refs;
}

export function countChinese(text) {
  return (String(text ?? "").match(/[\u4e00-\u9fff]/g) ?? []).length;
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

// ---------- audit.md 解析 ----------

export function parseAudit(text) {
  const records = new Map();
  const errors = [];
  const lines = (text ?? "").split(/\r?\n/);
  const tableLines = lines.filter((l) => l.trim().startsWith("|"));

  if (tableLines.length === 0) {
    errors.push("audit.md 缺少核验记录表格");
    return { records, errors };
  }

  const header = splitRow(tableLines[0]);
  const expectedHeader = ["id", "identity", "locator", "note"];
  if (header.length !== expectedHeader.length || header.some((h, i) => h !== expectedHeader[i])) {
    errors.push(`audit.md 表头必须为：${expectedHeader.join(" | ")}`);
  }

  for (const line of tableLines.slice(2)) {
    const cells = splitRow(line);
    if (cells.length !== expectedHeader.length) {
      errors.push(`audit.md 行列数不为 ${expectedHeader.length}：${line.trim()}`);
      continue;
    }
    const [id, identity, locator, note] = cells;
    if (!/^S\d+$/.test(id)) errors.push(`核验记录编号非法：${id || "（空）"}`);
    if (!AUDIT_ROUNDS.has(identity)) errors.push(`${id} identity 轮取值非法：${identity}`);
    if (!AUDIT_ROUNDS.has(locator)) errors.push(`${id} locator 轮取值非法：${locator}`);
    if (records.has(id)) errors.push(`audit.md 中 ${id} 重复记录`);
    records.set(id, { id, identity, locator, note });
  }

  return { records, errors };
}

// ---------- comment.tex 解析 ----------

function normalizeSection(name) {
  return String(name ?? "").replace(/^[（(]?[一二三四五六七八九十0-9]+[、.．)]?\s*/, "").trim();
}

export function parseComment(text) {
  const out = {
    title: "",
    subtitle: "",
    author: "",
    caseinfo: { caseNo: "", court: "", date: "", refs: [] },
    summary: "",
    summaryRefs: [],
    target: null,
    sections: [],
    claims: [],
    quotes: [],
    unknown: [],
  };
  let section = null;
  let pendingPre = [];

  const pushBlock = (block) => {
    if (section) section.blocks.push(block);
  };

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) {
      pushBlock({ kind: "para", text: line, refs: refsOf(line) });
      continue;
    }
    const cmd = cmdMatch[1];
    const args = argsOf(line);

    switch (cmd) {
      case "title":
        out.title = args[0] ?? "";
        break;
      case "subtitle":
        out.subtitle = args[0] ?? "";
        break;
      case "author":
        out.author = args[0] ?? "";
        break;
      case "caseinfo":
        out.caseinfo = { caseNo: args[0] ?? "", court: args[1] ?? "", date: args[2] ?? "", refs: refsOf(line) };
        break;
      case "summary":
        out.summary = args[0] ?? "";
        out.summaryRefs = refsOf(line);
        break;
      case "target": {
        const value = args[0] ?? "";
        if (!/^\d+$/.test(value)) out.unknown.push(`\\target{} 必须为正整数：${value || "（空）"}`);
        else out.target = Number(value);
        break;
      }
      case "section": {
        const name = args[0] ?? "";
        section = { name, blocks: [] };
        out.sections.push(section);
        break;
      }
      case "claim": {
        const claim = {
          id: `C${out.claims.length + 1}`,
          text: args[0] ?? "",
          refs: refsOf(line),
          pre: pendingPre,
        };
        pendingPre = [];
        out.claims.push(claim);
        pushBlock({ kind: "claim", id: claim.id, text: claim.text, refs: claim.refs, pre: claim.pre });
        break;
      }
      case "quote": {
        const quote = { text: args[0] ?? "", refs: refsOf(line) };
        out.quotes.push(quote);
        pushBlock({ kind: "quote", text: quote.text, refs: quote.refs, pre: [] });
        break;
      }
      case "pre": {
        const ids = (args[0] ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        pendingPre = ids;
        pushBlock({ kind: "pre", ids, refs: [] });
        break;
      }
      case "para":
        pushBlock({ kind: "para", text: args[0] ?? "", refs: refsOf(line) });
        break;
      default:
        out.unknown.push(`未识别命令 \\${cmd}`);
    }
  }
  if (pendingPre.length > 0) {
    out.unknown.push(`\\pre{${pendingPre.join(",")}} 后缺少对应的论点 \\claim{}`);
  }
  return out;
}

// ---------- 推论图：环检测 ----------

export function detectCycle(claims) {
  const adj = new Map(claims.map((c) => [c.id, c.pre]));
  const color = new Map(claims.map((c) => [c.id, 0])); // 0 未访问 1 访问中 2 完成
  const cycles = [];

  const dfs = (id) => {
    color.set(id, 1);
    for (const p of adj.get(id) ?? []) {
      if (!adj.has(p)) continue;
      if (color.get(p) === 1) {
        cycles.push([id, p]);
        return true;
      }
      if (color.get(p) !== 2 && dfs(p)) return true;
    }
    color.set(id, 2);
    return false;
  };

  for (const c of claims) {
    if (color.get(c.id) !== 2 && dfs(c.id)) break;
  }
  return cycles;
}

// ---------- 校验 ----------

export function validate(parsed, ledger, audit) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;
  const { records } = audit;

  if (parsed.unknown.length) errors.push(...parsed.unknown);

  if (!parsed.title) errors.push("缺少 \\title{} 标题");
  if (!parsed.summary) errors.push("缺少 \\summary{} 裁判要旨摘要");
  if (parsed.caseinfo.caseNo && !parsed.caseinfo.court) errors.push("\\caseinfo{} 法院不能为空");
  if (parsed.caseinfo.caseNo && !parsed.caseinfo.date) errors.push("\\caseinfo{} 裁判日期不能为空");
  if (!parsed.caseinfo.caseNo) errors.push("\\caseinfo{案号}{法院}{裁判日期} 不能为空");

  if (parsed.summaryRefs.length > 0) {
    errors.push("\\summary{} 为裁判要旨摘要，不得包含 [S#@] 引注标记");
  }

  // 章节齐全且顺序固定
  const sectionNames = parsed.sections.map((s) => normalizeSection(s.name));
  for (const expected of SECTIONS) {
    if (!sectionNames.includes(expected)) errors.push(`缺少章节：${expected}`);
  }
  let cursor = 0;
  for (const name of sectionNames) {
    const idx = SECTIONS.indexOf(name);
    if (idx === -1) {
      errors.push(`未识别章节：${name}`);
      continue;
    }
    if (idx < cursor) errors.push(`章节顺序错误：「${name}」应排在「${SECTIONS[cursor]}」之前`);
    cursor = idx;
  }
  if (parsed.sections.length > 0 && normalizeSection(parsed.sections.at(-1).name) !== "结论与启示") {
    errors.push("结论与启示必须是最后一章");
  }

  // C 编号连续（解析时已按顺序编号，校验非空与跳号）
  parsed.claims.forEach((claim, i) => {
    if (!claim.text) errors.push(`论点 ${claim.id} 句子为空`);
    if (claim.id !== `C${i + 1}`) errors.push(`论点编号未连续：${claim.id}（应为 C${i + 1}）`);
  });

  const claimIds = new Set(parsed.claims.map((c) => c.id));
  const claimIndex = new Map(parsed.claims.map((c, i) => [c.id, i]));

  for (const claim of parsed.claims) {
    for (const pid of claim.pre) {
      if (!claimIds.has(pid)) {
        errors.push(`\\pre 引用的论点 ${pid} 不存在（悬空引用）`);
      } else if (pid === claim.id) {
        errors.push(`\\pre 不可自引：${claim.id} 引用了自身`);
      } else if ((claimIndex.get(pid) ?? -1) >= claimIndex.get(claim.id)) {
        errors.push(`\\pre 引用的论点 ${pid} 尚未出现：推论必须由在先论点推出`);
      }
    }
  }
  const cycles = detectCycle(parsed.claims);
  for (const [a, b] of cycles) errors.push(`推论存在循环：${a} 与 ${b} 互为前提`);

  // 直引合规
  for (const quote of parsed.quotes) {
    if (!quote.text) errors.push("\\quote{} 直引原文为空");
    for (const ref of quote.refs) {
      const source = sources.get(ref.id);
      if (!source) {
        errors.push(`直引来源 ${ref.id} 不在 sources.md 台账中`);
      } else if (source.status !== "verified") {
        errors.push(`\\quote 直引 ${ref.id} 状态为 ${source.status}，直引仅限 verified 来源`);
      } else if (!QUOTE_KINDS.has(source.kind)) {
        errors.push(`\\quote 直引 ${ref.id} 类型为 ${source.kind}，仅限 case / statute / book / journal`);
      }
    }
    if (quote.refs.length === 0) errors.push("\\quote{} 必须标注来源 [S#@定位]");
  }

  // 台账引用校验
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  for (const ref of parsed.caseinfo.refs) referenced.add(ref.id);
  for (const claim of parsed.claims) for (const ref of claim.refs) referenced.add(ref.id);
  for (const block of parsed.sections.flatMap((s) => s.blocks)) {
    for (const ref of block.refs ?? []) referenced.add(ref.id);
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

  // audit 记录校验
  for (const source of sources.values()) {
    const record = records.get(source.id);
    if (!record) {
      errors.push(`audit.md 缺少来源 ${source.id} 的核验记录`);
      continue;
    }
    if (source.status === "verified" && record.locator !== "pass") {
      errors.push(`verified 来源 ${source.id} 的 locator 轮必须为 pass，当前为 ${record.locator}`);
    }
    if (record.identity === "fail" || record.locator === "fail") {
      if (source.status === "verified") errors.push(`${source.id} 核验存在 fail 轮，不得标为 verified`);
    }
  }
  for (const id of records.keys()) {
    if (!sources.has(id)) errors.push(`audit.md 记录的来源 ${id} 不在台账中`);
  }

  // 字数验收
  const bodyText = parsed.sections
    .flatMap((s) => s.blocks)
    .map((b) => b.text ?? "")
    .join("\n");
  const wordCount = countChinese(bodyText);
  const target = parsed.target ?? DEFAULT_TARGET;
  const lower = Math.floor(target * 0.9);
  const upper = Math.ceil(target * 1.1);
  if (wordCount < lower || wordCount > upper) {
    errors.push(`正文汉字 ${wordCount} 字，不在目标 ${target} 字 ±10% 区间（${lower}–${upper}）内`);
  }

  return { errors, warnings, wordCount, target };
}

// ---------- 引注展开 ----------

function citeEntry(source) {
  const loc = source.locator ? `定位：${source.locator}` : "";
  switch (source.kind) {
    case "statute": {
      const parts = [source.creator ? `${source.creator}：《${source.title}》` : `《${source.title}》`];
      if (loc) parts.push(loc);
      if (source.date) parts.push(source.date);
      if (source.container) parts.push(`载${source.container}`);
      return parts.join("，");
    }
    case "case": {
      const parts = [source.creator ? `${source.creator}（${source.title}）` : `（${source.title}）`];
      if (source.date) parts.push(source.date);
      if (loc) parts.push(loc);
      if (source.note) parts.push(source.note);
      return parts.join("，");
    }
    case "book": {
      const parts = [source.creator ? `${source.creator}：《${source.title}》` : `《${source.title}》`];
      if (source.container) parts.push(source.container);
      if (source.date) parts.push(`${source.date}版`);
      if (source.locator) parts.push(`第${source.locator}页`);
      return parts.join("，");
    }
    case "journal": {
      const parts = [source.creator ? `${source.creator}：《${source.title}》` : `《${source.title}》`];
      if (source.container) parts.push(`载《${source.container}》`);
      if (source.date) parts.push(source.date);
      if (source.locator) parts.push(`定位：${source.locator}`);
      return parts.join("，");
    }
    default: {
      const parts = [source.creator ? `${source.creator}：《${source.title}》` : `《${source.title}》`];
      if (source.container) parts.push(source.container);
      if (source.date) parts.push(source.date);
      if (loc) parts.push(loc);
      if (source.url) parts.push(source.url);
      return parts.join("，");
    }
  }
}

// 参考文献按首次引用编号；返回编号映射与条目列表。
export function buildCitations(ledger, refsInOrder) {
  const number = new Map();
  const order = [];
  for (const ref of refsInOrder) {
    if (!number.has(ref.id)) {
      number.set(ref.id, order.length + 1);
      order.push(ref.id);
    }
  }
  const entries = order.map((id) => {
    const source = ledger.sources.get(id);
    if (!source) {
      return { n: number.get(id), id, kind: "other", title: id, status: "not_found", line: id };
    }
    return { n: number.get(id), id, kind: source.kind, title: source.title, status: source.status, line: citeEntry(source) };
  });
  return { number, entries };
}

// ---------- 交付物渲染 ----------

export function render(parsed, ledger, audit, validation) {
  const { sources } = ledger;

  // 收集引用顺序：caseinfo → 各章块
  const refsInOrder = [];
  for (const ref of parsed.caseinfo.refs) refsInOrder.push(ref);
  for (const section of parsed.sections) {
    for (const block of section.blocks) {
      for (const ref of block.refs ?? []) refsInOrder.push(ref);
    }
  }
  const { number, entries } = buildCitations(ledger, refsInOrder);

  const suffix = (refs) =>
    refs.map((r) => `[${number.get(r.id) ?? r.id}]`).join("");

  const md = [];
  md.push(`# ${parsed.title}`);
  md.push("");
  const metaParts = [];
  if (parsed.subtitle) metaParts.push(`副标题：${parsed.subtitle}`);
  if (parsed.author) metaParts.push(`作者：${parsed.author}`);
  if (metaParts.length) md.push(`> ${metaParts.join("｜")}`);
  md.push(`> 案号：${parsed.caseinfo.caseNo}｜法院：${parsed.caseinfo.court}｜裁判日期：${parsed.caseinfo.date}${suffix(parsed.caseinfo.refs)}`);
  md.push("");

  md.push("## 裁判要旨");
  md.push("");
  md.push(parsed.summary);
  md.push("");

  for (const section of parsed.sections) {
    md.push(`## ${section.name}`);
    md.push("");
    for (const block of section.blocks) {
      if (block.kind === "claim") {
        const pre = block.pre.length ? `（依 ${block.pre.join("、")} 推论）` : "";
        md.push(`- **${block.id}**${pre}：${block.text}${suffix(block.refs)}`);
      } else if (block.kind === "quote") {
        md.push(`> ${block.text}${suffix(block.refs)}`);
      } else if (block.kind === "pre") {
        // 推论标记已并入对应论点，此处不重复输出。
      } else {
        md.push(`${block.text}${suffix(block.refs)}`);
      }
    }
    md.push("");
  }

  md.push("## 参考文献");
  md.push("");
  for (const entry of entries) {
    md.push(`[${entry.n}] ${entry.line}（类型：${entry.kind}｜核验：${entry.status}）`);
  }
  md.push("");

  const unverified = [...sources.values()].filter((s) => s.status === "unverified");
  const notFound = [...sources.values()].filter((s) => s.status === "not_found");
  if (unverified.length) {
    md.push(`> 未核验来源提示：${unverified.map((s) => `${s.id}（${s.title}）`).join("、")}；上述来源尚未核验，引用内容须回到官方原文复核后再使用。`);
    md.push("");
  }
  if (notFound.length) {
    md.push(`> 未找到原文的来源：${notFound.map((s) => s.id).join("、")}；未作为依据引用。`);
    md.push("");
  }

  const json = {
    title: parsed.title,
    subtitle: parsed.subtitle,
    author: parsed.author,
    caseinfo: parsed.caseinfo,
    target: validation.target,
    wordCount: validation.wordCount,
    sections: parsed.sections.map((s) => ({ name: s.name, blocks: s.blocks })),
    claims: parsed.claims.map((c) => ({ id: c.id, text: c.text, refs: c.refs, pre: c.pre })),
    quotes: parsed.quotes.map((q) => ({ text: q.text, refs: q.refs })),
    citations: entries,
    sources: [...sources.values()].map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
    audit: [...audit.records.values()],
  };

  return { md: md.join("\n"), json };
}

// 顶层编译：读取任务目录三件套，校验后返回交付物；失败抛错。
export function compileTask(taskDir) {
  const read = (name) => readFileSync(join(taskDir, name), "utf8");

  const missing = ["comment.tex", "sources.md", "audit.md"].filter((name) => !existsSync(join(taskDir, name)));
  if (missing.length) {
    throw new Error(`任务目录缺少文件：${missing.join("、")}`);
  }
  const tex = read("comment.tex");
  const ledgerText = read("sources.md");
  const auditText = read("audit.md");

  const ledger = parseLedger(ledgerText);
  const audit = parseAudit(auditText);
  const parsed = parseComment(tex);
  const validation = validate(parsed, ledger, audit);

  const errors = [...ledger.errors, ...audit.errors, ...validation.errors];
  if (errors.length) {
    const err = new Error(errors.join("\n"));
    err.validationErrors = errors;
    throw err;
  }

  const { md, json } = render(parsed, ledger, audit, validation);
  return { md, json, warnings: validation.warnings, wordCount: validation.wordCount, target: validation.target };
}
