// eaue-archive 卷宗整理与归档：解析、硬门槛校验、排序页码与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

export const STAGES = new Set(["立案", "审前", "一审", "二审", "执行", "非诉", "结案"]);
export const MAT_TYPES = [
  "委托授权",
  "程序文书",
  "证据材料",
  "庭审记录",
  "裁判文书",
  "送达材料",
  "往来函件",
  "其他",
];
export const MAT_TYPE_SET = new Set(MAT_TYPES);
export const ORDERS = new Set(["时间", "类型", "阶段"]);
export const IMPORTANCE = new Set(["高", "中", "低"]);
export const ORIGINALS = new Set(["是", "否"]);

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
const REF_RE = /\[S(\d+)@([^\]]*)\]/g;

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

// ---------- 日期与基础校验 ----------

export function validDate(text) {
  const s = String(text ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dim = [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= dim[m - 1];
}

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

// ---------- 隐私与敏感信息 ----------

const ID_RE = /(?<!\d)\d{17}[\dXx](?!\d)/u;
const BANK_RE = /(?<!\d)\d{16,19}(?!\d)/u;
const MOBILE_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/u;

function allMatches(re, text) {
  const global = new RegExp(re.source, `${re.flags}g`);
  const out = [];
  let m;
  while ((m = global.exec(text)) !== null) {
    out.push(m[0]);
    if (m.index === global.lastIndex) global.lastIndex += 1;
  }
  return out;
}

export function scanPrivacyText(text) {
  const hits = [];
  for (const value of allMatches(ID_RE, text)) hits.push({ kind: "身份证号", value });
  if (hits.length === 0) {
    for (const value of allMatches(BANK_RE, text)) hits.push({ kind: "银行卡号", value });
  }
  for (const value of allMatches(MOBILE_RE, text)) hits.push({ kind: "手机号", value });
  return hits;
}

// 输入项：{ file, line(1 起), label, text }；返回错误信息数组。
export function scanPrivacy(items) {
  const errors = [];
  for (const item of items) {
    const hits = scanPrivacyText(item.text ?? "");
    for (const hit of hits) {
      const where = item.label ? `${item.file}（${item.label}，第 ${item.line} 行）` : `${item.file}（第 ${item.line} 行）`;
      errors.push(`敏感信息命中 ${hit.kind}：${where}；请改为「某」或打码（如 138****5678）后再归档`);
    }
  }
  return errors;
}

// ---------- materials.tsv 解析 ----------

export function parseMaterials(text) {
  const errors = [];
  const items = new Map();
  const lines = (text ?? "").split(/\r?\n/).filter((l) => l.trim() !== "");

  if (lines.length === 0) {
    errors.push("缺少材料清单 materials.tsv");
    return { items, errors };
  }

  const header = lines[0].split("\t").map((s) => s.trim());
  const EXPECTED = ["id", "文件名", "材料类型", "形成日期", "来源", "页数", "原件", "备注"];
  if (header.length !== EXPECTED.length || header.some((h, i) => h !== EXPECTED[i])) {
    errors.push(`materials.tsv 表头必须为：${EXPECTED.join("\t")}`);
  }

  const seen = new Set();
  lines.slice(1).forEach((line, idx) => {
    const lineNo = idx + 2;
    const cells = line.split("\t").map((s) => s.trim());
    if (cells.length !== EXPECTED.length) {
      errors.push(`materials.tsv 第 ${lineNo} 行列数不为 ${EXPECTED.length}：${line}`);
      return;
    }
    const [id, filename, type, date, source, pages, original, note] = cells;
    if (!/^D\d+$/.test(id)) errors.push(`materials.tsv 第 ${lineNo} 行编号非法：${id || "（空）"}`);
    if (seen.has(id)) errors.push(`materials.tsv 材料编号重复：${id}`);
    seen.add(id);
    if (!filename) errors.push(`materials.tsv ${id || `第 ${lineNo} 行`} 文件名为空`);
    if (!MAT_TYPE_SET.has(type)) errors.push(`materials.tsv ${id} 材料类型非法：${type || "（空）"}；可选：${MAT_TYPES.join("/")}`);
    if (!validDate(date)) errors.push(`materials.tsv ${id} 形成日期非法：${date || "（空）"}`);
    if (!source) errors.push(`materials.tsv ${id} 来源为空`);
    const pageNum = Number(pages);
    if (!/^\d+$/.test(pages) || !Number.isInteger(pageNum) || pageNum <= 0) {
      errors.push(`materials.tsv ${id} 页数必须为正整数：${pages || "（空）"}`);
    }
    if (!ORIGINALS.has(original)) errors.push(`materials.tsv ${id} 原件标记非法：${original || "（空）"}；可选：是/否`);
    items.set(id, { id, filename, type, date, source, pages: pageNum, original, note });
  });

  if (items.size === 0 && errors.length === 0) errors.push("材料清单至少登记 1 份材料");
  return { items, errors };
}

// ---------- 台账解析 ----------

function splitRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((s) => s.trim());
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

// ---------- archive.md 解析 ----------

export function parseArchive(text) {
  const out = {
    caseName: "",
    stage: "",
    owner: "",
    date: "",
    order: "时间",
    groups: [],
    mats: [],
    missing: [],
    notes: [],
    redacts: [],
    refs: [],
    unknown: [],
  };

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) continue;
    const cmd = cmdMatch[1];
    const args = argsOf(line);
    const refs = refsOf(line);
    out.refs.push(...refs);

    switch (cmd) {
      case "case":
        out.caseName = args[0] ?? "";
        break;
      case "stage":
        out.stage = args[0] ?? "";
        break;
      case "owner":
        out.owner = args[0] ?? "";
        break;
      case "date":
        out.date = args[0] ?? "";
        break;
      case "order":
        out.order = args[0] ?? "";
        break;
      case "group":
        out.groups.push({ id: args[0] ?? "", name: args[1] ?? "", desc: args[2] ?? "", refs });
        break;
      case "mat":
        out.mats.push({
          id: args[0] ?? "",
          group: args[1] ?? "",
          matId: args[2] ?? "",
          name: args[3] ?? "",
          type: args[4] ?? "",
          date: args[5] ?? "",
          pages: args[6] ?? "",
          refs,
        });
        break;
      case "missing":
        out.missing.push({
          id: args[0] ?? "",
          item: args[1] ?? "",
          importance: args[2] ?? "",
          suggestion: args[3] ?? "",
          refs,
        });
        break;
      case "note":
        out.notes.push({ text: args[0] ?? "", refs });
        break;
      case "redact":
        out.redacts.push({ id: args[0] ?? "", text: args[1] ?? "", refs });
        break;
      default:
        out.unknown.push(`未识别命令 \\${cmd}`);
    }
  }

  return out;
}

