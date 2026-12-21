// eaue-evidence 证据整理与质证：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

export const SIDES = new Set(["原告", "被告", "控方", "辩方", "中立"]);
export const EV_TYPES = new Set([
  "书证",
  "物证",
  "证人证言",
  "电子数据",
  "鉴定意见",
  "勘验笔录",
  "视听资料",
  "当事人陈述",
  "其他",
]);
export const TRI_NAMES = new Set(["真实性", "合法性", "关联性"]);
export const TRI_VALUES = new Set(["强", "中", "弱", "存疑", "未评估"]);
export const DISPUTED_VALUES = new Set(["弱", "存疑"]);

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

function argsOf(line) {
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

export function escapeCell(text) {
  return String(text ?? "").replace(/[\t\r\n]+/g, " ").trim();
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

// ---------- evidence.md 解析 ----------

function splitTriValue(raw) {
  const text = (raw ?? "").trim();
  const idx = text.search(/[：:]/);
  if (idx === -1) return { value: text, note: "" };
  return { value: text.slice(0, idx).trim(), note: text.slice(idx + 1).trim() };
}

export function parseEvidence(text) {
  const out = {
    caseName: "",
    side: "",
    issues: [],
    burdens: [],
    evs: [],
    links: [],
    tris: [],
    challenges: [],
    chains: [],
    gaps: [],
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

    switch (cmd) {
      case "case":
        out.caseName = args[0] ?? "";
        break;
      case "side":
        out.side = args[0] ?? "";
        break;
      case "issue":
        out.issues.push({ id: args[0] ?? "", text: args[1] ?? "", refs });
        break;
      case "burden":
        out.burdens.push({ issueId: args[0] ?? "", text: args[1] ?? "", refs });
        break;
      case "ev":
        out.evs.push({
          id: args[0] ?? "",
          name: args[1] ?? "",
          type: args[2] ?? "",
          holder: args[3] ?? "",
          purpose: args[4] ?? "",
          refs,
        });
        break;
      case "link":
        out.links.push({ evId: args[0] ?? "", issueId: args[1] ?? "", note: args[2] ?? "", refs });
        break;
      case "tri": {
        const { value, note } = splitTriValue(args[2]);
        out.tris.push({
          evId: args[0] ?? "",
          triName: args[1] ?? "",
          value,
          note,
          refs,
        });
        break;
      }
      case "challenge":
        out.challenges.push({
          evId: args[0] ?? "",
          challenge: args[1] ?? "",
          response: args[2] ?? "",
          refs,
        });
        break;
      case "chain":
        out.chains.push({ issueId: args[0] ?? "", text: args[1] ?? "", refs });
        break;
      case "gap":
        out.gaps.push({
          issueId: args[0] ?? "",
          gap: args[1] ?? "",
          suggestion: args[2] ?? "",
          refs,
        });
        break;
      default:
        out.unknown.push(`未识别命令 \\${cmd}`);
    }
  }

  if (!out.side) out.side = "中立";
  return out;
}

// ---------- 编号连续性 ----------

export function continuousIds(ids, prefix) {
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

  if (!parsed.caseName) errors.push("缺少 \\case{} 案件名称");
  if (!SIDES.has(parsed.side)) {
    errors.push(`立场 ${parsed.side || "（空）"} 非法：只能是 原告/被告/控方/辩方/中立`);
  }

  // 待证事实编号与文本
  if (parsed.issues.length === 0) errors.push("至少需要一条 \\issue{I1}{待证事实}");
  const issueCheck = continuousIds(parsed.issues.map((i) => i.id), "I");
  if (!issueCheck.ok) errors.push(`待证事实编号：${issueCheck.reason}`);
  for (const issue of parsed.issues) {
    if (!issue.text) errors.push(`待证事实 ${issue.id} 表述为空`);
  }
  const issueIds = new Set(parsed.issues.map((i) => i.id));

  // 证据编号与类型
  const evCheck = continuousIds(parsed.evs.map((e) => e.id), "E");
  if (!evCheck.ok) errors.push(`证据编号：${evCheck.reason}`);
  const evIds = new Set(parsed.evs.map((e) => e.id));
  for (const ev of parsed.evs) {
    if (!ev.name) errors.push(`${ev.id} 证据名称为空`);
    if (!EV_TYPES.has(ev.type)) {
      errors.push(`${ev.id} 证据类型非法：${ev.type || "（空）"}；可选：${[...EV_TYPES].join("/")}`);
    }
    if (!ev.holder) errors.push(`${ev.id} 来源或持有人为空`);
    if (!ev.purpose) errors.push(`${ev.id} 证明目的为空`);
  }

  // 举证责任：每项待证事实至少一条 burden
  const burdensByIssue = new Map(parsed.issues.map((i) => [i.id, []]));
  for (const b of parsed.burdens) {
    if (!issueIds.has(b.issueId)) {
      errors.push(`\\burden 引用的待证事实 ${b.issueId} 不存在`);
    } else {
      burdensByIssue.get(b.issueId).push(b);
    }
    if (!b.text) errors.push(`\\burden{${b.issueId}} 举证责任分配说明为空`);
  }
  for (const issue of parsed.issues) {
    if ((burdensByIssue.get(issue.id) ?? []).length === 0) {
      errors.push(`待证事实 ${issue.id} 缺少 \\burden{} 举证责任分配说明`);
    }
  }

  // 关联：link 引用存在；每份证据至少一条 link
  const linksByEv = new Map(parsed.evs.map((e) => [e.id, []]));
  const linksByIssue = new Map(parsed.issues.map((i) => [i.id, []]));
  for (const link of parsed.links) {
    if (!evIds.has(link.evId)) errors.push(`\\link 引用的证据 ${link.evId} 不存在`);
    if (!issueIds.has(link.issueId)) {
      errors.push(`\\link 引用的待证事实 ${link.issueId} 不存在`);
    }
    if (!link.note) errors.push(`\\link{${link.evId}}{${link.issueId}} 关联性说明为空`);
    if (evIds.has(link.evId)) linksByEv.get(link.evId).push(link);
    if (issueIds.has(link.issueId)) linksByIssue.get(link.issueId).push(link);
  }
  for (const ev of parsed.evs) {
    if ((linksByEv.get(ev.id) ?? []).length === 0) {
      errors.push(`证据 ${ev.id} 至少需要一条 \\link{} 关联到待证事实`);
    }
  }

  // 三性：每项证据三性各一条，枚举合法，未评估须说明
  const trisByEv = new Map(parsed.evs.map((e) => [e.id, []]));
  for (const tri of parsed.tris) {
    if (!evIds.has(tri.evId)) errors.push(`\\tri 引用的证据 ${tri.evId} 不存在`);
    if (!TRI_NAMES.has(tri.triName)) {
      errors.push(`${tri.evId} 三性名称非法：${tri.triName || "（空）"}；可选：真实性/合法性/关联性`);
    }
    if (!TRI_VALUES.has(tri.value)) {
      errors.push(`${tri.evId} ${tri.triName} 评价非法：${tri.value || "（空）"}；可选：强/中/弱/存疑/未评估`);
    }
    if (tri.value === "未评估" && !tri.note) {
      errors.push(`${tri.evId} ${tri.triName} 标记为未评估，必须在冒号后补充说明`);
    }
    if (evIds.has(tri.evId)) trisByEv.get(tri.evId).push(tri);
  }
  for (const ev of parsed.evs) {
    const tris = trisByEv.get(ev.id) ?? [];
    for (const name of TRI_NAMES) {
      const hit = tris.filter((t) => t.triName === name);
      if (hit.length === 0) errors.push(`证据 ${ev.id} 缺少 ${name} 的 \\tri{} 评价`);
      if (hit.length > 1) errors.push(`证据 ${ev.id} ${name} 重复评价`);
    }
  }

  // 质证对应：challenge 引用存在；非中立立场下被争议证据必须有 challenge
  const challengesByEv = new Map(parsed.evs.map((e) => [e.id, []]));
  for (const c of parsed.challenges) {
    if (!evIds.has(c.evId)) errors.push(`\\challenge 引用的证据 ${c.evId} 不存在`);
    if (!c.challenge) errors.push(`\\challenge{${c.evId}} 对方可能质证点为空`);
    if (!c.response) errors.push(`\\challenge{${c.evId}} 我方回应为空`);
    if (evIds.has(c.evId)) challengesByEv.get(c.evId).push(c);
  }
  if (parsed.side !== "中立") {
    for (const ev of parsed.evs) {
      const tris = trisByEv.get(ev.id) ?? [];
      const disputed = tris.some((t) => DISPUTED_VALUES.has(t.value));
      if (disputed && (challengesByEv.get(ev.id) ?? []).length === 0) {
        errors.push(`立场为${parsed.side}：证据 ${ev.id} 三性评价含弱或存疑，必须至少一条 \\challenge{}`);
      }
    }
  }

  // 链条与缺口：每项待证事实有 burden，且有 chain 或 gap
  const chainsByIssue = new Map(parsed.issues.map((i) => [i.id, []]));
  const gapsByIssue = new Map(parsed.issues.map((i) => [i.id, []]));
  for (const chain of parsed.chains) {
    if (!issueIds.has(chain.issueId)) errors.push(`\\chain 引用的待证事实 ${chain.issueId} 不存在`);
    if (!chain.text) errors.push(`\\chain{${chain.issueId}} 证据链说明为空`);
    if (issueIds.has(chain.issueId)) chainsByIssue.get(chain.issueId).push(chain);
  }
  for (const gap of parsed.gaps) {
    if (!issueIds.has(gap.issueId)) errors.push(`\\gap 引用的待证事实 ${gap.issueId} 不存在`);
    if (!gap.gap) errors.push(`\\gap{${gap.issueId}} 证据缺口为空`);
    if (!gap.suggestion) errors.push(`\\gap{${gap.issueId}} 补强建议为空`);
    if (issueIds.has(gap.issueId)) gapsByIssue.get(gap.issueId).push(gap);
  }
  for (const issue of parsed.issues) {
    const linked = (linksByIssue.get(issue.id) ?? []).length > 0;
    const gaps = gapsByIssue.get(issue.id) ?? [];
    const chains = chainsByIssue.get(issue.id) ?? [];
    if (!linked && gaps.length === 0) {
      errors.push(`待证事实 ${issue.id} 没有证据关联，必须以 \\gap{} 说明证据不足`);
    }
    if (chains.length === 0 && gaps.length === 0) {
      errors.push(`待证事实 ${issue.id} 必须有 \\chain{} 证据链说明或 \\gap{} 缺口说明`);
    }
  }

  // 台账引用校验
  const referenced = new Map();
  const collectRefs = (list) => {
    for (const item of list) for (const ref of item.refs ?? []) referenced.set(ref.id, ref);
  };
  collectRefs(parsed.issues);
  collectRefs(parsed.burdens);
  collectRefs(parsed.evs);
  collectRefs(parsed.links);
  collectRefs(parsed.tris);
  collectRefs(parsed.challenges);
  collectRefs(parsed.chains);
  collectRefs(parsed.gaps);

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

// ---------- 交付物渲染 ----------

function triSummary(tris, triName) {
  const hit = tris.find((t) => t.triName === triName);
  if (!hit) return "未评价";
  return hit.note ? `${hit.value}（${hit.note}）` : hit.value;
}

export function render(parsed, ledger) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");

  const trisByEv = new Map(parsed.evs.map((e) => [e.id, parsed.tris.filter((t) => t.evId === e.id)]));
  const linksByEv = new Map(parsed.evs.map((e) => [e.id, parsed.links.filter((l) => l.evId === e.id)]));
  const linksByIssue = new Map(parsed.issues.map((i) => [i.id, parsed.links.filter((l) => l.issueId === i.id)]));
  const challengesByEv = new Map(parsed.evs.map((e) => [e.id, parsed.challenges.filter((c) => c.evId === e.id)]));

  // 证据分析.md
  const md = [];
  md.push(`# ${parsed.caseName}｜证据分析`);
  md.push("");
  md.push(`> 立场：${parsed.side}｜待证事实 ${parsed.issues.length} 项｜证据 ${parsed.evs.length} 组`);
  md.push("");

  md.push("## 一、举证责任分配");
  md.push("");
  for (const issue of parsed.issues) {
    const burden = parsed.burdens.find((b) => b.issueId === issue.id);
    md.push(`- ${issue.id}：${issue.text}`);
    md.push(`  - 举证责任：${burden ? burden.text : "（缺登记）"}`);
  }
  md.push("");

  md.push("## 二、待证事实-证据矩阵");
  md.push("");
  md.push("| 待证事实 | 关联证据 | 证明目的 / 关联性说明 |");
  md.push("|---|---|---|");
  for (const issue of parsed.issues) {
    const links = linksByIssue.get(issue.id) ?? [];
    if (links.length === 0) {
      md.push(`| ${issue.id} ${issue.text} | （无证据关联，见缺口清单） | — |`);
      continue;
    }
    for (const link of links) {
      const ev = parsed.evs.find((e) => e.id === link.evId);
      md.push(`| ${issue.id} ${issue.text} | ${link.evId} ${ev ? ev.name : ""} | ${link.note} |`);
    }
  }
  md.push("");

  md.push("## 三、三性评估表");
  md.push("");
  md.push("| 证据 | 类型 | 来源 / 持有人 | 真实性 | 合法性 | 关联性 | 证明目的 |");
  md.push("|---|---|---|---|---|---|---|");
  for (const ev of parsed.evs) {
    const tris = trisByEv.get(ev.id) ?? [];
    md.push(
      `| ${ev.id} ${ev.name} | ${ev.type} | ${ev.holder} | ${triSummary(tris, "真实性")} | ${triSummary(tris, "合法性")} | ${triSummary(tris, "关联性")} | ${ev.purpose} |`,
    );
  }
  md.push("");

  md.push("## 四、证据链");
  md.push("");
  for (const issue of parsed.issues) {
    md.push(`### ${issue.id} ${issue.text}`);
    md.push("");
    const chains = parsed.chains.filter((c) => c.issueId === issue.id);
    if (chains.length) {
      for (const chain of chains) md.push(`- ${chain.text}`);
    } else {
      md.push("- （本项待证事实未登记证据链说明，见缺口清单）");
    }
    md.push("");
  }

  md.push("## 五、证据缺口与补强建议");
  md.push("");
  const gaps = parsed.gaps;
  if (gaps.length === 0) {
    md.push("- 未登记证据缺口。");
  } else {
    md.push("| 待证事实 | 证据缺口 | 补强建议 |");
    md.push("|---|---|---|");
    for (const gap of gaps) {
      const issue = parsed.issues.find((i) => i.id === gap.issueId);
      md.push(`| ${gap.issueId} ${issue ? issue.text : ""} | ${gap.gap} | ${gap.suggestion} |`);
    }
  }
  md.push("");

  md.push("## 六、来源与核验状态");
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

  // 质证提纲.md
  const outline = [];
  outline.push(`# ${parsed.caseName}｜质证提纲`);
  outline.push("");
  outline.push(`> 立场：${parsed.side}｜证据 ${parsed.evs.length} 组｜已登记质证要点 ${parsed.challenges.length} 条`);
  outline.push("");

  if (parsed.challenges.length === 0) {
    outline.push("## 提示");
    outline.push("");
    outline.push("本工作件未登记 `\\challenge{}` 质证要点。如进入对抗程序，应针对对方提交的证据逐项补充真实性、合法性、关联性意见：先认可或质疑真实性，再审查合法性与取得方式，最后说明关联性与证明力大小，避免仅作「三性不认可」的笼统表态。");
    outline.push("");
  } else {
    outline.push("## 对方可能质证点与我方回应");
    outline.push("");
    for (const ev of parsed.evs) {
      const challenges = challengesByEv.get(ev.id) ?? [];
      if (challenges.length === 0) continue;
      outline.push(`### ${ev.id} ${ev.name}（${ev.type}）`);
      outline.push("");
      for (const c of challenges) {
        outline.push(`- 对方可能质证点：${c.challenge}`);
        outline.push(`- 我方回应：${c.response}`);
      }
      outline.push("");
    }
  }

  // 被争议证据汇总（弱 / 存疑）
  const disputed = parsed.evs.filter((ev) =>
    (trisByEv.get(ev.id) ?? []).some((t) => DISPUTED_VALUES.has(t.value)),
  );
  if (disputed.length) {
    outline.push("## 三性存疑或偏弱的证据");
    outline.push("");
    for (const ev of disputed) {
      const tris = trisByEv.get(ev.id) ?? [];
      const parts = tris.map((t) => `${t.triName}：${t.value}${t.note ? `（${t.note}）` : ""}`);
      outline.push(`- ${ev.id} ${ev.name}：${parts.join("；")}`);
    }
    outline.push("");
  }

  const json = {
    caseName: parsed.caseName,
    side: parsed.side,
    issues: parsed.issues,
    burdens: parsed.burdens,
    evs: parsed.evs,
    links: parsed.links,
    tris: parsed.tris,
    challenges: parsed.challenges,
    chains: parsed.chains,
    gaps: parsed.gaps,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { analysisMd: md.join("\n"), outlineMd: outline.join("\n"), json };
}
