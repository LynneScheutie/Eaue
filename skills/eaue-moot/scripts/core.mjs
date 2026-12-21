// eaue-moot 核心解析、硬门槛校验与交付渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const SIDES = new Set(["原告", "被告", "控方", "辩方"]);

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

function parseSources(raw) {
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

// 解析 \cmd{ID}{arg}...；返回数组，首项为编号，其后为各参数（均已去首尾空白）。
function rows(raw, name, arity) {
  const args = Array.from({ length: arity }, () => "([^{}]*)");
  const re = new RegExp(`\\\\${name}\\s*\\{([A-Z]\\d+)\\}\\s*\\{${args.join("}\\s*{")}\\}`, "g");
  const out = [];
  for (const m of raw.matchAll(re)) out.push(m.slice(1).map((x) => x.trim()));
  return out;
}

// 无编号命令（如 \card{问}{答}）。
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

// ---------- 主解析与校验 ----------

export function compileTask(dir) {
  const packPath = join(dir, "pack.md");
  const sourcesPath = join(dir, "sources.md");
  const packRaw = readText(packPath, "缺少 pack.md：请按 references/format.md 起草模拟法庭工作件");
  const sourcesRaw = readText(sourcesPath, "缺少 sources.md：请按统一十列格式登记来源台账");
  const sources = parseSources(sourcesRaw);

  const warnings = [];

  // 元信息（各一条，无编号）
  const caseName = rowsNoId(packRaw, "case", 1).at(0)?.[0] ?? "";
  const side = rowsNoId(packRaw, "side", 1).at(0)?.[0] ?? "";
  const theme = rowsNoId(packRaw, "theme", 1).at(0)?.[0] ?? "";
  const closing = rowsNoId(packRaw, "closing", 1).at(0)?.[0] ?? "";

  if (!caseName) throw new Error("pack.md 缺少 \\case{}（案件名称或案情概述）");
  if (!side) throw new Error("pack.md 缺少 \\side{}（代表立场：原告/被告/控方/辩方）");
  if (!SIDES.has(side)) throw new Error(`立场 ${side} 非法：只能是 原告/被告/控方/辩方`);
  if (!theme) throw new Error("pack.md 缺少 \\theme{}（一句话核心主张）");
  if (!closing) throw new Error("pack.md 缺少 \\closing{}（结案陈词要点）");

  // 争点
  const issues = rows(packRaw, "issue", 1).map(([id, text]) => ({ id, text }));
  if (!issues.length) throw new Error("pack.md 至少需要一个 \\issue{I1}{争点}");
  const issueIds = new Set(issues.map((i) => i.id));

  // 主张
  const claimRows = rows(packRaw, "claim", 3).map(([id, claim, basis, conclusion]) => ({
    id, claim, basis, conclusion,
  }));
  if (!claimRows.length) throw new Error("pack.md 至少需要一个 \\claim{C1}{主张}{依据}{结论}");
  const claimIds = new Set(claimRows.map((c) => c.id));

  // 法律依据（可挂位置标记）
  const basisRows = [];
  {
    const re = /\\basis\s*\{(C\d+)\}\s*\{([^{}]*)\}((?:\[[^\]]*\])*)/g;
    for (const m of packRaw.matchAll(re)) {
      basisRows.push({ claimId: m[1], text: m[2].trim(), citations: extractCitations(m[3]) });
    }
  }

  // 待证事实 / 对方自认
  const proofRows = rows(packRaw, "proof", 2).map(([claimId, evidenceId, fact]) => ({
    claimId, evidenceId, fact,
  }));
  const admitRows = rows(packRaw, "admit", 1).map(([claimId, fact]) => ({
    claimId, fact,
  }));

  // 证据
  const evidenceRows = rows(packRaw, "evidence", 2).map(([id, name, purpose]) => ({
    id, name, purpose,
  }));
  const evidenceIds = new Set(evidenceRows.map((e) => e.id));

  // 质证意见
  const examineRows = rows(packRaw, "examine", 2).map(([evidenceId, challenge, response]) => ({
    evidenceId, challenge, response,
  }));

  // 论证
  const argumentRows = rows(packRaw, "argument", 4).map(([id, claimId, major, minor, conclusion]) => ({
    id, claimId, major, minor, conclusion,
  }));

  // 反驳
  const rebuttalRows = rows(packRaw, "rebuttal", 2).map(([argumentId, counter, reply]) => ({
    argumentId, counter, reply,
  }));

  // 法官提问
  const benchRows = rows(packRaw, "bench", 2).map(([id, question, response]) => ({
    id, question, response,
  }));

  // 卡片
  const cards = rowsNoId(packRaw, "card", 2).map(([front, back]) => ({ front, back }));

  // 交叉引用校验
  for (const b of basisRows) {
    if (!claimIds.has(b.claimId)) throw new Error(`\\basis 引用了不存在的主张 ${b.claimId}`);
  }
  for (const p of proofRows) {
    if (!claimIds.has(p.claimId)) throw new Error(`\\proof 引用了不存在的主张 ${p.claimId}`);
    if (!evidenceIds.has(p.evidenceId)) {
      throw new Error(`\\proof ${p.claimId} 引用了不存在的证据 ${p.evidenceId}`);
    }
  }
  for (const a of admitRows) {
    if (!claimIds.has(a.claimId)) throw new Error(`\\admit 引用了不存在的主张 ${a.claimId}`);
  }
  for (const x of examineRows) {
    if (!evidenceIds.has(x.evidenceId)) {
      throw new Error(`\\examine 引用了不存在的证据 ${x.evidenceId}`);
    }
  }
  for (const arg of argumentRows) {
    if (!claimIds.has(arg.claimId)) {
      throw new Error(`\\argument ${arg.id} 引用了不存在的主张 ${arg.claimId}`);
    }
  }
  for (const r of rebuttalRows) {
    if (!argumentRows.some((a) => a.id === r.argumentId)) {
      throw new Error(`\\rebuttal 引用了不存在的论证 ${r.argumentId}`);
    }
  }

  // 每个主张：依据 + 待证事实（或自认）；且至少被一个论证支撑
  for (const c of claimRows) {
    const bases = basisRows.filter((b) => b.claimId === c.id);
    const proofs = proofRows.filter((p) => p.claimId === c.id);
    const admits = admitRows.filter((a) => a.claimId === c.id);
    if (!bases.length) throw new Error(`主张 ${c.id} 缺少 \\basis{} 法律依据`);
    if (!proofs.length && !admits.length) {
      throw new Error(`主张 ${c.id} 缺少 \\proof{} 待证事实（或 \\admit{} 对方自认）`);
    }
    if (!argumentRows.some((a) => a.claimId === c.id)) {
      throw new Error(`主张 ${c.id} 至少需要一个 \\argument{} 论证支撑`);
    }
  }

  if (rebuttalRows.length < 2) {
    throw new Error(`\\rebuttal 反驳要点至少 2 条，实际 ${rebuttalRows.length}`);
  }
  if (benchRows.length < 3) {
    throw new Error(`\\bench 法官提问至少 3 条，实际 ${benchRows.length}`);
  }

  // 争点覆盖：争点编号出现在主张或论证的文本中即视为被覆盖
  const covered = new Set();
  for (const c of claimRows) {
    for (const token of `${c.claim} ${c.basis} ${c.conclusion}`.matchAll(/I\d+/g)) covered.add(token[0]);
  }
  for (const a of argumentRows) {
    for (const token of `${a.major} ${a.minor} ${a.conclusion}`.matchAll(/I\d+/g)) covered.add(token[0]);
  }
  for (const issue of issues) {
    if (!covered.has(issue.id)) {
      throw new Error(`争点 ${issue.id} 未被任何主张或论证覆盖：请在 \\claim 或 \\argument 文本中标注争点编号`);
    }
  }

  // 依据标记校验
  const citations = [];
  for (const b of basisRows) {
    for (const cite of b.citations) citations.push(cite);
  }
  // 正文中出现的其余位置标记（论证、质证、主张等）一并校验
  for (const cite of extractCitations(packRaw)) {
    if (!citations.some((c) => c.id === cite.id && c.locator === cite.locator)) citations.push(cite);
  }
  for (const cite of citations) {
    const record = sources.get(cite.id);
    if (!record) throw new Error(`依据标记 [${cite.id}@${cite.locator}] 在 sources.md 中不存在`);
    if (record.status === "not_found") {
      throw new Error(`来源 ${cite.id} 状态为 not_found，不得在正文充当依据`);
    }
    if (record.status === "unverified") {
      warnings.push(`来源 ${cite.id}（${record.title || "未题名"}）为 unverified，正式引用前需核对原文`);
    }
  }

  // 卡片校验
  if (cards.length < 4) throw new Error(`学习卡片 \\card 至少 4 张，实际 ${cards.length}`);
  for (const card of cards) {
    if (!card.front || !card.back) throw new Error("\\card 问答两栏均不得为空");
    if (/[\t\n]/.test(card.front) || /[\t\n]/.test(card.back)) {
      throw new Error("卡片内容不得包含 Tab 或换行");
    }
  }

  // 组装结构化结果
  const claims = claimRows.map((c) => ({
    ...c,
    bases: basisRows.filter((b) => b.claimId === c.id),
    proofs: proofRows.filter((p) => p.claimId === c.id),
    admits: admitRows.filter((a) => a.claimId === c.id),
  }));
  const evidences = evidenceRows.map((e) => ({
    ...e,
    examines: examineRows.filter((x) => x.evidenceId === e.id),
  }));
  const arguments_ = argumentRows.map((a) => ({
    ...a,
    rebuttals: rebuttalRows.filter((r) => r.argumentId === a.id),
  }));

  return {
    caseName,
    side,
    theme,
    closing,
    issues,
    claims,
    evidences,
    arguments: arguments_,
    bench: benchRows,
    cards,
    citations,
    sources: [...sources.values()],
    warnings,
  };
}