// ---------- 校验 ----------

export function validate(parsed, materials, ledger) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;
  const matItems = materials.items;

  if (parsed.unknown.length) errors.push(...parsed.unknown);

  if (!parsed.caseName) errors.push("缺少 \\case{} 案件名称");
  if (!STAGES.has(parsed.stage)) {
    errors.push(`阶段 ${parsed.stage || "（空）"} 非法：只能是 ${[...STAGES].join("/")}`);
  }
  if (!parsed.owner) errors.push("缺少 \\owner{} 整理人");
  if (!validDate(parsed.date)) errors.push(`归档日期非法：${parsed.date || "（空）"}；应为 YYYY-MM-DD`);
  if (!ORDERS.has(parsed.order)) {
    errors.push(`排序规则 ${parsed.order || "（空）"} 非法：只能是 时间/类型/阶段`);
  }

  // 分组：编号连续、非空、非空说明
  const groupCheck = continuousIds(parsed.groups.map((g) => g.id), "G");
  if (!groupCheck.ok) errors.push(`分组编号：${groupCheck.reason}`);
  const groupIds = new Set(parsed.groups.map((g) => g.id));
  for (const group of parsed.groups) {
    if (!group.name) errors.push(`分组 ${group.id} 组名为空`);
    if (!group.desc) errors.push(`分组 ${group.id} 组内排序说明为空`);
  }

  // 材料挂接：编号连续、分组存在、清单 id 存在、类型/日期/页数一致
  const matCheck = continuousIds(parsed.mats.map((m) => m.id), "M");
  if (!matCheck.ok) errors.push(`材料编号：${matCheck.reason}`);
  const matIds = new Set();
  for (const mat of parsed.mats) {
    if (!groupIds.has(mat.group)) errors.push(`\\mat{${mat.id}} 引用的分组 ${mat.group} 不存在`);
    if (!matIds.has(mat.matId)) {
      matIds.add(mat.matId);
    } else {
      errors.push(`材料 ${mat.matId} 被重复挂接：${mat.id}`);
    }
    if (!matItems.has(mat.matId)) {
      errors.push(`\\mat{${mat.id}} 引用的材料 id ${mat.matId} 不在 materials.tsv 中`);
      continue;
    }
    const tsv = matItems.get(mat.matId);
    if (!mat.name) errors.push(`${mat.id} 材料名称为空`);
    if (mat.type !== tsv.type) errors.push(`${mat.id}（${mat.matId}）材料类型与清单不一致：${mat.type || "（空）"} ≠ ${tsv.type}`);
    if (mat.date !== tsv.date) errors.push(`${mat.id}（${mat.matId}）形成日期与清单不一致：${mat.date || "（空）"} ≠ ${tsv.date}`);
    const pageNum = Number(mat.pages);
    if (!/^\d+$/.test(mat.pages) || pageNum !== tsv.pages) {
      errors.push(`${mat.id}（${mat.matId}）页数与清单不一致：${mat.pages || "（空）"} ≠ ${tsv.pages}`);
    }
  }

  // 清单覆盖：每条 id 恰好被一个 mat 引用
  for (const tsvId of matItems.keys()) {
    if (!matIds.has(tsvId)) errors.push(`材料 ${tsvId} 未被任何 \\mat 挂接`);
  }

  // 每组至少 1 份材料
  for (const group of parsed.groups) {
    const count = parsed.mats.filter((m) => m.group === group.id).length;
    if (count === 0) errors.push(`分组 ${group.id}（${group.name}）至少需要 1 份材料`);
  }

  // 缺失材料
  if (parsed.missing.length === 0) errors.push("至少需要一条 \\missing{} 缺失材料登记（可写「暂未发现缺失」）");
  const missCheck = continuousIds(parsed.missing.map((x) => x.id), "X");
  if (!missCheck.ok) errors.push(`缺失材料编号：${missCheck.reason}`);
  for (const miss of parsed.missing) {
    if (!miss.item) errors.push(`\\missing{${miss.id}} 缺失材料为空`);
    if (!IMPORTANCE.has(miss.importance)) {
      errors.push(`\\missing{${miss.id}} 重要性非法：${miss.importance || "（空）"}；可选：高/中/低`);
    }
    if (!miss.suggestion) errors.push(`\\missing{${miss.id}} 补救建议为空`);
  }

  // 归档说明
  const notesText = parsed.notes.map((n) => n.text).filter(Boolean);
  if (notesText.length === 0) errors.push("\\note{} 归档说明不能为空");

  // 脱敏说明编号连续
  const redactCheck = continuousIds(parsed.redacts.map((r) => r.id), "R");
  if (!redactCheck.ok) errors.push(`脱敏说明编号：${redactCheck.reason}`);
  for (const redact of parsed.redacts) {
    if (!redact.text) errors.push(`\\redact{${redact.id}} 脱敏说明为空`);
  }

  // 台账引用校验
  const referenced = new Map();
  for (const ref of parsed.refs) referenced.set(ref.id, ref);
  for (const ref of referenced.values()) {
    if (!ref.locator) {
      errors.push(`依据标记 [${ref.id}@…] 定位为空`);
      continue;
    }
    const source = sources.get(ref.id);
    if (!source) {
      errors.push(`正文引用的来源 ${ref.id} 不在 sources.md 台账中`);
    } else if (source.status === "not_found") {
      errors.push(`来源 ${ref.id} 状态为 not_found，不得在正文中作为依据使用`);
    } else if (source.status === "unverified") {
      warnings.push(`来源 ${ref.id}（${source.title}）尚未核验，引用内容待查原文`);
    }
  }

  return { errors, warnings };
}

