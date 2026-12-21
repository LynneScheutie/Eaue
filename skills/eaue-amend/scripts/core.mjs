// eaue-amend 核心解析、归一化、配对与校验逻辑。
// 只用 node: 内置模块；不联网；不依赖当前工作目录。
import { readFileSync } from "node:fs";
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
export const AMEND_TYPES = new Set(["新增", "删除", "实质修改", "文字调整", "位置调整"]);
const IMPACT_REQUIRED = new Set(["新增", "删除", "实质修改", "文字调整"]);

const PUNCT = {
  "，": ",",
  "、": ",",
  "；": ";",
  "：": ":",
  "（": "(",
  "）": ")",
  "。": ".",
  "！": "!",
  "？": "?",
  "“": '"',
  "”": '"',
  "‘": "'",
  "’": "'",
  "《": "<",
  "》": ">",
};

// 归一化：NFKC、去全部空白、全角标点映射为半角规范标点。
export function normalizeText(input) {
  return String(input)
    .normalize("NFKC")
    .replace(/[\s　]+/g, "")
    .replace(/[，、；：（）。！？“”‘’《》]/g, (ch) => PUNCT[ch] ?? ch);
}

const CN_DIGIT = {
  零: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

// 解析中文数字条号（支持阿拉伯数字与「一百二十」「十」等写法）；无法解析返回 null。
export function parseChineseNumber(str) {
  const s = String(str).trim();
  if (/^\d+$/.test(s)) return Number.parseInt(s, 10);
  let total = 0;
  let section = 0;
  let digit = 0;
  for (const ch of s) {
    if (ch in CN_DIGIT) {
      digit = CN_DIGIT[ch];
    } else if (ch === "十") {
      section += (digit || 1) * 10;
      digit = 0;
    } else if (ch === "百") {
      section += (digit || 1) * 100;
      digit = 0;
    } else if (ch === "千") {
      section += (digit || 1) * 1000;
      digit = 0;
    } else {
      return null;
    }
  }
  return total + section + digit;
}

const HEAD_RE = /^第([0-9]+|[一二三四五六七八九十百零]+)条(之([0-9]+|[一二三四五六七八九十]+))?/;

function headingKey(head) {
  const m = head.match(HEAD_RE);
  if (!m) return null;
  const main = parseChineseNumber(m[1]);
  const suffix = m[3] ? parseChineseNumber(m[3]) : null;
  if (main === null || (m[3] && suffix === null)) return null;
  return suffix === null ? `第${main}条` : `第${main}条之${suffix}`;
}

// 解析法条文本：首行可选 `法律名|版本`，其后按行首条号切分。
export function parseStatuteFile(raw) {
  const lines = String(raw).split(/\r?\n/);
  let law = "";
  let version = "";
  let bodyLines = lines;
  if (lines[0] && lines[0].includes("|")) {
    const meta = lines[0].split("|").map((x) => x.trim());
    law = meta[0] ?? "";
    version = meta[1] ?? "";
    bodyLines = lines.slice(1);
  }
  const articles = new Map();
  const order = [];
  let current = null;
  for (const line of bodyLines) {
    const head = line.trimStart();
    const headMatch = head.match(HEAD_RE);
    if (headMatch) {
      const key = headingKey(head);
      if (!key) throw new Error(`条号无法识别：${head}`);
      if (articles.has(key)) throw new Error(`条号重复：${key}`);
      const bodyStart = head.replace(HEAD_RE, "").trim();
      current = { no: headMatch[0], key, body: bodyStart };
      articles.set(key, current);
      order.push(key);
    } else if (current) {
      const text = line.trim();
      if (text) current.body = current.body ? `${current.body}\n${text}` : text;
    }
  }
  if (order.length === 0) throw new Error("未识别到任何条文，请检查条号写法（第…条）");
  return { law, version, articles, order };
}

function capture(text, name) {
  const re = new RegExp(`\\\\${name}\\{([^{}]*)\\}`);
  const m = text.match(re);
  return m ? m[1].trim() : "";
}

function captureAll(text, re) {
  const out = [];
  for (const m of text.matchAll(re)) out.push(m.slice(1));
  return out;
}

function parseSources(raw) {
  const records = new Map();
  const lines = String(raw).split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((x) => x.trim());
    if (cells[0].includes("---")) continue;
    if (cells[0] === "id" || cells[1] === "kind") continue;
    if (cells.length === 0) continue;
    if (cells.length !== 10) {
      throw new Error(`sources.md 台账列数应为 10，实际 ${cells.length}：${trimmed}`);
    }
    const [id, kind, title, creator, date, container, locator, srcUrl, status, note] = cells;
    if (!KINDS.has(kind)) throw new Error(`sources.md 来源类型非法：${kind}（${id}）`);
    if (!STATUSES.has(status)) throw new Error(`sources.md 核验状态非法：${status}（${id}）`);
    records.set(id, { id, kind, title, creator, date, container, locator, url: srcUrl, status, note });
  }
  return records;
}

