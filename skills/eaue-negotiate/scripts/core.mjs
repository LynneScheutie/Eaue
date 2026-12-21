// eaue-negotiate 核心解析、硬门槛校验与交付渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const PARTIES = new Set(["我方", "对方"]);
export const CREDIBILITIES = new Set(["高", "中", "低"]);
export const FLEXIBILITIES = new Set(["高", "中", "低"]);
export const PHASES = ["开场", "试探", "报价", "交换", "收尾"];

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

// ---------- 来源台账 ----------

export function parseSources(raw) {
  const records = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed.split("|").slice(1, -1).map((x) => x.trim());
    if (cells[0] === "id" || cells[0].includes("---")) continue;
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

// ---------- 命令解析 ----------

function rowsNoId(raw, name, arity) {
  const args = Array.from({ length: arity }, () => "([^{}]*)");
  const re = new RegExp(`\\\\${name}\\s*\\{${args.join("}\\s*{")}\\}`, "g");
  const out = [];
  for (const m of raw.matchAll(re)) out.push(m.slice(1).map((x) => x.trim()));
  return out;
}

const CITE_RE = /\[S(\d+)@([^\]]*)\]/g;

function extractCitations(text) {
  const cites = [];
  for (const m of text.matchAll(CITE_RE)) {
    cites.push({ id: `S${m[1]}`, locator: m[2].trim() });
  }
  return cites;
}

function readText(path, missingHint) {
  try {
    return readFileSync(path, "utf8").replace(/^\uFEFF/u, "");
  } catch {
    throw new Error(missingHint);
  }
}

// ---------- 域逻辑纯函数（供测试直接调用） ----------

export function checkContinuous(ids, prefix, label) {
  const nums = ids.map((x) => Number(x.slice(prefix.length))).sort((a, b) => a - b);
  nums.forEach((n, i) => {
    if (n !== i + 1) {
      throw new Error(`${label} 编号不连续：期望 ${prefix}${i + 1}，实际 ${prefix}${n}`);
    }
  });
}

export function coversPhases(lines) {
  const present = new Set(lines.map((l) => l.phase));
  return PHASES.every((p) => present.has(p));
}

export function validateImportance(value, label) {
  if (!/^\d$/.test(value) || Number(value) < 1 || Number(value) > 5) {
    throw new Error(`${label} 重要性须为 1–5 的整数，实际：${value}`);
  }
  return Number(value);
}

// ---------- 主解析与校验 ----------

