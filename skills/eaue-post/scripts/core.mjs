// eaue-post 法律科普与热点解读稿：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

export const PLATFORMS = ["微信公众号", "小红书", "知乎", "微博", "其他"];
export const AUDIENCES = ["法科生", "社会公众", "企业客户", "其他"];
export const DEFAULT_PLATFORM = "微信公众号";
export const DEFAULT_AUDIENCE = "社会公众";
export const DEFAULT_WORDS = 1500;
export const WORDS_MIN = 300;
export const WORDS_MAX = 5000;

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

// 绝对承诺词：命中即校验失败。
const BANNED_WORDS = ["胜诉率", "包赢", "必然胜诉", "百分之百", "100% 胜", "100%胜"];

// 隐私敏感号码：18 位身份证、16–19 位银行卡、11 位手机号（打码形式不命中）。
const ID_CARD_RE = /(?<![0-9])[0-9]{17}[0-9Xx](?![0-9])/u;
const BANK_CARD_RE = /(?<![0-9])[0-9]{16,19}(?![0-9])/u;
const PHONE_RE = /(?<![0-9])1[3-9][0-9]{9}(?![0-9])/u;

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

// 字数统计：剔除空白与 [S#@…] 标记；汉字每个计 1，连续英文/数字串每个计 1。
export function countWords(text) {
  const cleaned = String(text ?? "")
    .replace(/\[S\d+@[^\]]*\]/gu, "")
    .replace(/\s+/gu, "");
  const cjk = (cleaned.match(/[\u4e00-\u9fff]/gu) ?? []).length;
  const runs = (cleaned.match(/[A-Za-z0-9]+/gu) ?? []).length;
  return cjk + runs;
}

export function bannedHits(text) {
  const hits = [];
  for (const word of BANNED_WORDS) {
    if (String(text ?? "").includes(word)) hits.push(word);
  }
  return hits;
}

// 隐私检查：返回 {file, line, reason, match} 列表。
export function checkPrivacy(text, file) {
  const findings = [];
  const lines = String(text ?? "").split(/\r?\n/u);
  lines.forEach((line, idx) => {
    let m = ID_CARD_RE.exec(line);
    if (m) {
      findings.push({ file, line: idx + 1, reason: "完整身份证号", match: m[0] });
      return;
    }
    m = BANK_CARD_RE.exec(line);
    if (m) {
      findings.push({ file, line: idx + 1, reason: "完整银行卡号（16–19 位连续数字）", match: m[0] });
      return;
    }
    m = PHONE_RE.exec(line);
    if (m) {
      findings.push({ file, line: idx + 1, reason: "完整手机号", match: m[0] });
    }
  });
  return findings;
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
  const lines = (text ?? "").split(/\r?\n/u);
  const tableLines = lines.filter((l) => l.trim().startsWith("|"));

  if (tableLines.length === 0) {
    errors.push("sources.md 缺少台账表格");
    return { sources: new Map(), errors };
  }

  const header = splitRow(tableLines[0]);
  if (header.length !== LEDGER_COLUMNS.length || header.some((h, i) => h !== LEDGER_COLUMNS[i])) {
    errors.push(`台账表头必须为：${LEDGER_COLUMNS.join(" | ")}`);
  }

  const seen = new Set();
  for (const line of tableLines.slice(2)) {
    const cells = splitRow(line);
    if (cells.length !== LEDGER_COLUMNS.length) {
      errors.push(`台账行列数不为 ${LEDGER_COLUMNS.length}：${line.trim()}`);
      continue;
    }
    const [id, kind, title, creator, date, container, locator, url, status, note] = cells;
    if (!/^S\d+$/.test(id)) errors.push(`台账编号非法：${id || "（空）"}`);
    if (seen.has(id)) errors.push(`台账编号重复：${id}`);
    seen.add(id);
    if (!KINDS.has(kind)) errors.push(`来源类型非法：${id} ${kind}`);
    if (!STATUSES.has(status)) errors.push(`核验状态非法：${id} ${status}`);
    if (!title) errors.push(`来源标题为空：${id}`);
    rows.push({ id, kind, title, creator, date, container, locator, url, status, note });
  }

  const sources = new Map(rows.map((r) => [r.id, r]));
  return { sources, errors };
}