const CITATION_RE = /\[S(\d+)@([^\]]*)\]/g;
const IS_NONE = (v) => v.trim() === "无";

export function compileTask(dir) {
  const oldPath = join(dir, "old.txt");
  const newPath = join(dir, "new.txt");
  const amendPath = join(dir, "amend.md");
  const sourcesPath = join(dir, "sources.md");

  let oldRaw;
  let newRaw;
  let amendRaw;
  try {
    oldRaw = readFileSync(oldPath, "utf8");
  } catch {
    throw new Error("缺少 old.txt：请先把旧版条文原文逐字抄录到任务目录");
  }
  try {
    newRaw = readFileSync(newPath, "utf8");
  } catch {
    throw new Error("缺少 new.txt：请先把新版条文原文逐字抄录到任务目录");
  }
  try {
    amendRaw = readFileSync(amendPath, "utf8");
  } catch {
    throw new Error("缺少 amend.md：请按 references/format.md 起草对照草稿");
  }
  let sourcesRaw = "";
  try {
    sourcesRaw = readFileSync(sourcesPath, "utf8");
  } catch {
    sourcesRaw = "";
  }

  const oldStatute = parseStatuteFile(oldRaw);
  const newStatute = parseStatuteFile(newRaw);
  const sources = parseSources(sourcesRaw);

  const law = capture(amendRaw, "law");
  const oldversion = capture(amendRaw, "oldversion");
  const newversion = capture(amendRaw, "newversion");
  const summary = capture(amendRaw, "summary");
  for (const [name, value] of [
    ["law", law],
    ["oldversion", oldversion],
    ["newversion", newversion],
    ["summary", summary],
  ]) {
    if (!value) throw new Error(`amend.md 字段 \\${name}{} 缺失或为空`);
  }

  const itemRows = captureAll(
    amendRaw,
    /\\item\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  ).map(([id, oldRef, newRef, type]) => ({
    id: id.trim(),
    oldRef: oldRef.trim(),
    newRef: newRef.trim(),
    type: type.trim(),
  }));

  if (itemRows.length === 0) throw new Error("amend.md 缺少 \\item 变动条目");

  // A 编号连续：A1、A2…，无跳号、无重复。
  const ids = itemRows.map((r) => r.id);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) throw new Error(`变动条目编号重复：${id}`);
    seen.add(id);
  }
  const expected = itemRows.map((_, i) => `A${i + 1}`);
  for (let i = 0; i < expected.length; i += 1) {
    if (ids[i] !== expected[i]) {
      throw new Error(`变动条目编号不连续：应为 ${expected[i]}，实际 ${ids[i]}`);
    }
  }

  const detailMap = new Map(
    captureAll(amendRaw, /\\detail\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g).map(
      ([id, oldText, newText]) => [id.trim(), { oldText: oldText.trim(), newText: newText.trim() }],
    ),
  );
  const impactMap = new Map(
    captureAll(amendRaw, /\\impact\{([^{}]*)\}\{([^{}]*)\}/g).map(([id, text]) => [
      id.trim(),
      text.trim(),
    ]),
  );
  const basisMap = new Map(
    captureAll(amendRaw, /\\basis\{([^{}]*)\}\{([^{}]*)\}/g).map(([id, text]) => [
      id.trim(),
      text.trim(),
    ]),
  );

  const items = [];
  const oldRefUsed = new Map();
  const newRefUsed = new Map();

  for (const row of itemRows) {
    const { id, oldRef, newRef, type } = row;
    if (!AMEND_TYPES.has(type)) {
      throw new Error(`条目 ${id} 变动类型非法：${type}（应为新增|删除|实质修改|文字调整|位置调整）`);
    }
    const detail = detailMap.get(id);
    if (!detail) throw new Error(`条目 ${id} 缺少 \\detail 摘录`);

    const oldNone = IS_NONE(oldRef);
    const newNone = IS_NONE(newRef);
    let oldArticle = null;
    let newArticle = null;

    if (type === "新增") {
      if (!oldNone) throw new Error(`条目 ${id} 为新增，旧条号应为「无」，实际：${oldRef}`);
      if (newNone) throw new Error(`条目 ${id} 为新增，新条号不能为空或「无」`);
      newArticle = newStatute.articles.get(headingKey(newRef));
      if (!newArticle) throw new Error(`条目 ${id} 引用的新条号不存在：${newRef}`);
      if (!IS_NONE(detail.oldText)) throw new Error(`条目 ${id} 新增条目旧文摘录应为「无」`);
    } else if (type === "删除") {
      if (!newNone) throw new Error(`条目 ${id} 为删除，新条号应为「无」`);
      oldArticle = oldStatute.articles.get(headingKey(oldRef));
      if (!oldArticle) throw new Error(`条目 ${id} 引用的旧条号不存在：${oldRef}`);
      if (!IS_NONE(detail.newText)) throw new Error(`条目 ${id} 删除条目新文摘录应为「无」`);
    } else {
      if (oldNone) throw new Error(`条目 ${id}（${type}）旧条号不能为空或「无」`);
      if (newNone) throw new Error(`条目 ${id}（${type}）新条号不能为空或「无」`);
      oldArticle = oldStatute.articles.get(headingKey(oldRef));
      newArticle = newStatute.articles.get(headingKey(newRef));
      if (!oldArticle) throw new Error(`条目 ${id} 引用的旧条号不存在：${oldRef}`);
      if (!newArticle) throw new Error(`条目 ${id} 引用的新条号不存在：${newRef}`);
      const oldNorm = normalizeText(oldArticle.body);
      const newNorm = normalizeText(newArticle.body);
      if (type === "位置调整") {
        // 位置调整只能改位置、不能改文字：正文不同不得归入位置调整。
        if (oldNorm !== newNorm) {
          throw new Error(
            `条目 ${id} 标为位置调整，但新旧正文不同；位置调整不得改动文字，文字变化应拆分为文字调整或实质修改`,
          );
        }
        // 正文相同而条序未变，属无变动，不得单列。
        const oldPos = oldStatute.order.indexOf(oldArticle.key) + 1;
        const newPos = newStatute.order.indexOf(newArticle.key) + 1;
        if (oldPos === newPos) {
          throw new Error(
            `条目 ${id} 标为位置调整，但归一化正文相同且条序未变（第 ${oldPos} 条），属无变动，不得单列`,
          );
        }
      } else if (oldNorm === newNorm) {
        throw new Error(`条目 ${id} 新旧条文归一化后完全相同，属于无变动，不得单列`);
      }
    }

    // 摘录归一化后必须能在对应条文中匹配到。
    if (!IS_NONE(detail.oldText)) {
      if (!oldArticle) throw new Error(`条目 ${id} 旧文摘录缺少对应的旧条文：${oldRef}`);
      if (!normalizeText(oldArticle.body).includes(normalizeText(detail.oldText))) {
        throw new Error(`条目 ${id} 旧文摘录在 old.txt 对应条文中找不到：「${detail.oldText}」`);
      }
    }
    if (!IS_NONE(detail.newText)) {
      if (!newArticle) throw new Error(`条目 ${id} 新文摘录缺少对应的新条文：${newRef}`);
      if (!normalizeText(newArticle.body).includes(normalizeText(detail.newText))) {
        throw new Error(`条目 ${id} 新文摘录在 new.txt 对应条文中找不到：「${detail.newText}」`);
      }
    }

    const impact = impactMap.get(id) ?? "";
    if (IMPACT_REQUIRED.has(type) && !impact) {
      throw new Error(`条目 ${id}（${type}）缺少非空 \\impact 影响说明`);
    }
    const basis = basisMap.get(id) ?? "";
    if (type === "实质修改") {
      if (!basis) throw new Error(`条目 ${id} 为实质修改，必填 \\basis 依据`);
      if (!/\[S\d+@[^\]]*\]/.test(basis) && !basis.includes("待核验")) {
        throw new Error(`条目 ${id} 的 \\basis 须含 [S#@定位] 或「待核验」`);
      }
    }

    if (oldArticle) {
      if (oldRefUsed.has(oldArticle.key)) throw new Error(`旧条号被重复引用：${oldArticle.no}`);
      oldRefUsed.set(oldArticle.key, id);
    }
    if (newArticle) {
      if (newRefUsed.has(newArticle.key)) throw new Error(`新条号被重复引用：${newArticle.no}`);
      newRefUsed.set(newArticle.key, id);
    }

    items.push({
      id,
      type,
      oldRef,
      newRef,
      oldNo: oldArticle ? oldArticle.no : "无",
      newNo: newArticle ? newArticle.no : "无",
      oldText: oldArticle ? oldArticle.body : "无",
      newText: newArticle ? newArticle.body : "无",
      detailOld: detail.oldText,
      detailNew: detail.newText,
      impact,
      basis,
    });
  }

  // 覆盖完整：旧版、新版每一条号都必须被引用且仅被引用一次。
  const missingOld = oldStatute.order.filter((k) => !oldRefUsed.has(k));
  const missingNew = newStatute.order.filter((k) => !newRefUsed.has(k));
  if (missingOld.length) {
    const names = missingOld.map((k) => oldStatute.articles.get(k).no).join("、");
    throw new Error(`old.txt 以下条号未被对照条目引用：${names}`);
  }
  if (missingNew.length) {
    const names = missingNew.map((k) => newStatute.articles.get(k).no).join("、");
    throw new Error(`new.txt 以下条号未被对照条目引用：${names}`);
  }

  // 依据标记校验。
  const citations = [];
  const warnings = [];
  for (const m of amendRaw.matchAll(CITATION_RE)) {
    const cid = `S${m[1]}`;
    const locator = m[2].trim();
    const record = sources.get(cid);
    if (!record) throw new Error(`依据标记 [${cid}@${locator}] 在 sources.md 中不存在`);
    if (!locator) throw new Error(`依据标记 [${cid}@…] 定位为空`);
    if (record.status === "not_found") {
      throw new Error(`来源 ${cid} 状态为 not_found，不得在正文充当依据`);
    }
    citations.push({ id: cid, locator, record });
    if (record.status === "unverified") {
      warnings.push(`来源 ${cid}（${record.title || "未题名"}）为 unverified，正式引用前需核对原文`);
    }
  }

  const cards = captureAll(amendRaw, /\\card\{([^{}]*)\}\{([^{}]*)\}/g).map(
    ([front, back]) => ({ front: front.trim(), back: back.trim() }),
  );
  for (const card of cards) {
    if (!card.front || !card.back) throw new Error("\\card 问答两栏均不得为空");
    if (/[\t\n]/.test(card.front) || /[\t\n]/.test(card.back)) {
      throw new Error("卡片内容不得包含 Tab 或换行");
    }
  }
  if (cards.length < 4) throw new Error(`学习卡片 \\card 至少 4 张，实际 ${cards.length}`);

  const counts = { 新增: 0, 删除: 0, 实质修改: 0, 文字调整: 0, 位置调整: 0 };
  for (const item of items) counts[item.type] += 1;

  return {
    law,
    oldversion,
    newversion,
    summary,
    items,
    counts,
    cards,
    citations,
    sourceList: [...sources.values()],
    warnings,
  };
}