// ---------- 排序与页码 ----------

function typeIndex(type) {
  const idx = MAT_TYPES.indexOf(type);
  return idx === -1 ? MAT_TYPES.length : idx;
}

export function arrange(parsed, materials) {
  const rows = [];
  let seqAll = 0;
  let prevEnd = 0;

  for (const group of parsed.groups) {
    const inGroup = parsed.mats.filter((m) => m.group === group.id);
    const byOrder = (a, b) => {
      if (parsed.order === "类型" || parsed.order === "阶段") {
        const t = typeIndex(a.type) - typeIndex(b.type);
        if (t !== 0) return t;
      }
      const d = a.date.localeCompare(b.date);
      if (d !== 0) return d;
      return a.matId.localeCompare(b.matId);
    };
    inGroup.sort(byOrder);

    inGroup.forEach((mat, i) => {
      const tsv = materials.items.get(mat.matId);
      seqAll += 1;
      const start = prevEnd + 1;
      const end = start + tsv.pages - 1;
      prevEnd = end;
      rows.push({
        groupId: group.id,
        groupName: group.name,
        seqInGroup: i + 1,
        seqAll,
        matId: mat.matId,
        name: mat.name,
        type: mat.type,
        date: mat.date,
        pages: tsv.pages,
        start,
        end,
        original: tsv.original,
        source: tsv.source,
      });
    });
  }
  return rows;
}