// ---------- post.md 解析 ----------

export function parsePost(text) {
  const out = {
    title: "",
    alts: [],
    platform: "",
    audience: "",
    words: null,
    wordsInvalid: false,
    hook: "",
    background: "",
    takeaway: "",
    risk: "",
    limits: "",
    disclaimer: "",
    note: "",
    issues: new Map(),
    rules: new Map(),
    applies: new Map(),
    hashtags: new Map(),
    unknown: [],
  };

  for (const raw of (text ?? "").split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/u.exec(line);
    if (!cmdMatch) {
      out.unknown.push(`未识别行：${line.slice(0, 40)}`);
      continue;
    }
    const cmd = cmdMatch[1];
    const args = argsOf(line);

    switch (cmd) {
      case "title":
        out.title = args[0] ?? "";
        break;
      case "alt":
        out.alts.push(args[0] ?? "");
        break;
      case "platform":
        out.platform = args[0] ?? "";
        break;
      case "audience":
        out.audience = args[0] ?? "";
        break;
      case "words": {
        const value = args[0] ?? "";
        if (!/^\d+$/.test(value)) {
          out.wordsInvalid = true;
          out.unknown.push(`\\words{} 必须为正整数：${value || "（空）"}`);
        } else out.words = Number(value);
        break;
      }
      case "hook":
        out.hook = args[0] ?? "";
        break;
      case "background":
        out.background = args[0] ?? "";
        break;
      case "issue":
        out.issues.set(args[0] ?? "", args[1] ?? "");
        break;
      case "rule":
        out.rules.set(args[0] ?? "", {
          text: args[1] ?? "",
          cite: args[2] ?? "",
          refs: refsOf(line),
        });
        break;
      case "apply":
        out.applies.set(args[0] ?? "", args[1] ?? "");
        break;
      case "takeaway":
        out.takeaway = args[0] ?? "";
        break;
      case "risk":
        out.risk = args[0] ?? "";
        break;
      case "limits":
        out.limits = args[0] ?? "";
        break;
      case "disclaimer":
        out.disclaimer = args[0] ?? "";
        break;
      case "hashtag":
        out.hashtags.set(args[0] ?? "", args[1] ?? "");
        break;
      case "note":
        out.note = args[0] ?? "";
        break;
      default:
        out.unknown.push(`未识别命令 \\${cmd}`);
    }
  }
  return out;
}

// ---------- 校验 ----------