// ---------- 交付渲染 ----------

function citeLabel(cite) {
  return `[${cite.id}@${cite.locator}]`;
}

export function renderOutline(result) {
  const lines = [];
  lines.push(`# 模拟法庭庭审提纲`);
  lines.push("");
  lines.push(`> 立场：${result.side}｜案由：${result.caseName}`);
  lines.push("");
  lines.push("## 一、核心主张");
  lines.push("");
  lines.push(result.theme);
  lines.push("");
  lines.push("## 二、争点");
  lines.push("");
  for (const issue of result.issues) {
    lines.push(`- ${issue.id}：${issue.text}`);
  }
  lines.push("");
  lines.push("## 三、主张、法律依据与证据质证");
  lines.push("");
  for (const claim of result.claims) {
    lines.push(`### ${claim.id} ${claim.claim}`);
    lines.push("");
    lines.push(`- 请求权基础/罪名：${claim.basis}`);
    lines.push(`- 效力/结论：${claim.conclusion}`);
    for (const base of claim.bases) {
      const cites = base.citations.map(citeLabel).join("");
      lines.push(`- 法律依据：${base.text}${cites}`);
    }
    for (const admit of claim.admits) {
      lines.push(`- 对方自认：${admit.fact}`);
    }
    for (const proof of claim.proofs) {
      const ev = result.evidences.find((e) => e.id === proof.evidenceId);
      lines.push(`- 待证事实：${proof.fact}`);
      if (ev) {
        lines.push(`  - 证据 ${ev.id}：${ev.name}（证明目的：${ev.purpose}）`);
        for (const ex of ev.examines) {
          lines.push(`    - 对方可能质证：${ex.challenge}`);
          lines.push(`    - 我方回应：${ex.response}`);
        }
      }
    }
    lines.push("");
  }
  lines.push("## 四、论证框架（三段论）");
  lines.push("");
  for (const arg of result.arguments) {
    lines.push(`### ${arg.id}（对应 ${arg.claimId}）`);
    lines.push("");
    lines.push(`- 大前提：${arg.major}`);
    lines.push(`- 小前提：${arg.minor}`);
    lines.push(`- 结论：${arg.conclusion}`);
    lines.push("");
  }
  lines.push("## 五、反驳要点");
  lines.push("");
  for (const arg of result.arguments) {
    if (!arg.rebuttals.length) continue;
    lines.push(`### 针对 ${arg.id}`);
    lines.push("");
    for (const r of arg.rebuttals) {
      lines.push(`- 对方最有力反驳：${r.counter}`);
      lines.push(`- 我方再反驳：${r.reply}`);
    }
    lines.push("");
  }
  lines.push("## 六、结案陈词要点");
  lines.push("");
  lines.push(result.closing);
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

export function renderBench(result) {
  const lines = [];
  lines.push("# 法官问答训练");
  lines.push("");
  lines.push(`> 立场：${result.side}｜案由：${result.caseName}`);
  lines.push("");
  for (const bench of result.bench) {
    lines.push(`## ${bench.id} 问：${bench.question}`);
    lines.push("");
    lines.push(`回应要点：${bench.response}`);
    lines.push("");
  }
  return lines.join("\n");
}

export function renderTsv(result) {
  const tags = `eaue-moot ${result.caseName}`.slice(0, 120);
  const rows = ["#separator:tab", "#html:false", "#columns:Front\tBack\tTags"];
  for (const card of result.cards) {
    rows.push(`${card.front}\t${card.back}\t${tags}`);
  }
  return rows.join("\n") + "\n";
}

// ---------- 赛后复盘 ----------

export const REVIEW_DIMENSIONS = ["论点命中", "法律依据", "证据运用", "临场回应", "表达节奏", "时间控制"];

export function reviewLevel(value) {
  if (value <= 2) return "薄弱";
  if (value === 3) return "中等";
  return "良好";
}

export function parseReview(raw) {
  const sessions = new Map();
  let currentId = null;

  for (const m of raw.matchAll(/\\session\s*\{(R\d+)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)) {
    currentId = m[1];
    sessions.set(currentId, { id: currentId, date: m[2].trim(), role: m[3].trim(), scores: new Map(), nexts: [] });
  }
  if (!sessions.size) throw new Error("review.md 缺少 \\session{R1}{日期}{角色}");

  for (const m of raw.matchAll(/\\score\s*\{([^{}]*)\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)) {
    const dim = m[1].trim();
    const value = m[2].trim();
    const comment = m[3].trim();
    if (!currentId) throw new Error("\\score 须写在 \\session 场次之内");
    const session = sessions.get(currentId);
    if (!REVIEW_DIMENSIONS.includes(dim)) {
      throw new Error(`复盘维度非法：${dim}；只能是 ${REVIEW_DIMENSIONS.join("、")}`);
    }
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 5) {
      throw new Error(`维度 ${dim} 分值须为 1–5 的整数，实际：${value}`);
    }
    if (session.scores.has(dim)) throw new Error(`场次 ${session.id} 维度 ${dim} 重复打分`);
    session.scores.set(dim, { value: Number(value), comment });
  }

  for (const m of raw.matchAll(/\\next\s*\{([^{}]*)\}/g)) {
    if (!currentId) throw new Error("\\next 须写在 \\session 场次之内");
    sessions.get(currentId).nexts.push(m[1].trim());
  }

  for (const session of sessions.values()) {
    const missing = REVIEW_DIMENSIONS.filter((dim) => !session.scores.has(dim));
    if (missing.length) {
      throw new Error(`场次 ${session.id} 缺少维度打分：${missing.join("、")}`);
    }
  }
  return [...sessions.values()];
}

export function reviewSummary(session) {
  const total = [...session.scores.values()].reduce((sum, s) => sum + s.value, 0);
  const average = Number((total / REVIEW_DIMENSIONS.length).toFixed(2));
  return { total, max: REVIEW_DIMENSIONS.length * 5, average };
}

export function renderReviewReport(sessions) {
  const lines = [];
  lines.push("# 模拟法庭赛后复盘报告");
  lines.push("");
  for (const session of sessions) {
    const { total, max, average } = reviewSummary(session);
    lines.push(`## 场次 ${session.id}｜${session.date}｜角色：${session.role}`);
    lines.push("");
    lines.push(`### 总分`);
    lines.push("");
    lines.push(`总分：${total}/${max}｜平均：${average}/5`);
    lines.push("");
    lines.push(`### 分项概览（雷达式文字）`);
    lines.push("");
    for (const dim of REVIEW_DIMENSIONS) {
      const score = session.scores.get(dim);
      lines.push(`- ${dim}：${score.value}/5（${reviewLevel(score.value)}）——${score.comment}`);
    }
    lines.push("");
    lines.push(`### 改进清单`);
    lines.push("");
    if (session.nexts.length) {
      session.nexts.forEach((next, i) => lines.push(`${i + 1}. ${next}`));
    } else {
      lines.push("- 本场未登记改进项。");
    }
    lines.push("");
  }
  return lines.join("\n");
}