// 渲染修法对照表 Markdown。
export function renderMarkdown(result) {
  const lines = [];
  lines.push(`# 修法对照表：《${result.law}》${result.oldversion} → ${result.newversion}`);
  lines.push("");
  lines.push("## 一、概览");
  lines.push("");
  lines.push(`- 法律名称：${result.law}`);
  lines.push(`- 旧版：${result.oldversion}`);
  lines.push(`- 新版：${result.newversion}`);
  lines.push(`- 整体修改概览：${result.summary}`);
  lines.push(
    `- 变动统计：新增 ${result.counts.新增} 条、删除 ${result.counts.删除} 条、实质修改 ${result.counts.实质修改} 条、文字调整 ${result.counts.文字调整} 条、位置调整 ${result.counts.位置调整} 条`,
  );
  lines.push("");

  lines.push("## 二、变动总表");
  lines.push("");
  lines.push("| 编号 | 旧条号 | 新条号 | 类型 | 影响摘要 |");
  lines.push("|---|---|---|---|---|");
  for (const item of result.items) {
    const summary = item.impact ? item.impact.replace(/\n/g, " ") : "（位置调整，无实质影响说明）";
    lines.push(`| ${item.id} | ${item.oldNo} | ${item.newNo} | ${item.type} | ${summary} |`);
  }
  lines.push("");

  lines.push("## 三、逐条对照");
  lines.push("");
  for (const item of result.items) {
    lines.push(`### ${item.id}｜${item.type}：${item.oldNo} → ${item.newNo}`);
    lines.push("");
    lines.push(`- 旧文：${item.oldText}`);
    lines.push(`- 新文：${item.newText}`);
    lines.push(`- 类型：${item.type}`);
    if (item.impact) lines.push(`- 影响：${item.impact}`);
    if (item.basis) lines.push(`- 依据：${item.basis}`);
    lines.push("");
  }

  lines.push("## 四、学习卡片");
  lines.push("");
  result.cards.forEach((card, i) => {
    lines.push(`${i + 1}. 问：${card.front}`);
    lines.push(`   答：${card.back}`);
  });
  lines.push("");

  lines.push("## 核验状态");
  lines.push("");
  if (result.warnings.length === 0) {
    lines.push("引用来源均已核验（verified）。");
  } else {
    for (const w of result.warnings) lines.push(`- ${w}`);
  }
  lines.push("");

  lines.push("## 参考来源");
  lines.push("");
  for (const rec of result.sourceList) {
    const loc = rec.locator ? `（${rec.locator}）` : "";
    lines.push(
      `- [${rec.id}] ${rec.title}${loc}｜${rec.creator || ""}｜${rec.date || ""}｜${rec.container || ""}｜状态：${rec.status}${rec.note ? `｜备注：${rec.note}` : ""}`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

// 渲染 Anki 兼容 TSV。
export function renderTsv(result) {
  const tags = `eaue-amend ${result.law}`;
  const rows = ["#separator:tab", "#html:false", "#columns:Front\tBack\tTags"];
  for (const card of result.cards) {
    rows.push(`${card.front}\t${card.back}\t${tags}`);
  }
  return rows.join("\n") + "\n";
}