// ---------- CSV 与渲染 ----------

export function csvCell(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows) {
  const header = ["组别", "组内序号", "卷内序号", "材料名称", "类型", "日期", "页数", "起始页", "结束页", "原件", "来源"];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [r.groupName, r.seqInGroup, r.seqAll, r.name, r.type, r.date, r.pages, r.start, r.end, r.original, r.source]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}

export function render(parsed, ledger, rows) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");
  const totalPages = rows.reduce((sum, r) => sum + r.pages, 0);

  // 卷宗目录.md
  const md = [];
  md.push(`# ${parsed.caseName}｜卷宗目录`);
  md.push("");
  md.push(`> 阶段：${parsed.stage}｜整理人：${parsed.owner}｜整理日期：${parsed.date}｜排序规则：${parsed.order}`);
  md.push(`> 材料 ${rows.length} 份｜总页数 ${totalPages} 页｜分组 ${parsed.groups.length} 组`);
  md.push("");

  for (const group of parsed.groups) {
    const groupRows = rows.filter((r) => r.groupId === group.id);
    md.push(`## ${group.id} ${group.name}`);
    md.push("");
    md.push(`> ${group.desc}`);
    md.push("");
    md.push("| 组别 | 序号 | 材料名称 | 类型 | 日期 | 页数 | 起始页–结束页 | 原件 |");
    md.push("|---|---|---|---|---|---|---|---|");
    for (const r of groupRows) {
      md.push(`| ${r.groupName} | ${r.seqInGroup} | ${r.name} | ${r.type} | ${r.date} | ${r.pages} | ${r.start}–${r.end} | ${r.original} |`);
    }
    md.push("");
  }

  md.push("## 缺失材料清单");
  md.push("");
  if (parsed.missing.length === 0) {
    md.push("- 暂未发现缺失。");
  } else {
    md.push("| 编号 | 缺失材料 | 重要性 | 补救建议 |");
    md.push("|---|---|---|---|");
    for (const miss of parsed.missing) {
      md.push(`| ${miss.id} | ${miss.item} | ${miss.importance} | ${miss.suggestion} |`);
    }
  }
  md.push("");

  md.push("## 归档与保密说明");
  md.push("");
  for (const note of parsed.notes) md.push(`- ${note.text}`);
  if (parsed.redacts.length) {
    md.push("");
    for (const redact of parsed.redacts) md.push(`- 脱敏处理（${redact.id}）：${redact.text}`);
  }
  md.push("");

  md.push("## 来源与核验状态");
  md.push("");
  if (sourceList.length === 0) {
    md.push("- 台账未登记来源。");
  }
  for (const source of sourceList) {
    const loc = source.locator ? `｜定位：${source.locator}` : "";
    md.push(`- ${source.id}｜${source.kind}｜${source.title}${loc}｜核验状态：${source.status}`);
  }
  if (unverified.length) {
    md.push("");
    md.push(`未核验来源 ${unverified.length} 条：${unverified.map((s) => s.id).join("、")}；引用内容须回到官方原文复核后再使用。`);
  }
  if (notFound.length) {
    md.push("");
    md.push(`未找到原文的来源 ${notFound.length} 条：${notFound.map((s) => s.id).join("、")}；未作为依据引用。`);
  }
  md.push("");

  const json = {
    caseName: parsed.caseName,
    stage: parsed.stage,
    owner: parsed.owner,
    date: parsed.date,
    order: parsed.order,
    counts: { materials: rows.length, groups: parsed.groups.length, totalPages },
    groups: parsed.groups.map((g) => ({ id: g.id, name: g.name, desc: g.desc })),
    materials: rows,
    missing: parsed.missing,
    notes: parsed.notes,
    redacts: parsed.redacts,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), csv: toCsv(rows), json };
}