export function validate(parsed, ledger, postText, ledgerText) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;

  if (parsed.unknown.length) errors.push(...parsed.unknown);

  // 枚举校验
  const platform = parsed.platform || DEFAULT_PLATFORM;
  const audience = parsed.audience || DEFAULT_AUDIENCE;
  if (!PLATFORMS.includes(platform)) errors.push(`平台取值非法：${parsed.platform}（允许：${PLATFORMS.join("｜")}）`);
  if (!AUDIENCES.includes(audience)) errors.push(`受众取值非法：${parsed.audience}（允许：${AUDIENCES.join("｜")}）`);

  const words = parsed.words ?? DEFAULT_WORDS;
  if (parsed.wordsInvalid || !Number.isInteger(words) || words < WORDS_MIN || words > WORDS_MAX) {
    errors.push(`目标字数必须为 ${WORDS_MIN}–${WORDS_MAX} 的正整数：${String(parsed.words ?? "（空）")}`);
  }

  // 结构完整
  if (!parsed.title) errors.push("缺少 \\title{} 主标题");
  if (parsed.alts.length < 2) errors.push(`备选标题至少 2 条，当前 ${parsed.alts.length} 条`);
  const required = [
    ["hook", "导语"],
    ["background", "背景"],
    ["takeaway", "要点速记"],
    ["risk", "误区与风险提示"],
    ["limits", "信息局限"],
    ["disclaimer", "普法声明"],
  ];
  for (const [key, label] of required) {
    if (!parsed[key]) errors.push(`缺少 \\${key}{} ${label}（不能为空）`);
  }

  // 争点闭环与编号连续
  const issueIds = [...parsed.issues.keys()].filter(Boolean);
  const ruleIds = [...parsed.rules.keys()].filter(Boolean);
  const applyIds = [...parsed.applies.keys()].filter(Boolean);
  const allIds = new Set([...issueIds, ...ruleIds, ...applyIds]);
  const sortedIds = [...allIds].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  sortedIds.forEach((id, i) => {
    if (id !== `P${i + 1}`) errors.push(`争点编号未连续：${id}（应为 P${i + 1}）`);
  });
  for (const id of issueIds) {
    if (!parsed.issues.get(id)) errors.push(`争点 ${id} 表述为空`);
    if (!parsed.rules.has(id)) errors.push(`争点 ${id} 缺少 \\rule{} 规则说明`);
    if (!parsed.applies.has(id)) errors.push(`争点 ${id} 缺少 \\apply{} 结合事件的分析`);
  }
  for (const id of ruleIds) {
    const rule = parsed.rules.get(id);
    if (!rule.text) errors.push(`规则 ${id} 说明为空`);
    const hasRef = /\[S\d+@[^\]]*\]/u.test(rule.cite) || /\[S\d+@[^\]]*\]/u.test(rule.text);
    if (!hasRef && !rule.cite.includes("待核验")) {
      errors.push(`规则 ${id} 缺少依据：须标注 [S#@定位] 或写「待核验」`);
    }
  }

  // 引用合规
  const referenced = new Set();
  for (const ref of refsOf(postText)) referenced.add(ref.id);
  for (const id of referenced) {
    const source = sources.get(id);
    if (!source) {
      errors.push(`正文引用的来源 ${id} 不在 sources.md 台账中（悬空引用）`);
    } else if (source.status === "not_found") {
      errors.push(`来源 ${id} 状态为 not_found，不得在正文中作为依据使用`);
    } else if (source.status === "unverified") {
      warnings.push(`来源 ${id}（${source.title}）尚未核验，引用内容待查原文`);
    }
  }

  // 台账引用位置非空
  for (const ref of refsOf(postText)) {
    if (!ref.locator) errors.push(`依据标记 ${ref.id} 缺少定位（@ 后内容为空）`);
  }

  // 绝对承诺词
  const banned = bannedHits(postText);
  if (banned.length) errors.push(`出现绝对承诺词：${banned.join("、")}（普法稿不得承诺胜诉结果）`);

  // 隐私敏感号码
  const privacy = [
    ...checkPrivacy(postText, "post.md"),
    ...checkPrivacy(ledgerText, "sources.md"),
  ];
  for (const p of privacy) {
    errors.push(`敏感信息：${p.file} 第 ${p.line} 行出现${p.reason}（${p.match}），请改为「某」或打码`);
  }

  // 标签规则
  if ((platform === "小红书" || platform === "微博") && parsed.hashtags.size < 3) {
    errors.push(`${platform} 平台标签至少 3 个，当前 ${parsed.hashtags.size} 个`);
  }

  // 字数验收
  const bodyText = [
    parsed.hook,
    parsed.background,
    ...[...parsed.rules.values()].map((r) => r.text),
    ...[...parsed.applies.values()].map((a) => a),
    parsed.takeaway,
    parsed.risk,
    parsed.limits,
  ].join("\n");
  const wordCount = countWords(bodyText);
  const lower = Math.floor(words * 0.8);
  const upper = Math.ceil(words * 1.2);
  if (wordCount < lower || wordCount > upper) {
    errors.push(`正文 ${wordCount} 字，不在目标 ${words} 字 ±20% 区间（${lower}–${upper}）内`);
  }

  return { errors, warnings, wordCount, target: words, lower, upper, platform, audience };
}

// ---------- 引注展开 ----------