export function parseNegotiation(raw) {
  const warnings = [];

  const caseName = rowsNoId(raw, "case", 1).at(0)?.[0] ?? "";
  const goal = rowsNoId(raw, "goal", 1).at(0)?.[0] ?? "";
  const context = rowsNoId(raw, "context", 1).at(0)?.[0] ?? "";
  const zopa = rowsNoId(raw, "zopa", 1).at(0)?.[0] ?? "";
  const anchorRows = rowsNoId(raw, "anchor", 2);
  const ethicsRows = rowsNoId(raw, "ethics", 1).map(([text]) => text).filter(Boolean);

  if (!caseName) throw new Error("negotiation.md 缺少 \\case{}（争议名称）");
  if (!goal) throw new Error("negotiation.md 缺少 \\goal{}（我方目标）");
  if (!zopa) throw new Error("negotiation.md 缺少 \\zopa{}（ZOPA 区间估计与理由）");
  if (!anchorRows.length) throw new Error("negotiation.md 缺少 \\anchor{}（我方开价或立场与理由）");
  const [anchorPosition, anchorReason] = anchorRows[0];
  if (!anchorPosition || !anchorReason) throw new Error("\\anchor{} 立场与理由均不得为空");
  if (!ethicsRows.length) throw new Error("negotiation.md 缺少 \\ethics{}（伦理提示）");

  // 利益地图
  const interests = [];
  const intRe = /\\int\s*\{(我方|对方)\}\s*\{(I\d+)\}\s*\{([^{}]*)\}\s*\{(\d)\}\s*\{(高|中|低)\}/g;
  for (const m of raw.matchAll(intRe)) {
    const [party, id, text, importance, flexibility] = [m[1], m[2], m[3].trim(), m[4], m[5]];
    if (!PARTIES.has(party)) throw new Error(`\\int 立场非法：${party}（${id}），只能是 我方/对方`);
    const value = validateImportance(importance, `利益 ${id}`);
    if (!FLEXIBILITIES.has(flexibility)) {
      throw new Error(`利益 ${id} 可让步性非法：${flexibility}，只能是 高/中/低`);
    }
    if (!text) throw new Error(`利益 ${id} 内容不得为空`);
    interests.push({ id, party, text, importance: value, flexibility });
  }
  if (!interests.length) throw new Error("negotiation.md 至少需要一条 \\int{} 利益");
  const ourInterests = interests.filter((i) => i.party === "我方");
  const theirInterests = interests.filter((i) => i.party === "对方");
  if (!ourInterests.length) throw new Error("我方利益至少一条（\\int{我方}…）");
  if (!theirInterests.length) throw new Error("对方利益至少一条（\\int{对方}…）");
  checkContinuous(interests.map((i) => i.id), "I", "利益编号");

  // BATNA
  const batnas = [];
  const batnaRe = /\\batna\s*\{(我方|对方)\}\s*\{([^{}]*)\}\s*\{(高|中|低)\}\s*\{([^{}]*)\}/g;
  for (const m of raw.matchAll(batnaRe)) {
    const [party, plan, credibility, improvement] = [m[1], m[2].trim(), m[3], m[4].trim()];
    if (!PARTIES.has(party)) throw new Error(`\\batna 立场非法：${party}，只能是 我方/对方`);
    if (!CREDIBILITIES.has(credibility)) {
      throw new Error(`\\batna 可信度非法：${credibility}，只能是 高/中/低`);
    }
    if (!plan || !improvement) throw new Error(`\\batna（${party}）方案与改善措施四字段均不得为空`);
    batnas.push({ party, plan, credibility, improvement });
  }
  const ourBatna = batnas.filter((b) => b.party === "我方");
  const theirBatna = batnas.filter((b) => b.party === "对方");
  if (!ourBatna.length) throw new Error("我方 BATNA 至少一条（\\batna{我方}…）");
  if (!theirBatna.length) throw new Error("对方 BATNA 至少一条（\\batna{对方}…）");

  // 方案包
  const options = [];
  const optionRe = /\\option\s*\{(N\d+)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g;
  for (const m of raw.matchAll(optionRe)) {
    const [id, plan, cost, value, condition] = [m[1], m[2].trim(), m[3].trim(), m[4].trim(), m[5].trim()];
    if (!plan || !cost || !value || !condition) {
      throw new Error(`方案包 ${id} 的方案、我方成本、对方价值、附带条件均不得为空`);
    }
    options.push({ id, plan, cost, value, condition });
  }
  if (options.length < 2) throw new Error(`方案包 \\option 至少 2 个，实际 ${options.length}`);
  checkContinuous(options.map((o) => o.id), "N", "方案包编号");

  // 让步阶梯
  const steps = [];
  const stepRe = /\\step\s*\{(C\d+)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g;
  for (const m of raw.matchAll(stepRe)) {
    const [id, step, exchange] = [m[1], m[2].trim(), m[3].trim()];
    if (!step || !exchange) throw new Error(`让步阶梯 ${id} 阶梯内容与换取条件均不得为空`);
    steps.push({ id, step, exchange });
  }
  if (steps.length < 2) throw new Error(`让步阶梯 \\step 至少 2 条，实际 ${steps.length}`);
  checkContinuous(steps.map((s) => s.id), "C", "让步阶梯编号");

  // 底线条款
  const redlines = [];
  const redlineRe = /\\redline\s*\{(L\d+)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g;
  for (const m of raw.matchAll(redlineRe)) {
    const [id, clause, reason] = [m[1], m[2].trim(), m[3].trim()];
    if (!clause || !reason) throw new Error(`底线条款 ${id} 条款内容与不可让理由均不得为空`);
    redlines.push({ id, clause, reason });
  }
  if (redlines.length < 1) throw new Error("底线条款 \\redline 至少 1 条");
  checkContinuous(redlines.map((r) => r.id), "L", "底线条款编号");

  // 谈判剧本
  const lines = [];
  const lineRe = /\\line\s*\{(S\d+)\}\s*\{(开场|试探|报价|交换|收尾)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g;
  for (const m of raw.matchAll(lineRe)) {
    const [id, phase, script, purpose] = [m[1], m[2], m[3].trim(), m[4].trim()];
    if (!script || !purpose) throw new Error(`剧本台词 ${id} 台词要点与目的均不得为空`);
    lines.push({ id, phase, script, purpose });
  }
  if (lines.length < 5) throw new Error(`谈判剧本 \\line 至少 5 条，实际 ${lines.length}`);
  checkContinuous(lines.map((l) => l.id), "S", "剧本台词编号");
  if (!coversPhases(lines)) {
    const missing = PHASES.filter((p) => !lines.some((l) => l.phase === p));
    throw new Error(`谈判剧本未覆盖阶段：${missing.join("、")}；五个阶段各至少一条`);
  }

  // 破裂风险
  const risks = [];
  const riskRe = /\\risk\s*\{(R\d+)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g;
  for (const m of raw.matchAll(riskRe)) {
    const [id, risk, response] = [m[1], m[2].trim(), m[3].trim()];
    if (!risk || !response) throw new Error(`风险 ${id} 风险描述与应对均不得为空`);
    risks.push({ id, risk, response });
  }
  if (risks.length < 1) throw new Error("破裂风险 \\risk 至少 1 条");
  checkContinuous(risks.map((r) => r.id), "R", "风险编号");

  return {
    caseName,
    goal,
    context,
    zopa,
    anchor: { position: anchorPosition, reason: anchorReason },
    interests,
    batnas,
    options,
    steps,
    redlines,
    lines,
    risks,
    ethics: ethicsRows,
    warnings,
  };
}

export function compileTask(dir) {
  const negotiationPath = join(dir, "negotiation.md");
  const sourcesPath = join(dir, "sources.md");
  const raw = readText(negotiationPath, "缺少 negotiation.md：请按 references/format.md 起草谈判工作件");
  const sourcesRaw = readText(sourcesPath, "缺少 sources.md：请按统一十列格式登记来源台账");
  const sources = parseSources(sourcesRaw);

  const result = parseNegotiation(raw);

  // 依据标记校验
  const citations = extractCitations(raw);
  for (const cite of citations) {
    const record = sources.get(cite.id);
    if (!record) throw new Error(`依据标记 [${cite.id}@${cite.locator}] 在 sources.md 中不存在`);
    if (record.status === "not_found") {
      throw new Error(`来源 ${cite.id} 状态为 not_found，不得在正文充当依据`);
    }
    if (record.status === "unverified") {
      result.warnings.push(`来源 ${cite.id}（${record.title || "未题名"}）为 unverified，正式引用前需核对原文`);
    }
  }

  result.citations = citations;
  result.sources = [...sources.values()];
  return result;
}

// ---------- 交付渲染 ----------

function citeLabel(cite) {
  return `[${cite.id}@${cite.locator}]`;
}

export function renderPlan(result) {
  const lines = [];
  lines.push("# 谈判方案");
  lines.push("");
  lines.push(`> 争议：${result.caseName}${result.context ? `｜程序背景：${result.context}` : ""}`);
  lines.push("");

  lines.push("## 一、争议与目标");
  lines.push("");
  lines.push(`- 我方目标：${result.goal}`);
  lines.push("");

  lines.push("## 二、利益地图");
  lines.push("");
  lines.push("| 立场 | 编号 | 利益或需求 | 重要性 | 可让步性 |");
  lines.push("|---|---|---|---|---|");
  for (const it of result.interests) {
    lines.push(`| ${it.party} | ${it.id} | ${it.text} | ${it.importance}/5 | ${it.flexibility} |`);
  }
  lines.push("");

  lines.push("## 三、BATNA / WATNA 评估");
  lines.push("");
  for (const b of result.batnas) {
    lines.push(`### ${b.party}`);
    lines.push("");
    lines.push(`- 最佳替代方案（BATNA）：${b.plan}`);
    lines.push(`- 可信度：${b.credibility}`);
    lines.push(`- 改善措施：${b.improvement}`);
    lines.push("");
  }
  lines.push("WATNA（最差替代境地）：谈不成且替代方案落空后可能落入的处境，结合底线条款一并评估；底线即对应不可接受的最差结果。");
  lines.push("");

  lines.push("## 四、ZOPA 区间估计");
  lines.push("");
  lines.push(result.zopa);
  lines.push("");

  lines.push("## 五、方案包对比");
  lines.push("");
  lines.push("| 编号 | 方案包 | 我方成本 | 对方价值 | 附带条件 |");
  lines.push("|---|---|---|---|---|");
  for (const o of result.options) {
    lines.push(`| ${o.id} | ${o.plan} | ${o.cost} | ${o.value} | ${o.condition} |`);
  }
  lines.push("");

  lines.push("## 六、开价与让步阶梯");
  lines.push("");
  lines.push(`- 开价立场：${result.anchor.position}`);
  lines.push(`- 立场理由：${result.anchor.reason}`);
  lines.push("");
  lines.push("让步阶梯（由少到多，每步换取对价）：");
  lines.push("");
  lines.push("| 编号 | 让步内容 | 换取条件 |");
  lines.push("|---|---|---|");
  for (const s of result.steps) {
    lines.push(`| ${s.id} | ${s.step} | ${s.exchange} |`);
  }
  lines.push("");

  lines.push("## 七、底线条款");
  lines.push("");
  for (const r of result.redlines) {
    lines.push(`- ${r.id} ${r.clause}：不可让理由——${r.reason}`);
  }
  lines.push("");

  lines.push("## 八、分阶段谈判剧本");
  lines.push("");
  for (const phase of PHASES) {
    const phaseLines = result.lines.filter((l) => l.phase === phase);
    if (!phaseLines.length) continue;
    lines.push(`### ${phase}`);
    lines.push("");
    for (const l of phaseLines) {
      lines.push(`- ${l.id} 台词要点：${l.script}`);
      lines.push(`  - 目的：${l.purpose}`);
    }
    lines.push("");
  }

  lines.push("## 九、破裂风险与应对");
  lines.push("");
  for (const r of result.risks) {
    lines.push(`- ${r.id} 风险：${r.risk}`);
    lines.push(`  - 应对：${r.response}`);
  }
  lines.push("");

  lines.push("## 十、伦理提示");
  lines.push("");
  for (const e of result.ethics) lines.push(`- ${e}`);
  lines.push("");

  lines.push("## 核验状态");
  lines.push("");
  if (!result.warnings.length) {
    lines.push("引用来源均已核验（verified）。");
  } else {
    for (const w of result.warnings) lines.push(`- ${w}`);
  }
  lines.push("");

  lines.push("## 参考来源");
  lines.push("");
  for (const rec of result.sources) {
    const loc = rec.locator ? `（${rec.locator}）` : "";
    lines.push(`- [${rec.id}] ${rec.title}${loc}｜${rec.creator || ""}｜${rec.date || ""}｜${rec.container || ""}｜状态：${rec.status}${rec.note ? `｜备注：${rec.note}` : ""}`);
  }
  lines.push("");
  return lines.join("\n");
}