function citeEntry(source) {
  const loc = source.locator ? `定位：${source.locator}` : "";
  switch (source.kind) {
    case "statute":
    case "judicial_interpretation": {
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

function renderRefs(text, number) {
  return String(text ?? "").replace(/\[S\d+@[^\]]*\]/gu, (m) => {
    const id = m.slice(1, m.indexOf("@"));
    return `[${number.get(id) ?? id}]`;
  });
}

// ---------- 交付物渲染 ----------

export function render(parsed, ledger, validation) {
  const { sources } = ledger;

  const refsInOrder = refsOf([
    parsed.background,
    ...[...parsed.rules.values()].map((r) => `${r.text} ${r.cite}`),
    ...[...parsed.applies.values()].map((a) => a),
    parsed.takeaway,
  ].join("\n"));
  const { number, entries } = buildCitations(ledger, refsInOrder);

  const md = [];
  md.push(`# ${parsed.title}`);
  md.push("");
  md.push(`> 平台：${validation.platform}｜受众：${validation.audience}｜目标字数：${validation.target}（区间 ${validation.lower}–${validation.upper}）`);
  md.push("");

  md.push("## 备选标题");
  md.push("");
  parsed.alts.forEach((alt, i) => md.push(`${i + 1}. ${alt}`));
  md.push("");

  md.push("## 导语");
  md.push("");
  md.push(renderRefs(parsed.hook, number));
  md.push("");

  md.push("## 背景");
  md.push("");
  md.push(renderRefs(parsed.background, number));
  md.push("");

  md.push("## 争点分析");
  md.push("");
  const issueIds = [...parsed.issues.keys()].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const numerals = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  issueIds.forEach((id, i) => {
    const rule = parsed.rules.get(id);
    const apply = parsed.applies.get(id);
    md.push(`### 争点${numerals[i] ?? String(i + 1)}：${parsed.issues.get(id)}`);
    md.push("");
    md.push(`**规则**：${renderRefs(rule.text, number)}`);
    md.push("");
    md.push(`**分析**：${renderRefs(apply, number)}`);
    md.push("");
  });

  md.push("## 要点速记");
  md.push("");
  md.push(renderRefs(parsed.takeaway, number));
  md.push("");

  md.push("## 风险提示");
  md.push("");
  md.push(parsed.risk);
  md.push("");

  md.push("## 信息局限");
  md.push("");
  md.push(parsed.limits);
  md.push("");

  md.push("## 免责声明");
  md.push("");
  md.push(parsed.disclaimer);
  md.push("");

  const hashtagLabels = [...parsed.hashtags.values()].filter(Boolean);
  if (hashtagLabels.length) {
    md.push("## 标签");
    md.push("");
    md.push(hashtagLabels.map((t) => `#${t}`).join("　"));
    md.push("");
  }

  md.push("## 来源与核验清单");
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
    alts: parsed.alts,
    platform: validation.platform,
    audience: validation.audience,
    target: validation.target,
    wordCount: validation.wordCount,
    range: [validation.lower, validation.upper],
    issues: issueIds.map((id) => ({
      id,
      issue: parsed.issues.get(id),
      rule: parsed.rules.get(id)?.text ?? "",
      apply: parsed.applies.get(id) ?? "",
      cite: parsed.rules.get(id)?.cite ?? "",
    })),
    hashtags: hashtagLabels,
    citations: entries,
    sources: [...sources.values()].map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
    warnings: validation.warnings,
  };

  return { md: md.join("\n"), json };
}

// 顶层编译：读取任务目录 post.md 与 sources.md，校验后返回交付物；失败抛错并清空旧交付。
export function compileTask(taskDir) {
  const postPath = join(taskDir, "post.md");
  const ledgerPath = join(taskDir, "sources.md");
  const outDir = join(taskDir, "交付");

  const missing = ["post.md", "sources.md"].filter((name) => !existsSync(join(taskDir, name)));
  if (missing.length) {
    throw new Error(`任务目录缺少文件：${missing.join("、")}`);
  }
  const postText = readFileSync(postPath, "utf8");
  const ledgerText = readFileSync(ledgerPath, "utf8");

  const ledger = parseLedger(ledgerText);
  const parsed = parsePost(postText);
  const validation = validate(parsed, ledger, postText, ledgerText);

  const errors = [...ledger.errors, ...validation.errors];
  if (errors.length) {
    rmSync(outDir, { recursive: true, force: true });
    const err = new Error(errors.join("\n"));
    err.validationErrors = errors;
    throw err;
  }

  const { md, json } = render(parsed, ledger, validation);
  return {
    md,
    json,
    warnings: validation.warnings,
    wordCount: validation.wordCount,
    target: validation.target,
    lower: validation.lower,
    upper: validation.upper,
  };
}
