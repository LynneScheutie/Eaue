// eaue-search 法律检索：解析、校验与编译的核心逻辑。
// 只用 Node.js 内置模块；不联网；不依赖当前工作目录；不生成任何时间戳内容。
import { readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

export const KIND_VALUES = [
  "statute",
  "judicial_interpretation",
  "case",
  "book",
  "journal",
  "web",
  "report",
  "other",
];

export const STATUS_VALUES = ["verified", "unverified", "not_found"];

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

export class CompileError extends Error {}
export class UsageError extends Error {}

// 读取任务目录中的纯文本工作件；文件缺失属于编译错误（退出 1）。
export function readTaskFile(dir, name) {
  const file = join(dir, name);
  if (!existsSync(file)) {
    throw new CompileError(`缺少工作文件：${name}（请先按 references/format.md 建档）`);
  }
  return readFileSync(file, "utf8").replace(/\r\n/g, "\n");
}

// 解析一行纯文本命令，返回 { cmd, args, citations, raw }。
// 形如：\result{R1}{名称}{S4}[S4@裁判理由]{要点}{相似}{区别}{效力}
export function parseLine(line) {
  const m = line.match(/^\\([a-zA-Z]+)/);
  if (!m) return null;
  const cmd = m[1];
  let rest = line.slice(m.index + m[0].length);
  const args = [];
  const citations = [];
  while (rest.trim().length > 0) {
    rest = rest.trimStart();
    if (rest.startsWith("[")) {
      const end = rest.indexOf("]");
      if (end === -1) throw new CompileError(`引注括号未闭合：${line.trim()}`);
      citations.push(rest.slice(1, end));
      rest = rest.slice(end + 1);
    } else if (rest.startsWith("{")) {
      const end = rest.indexOf("}");
      if (end === -1) throw new CompileError(`字段括号未闭合：${line.trim()}`);
      args.push(rest.slice(1, end));
      rest = rest.slice(end + 1);
    } else {
      throw new CompileError(`命令 ${cmd} 后存在无法识别的内容：${rest.trim()}`);
    }
  }
  return { cmd, args, citations, raw: line };
}

// 把 [S1@第五十七条] 解析为 { id, locator }。
export function parseCitation(token) {
  const m = token.match(/^(S\d+)@(.*)$/);
  if (!m) {
    throw new CompileError(`引注格式应为 [S编号@定位]，实际为：[${token}]`);
  }
  return { id: m[1], locator: m[2].trim() };
}

// 提取全文中所有 [S#@定位] 引注，去重前保留出现顺序。
export function scanCitations(text) {
  const out = [];
  const re = /\[(S\d+)@([^\]]*)\]/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push({ id: m[1], locator: m[2].trim() });
  }
  return out;
}

// 解析 sources.md 统一台账，返回 { rows, byId }。
export function parseLedger(text) {
  const rows = [];
  const byId = new Map();
  let lineNo = 0;
  for (const raw of text.split("\n")) {
    lineNo += 1;
    const line = raw.trim();
    if (!line.startsWith("|")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells[0] === "id" || /^[-:\s|]+$/.test(line)) continue;
    if (!/^S\d+$/.test(cells[0] ?? "")) continue;
    if (cells.length !== LEDGER_COLUMNS.length) {
      throw new CompileError(
        `sources.md 第 ${lineNo} 行：台账应为 ${LEDGER_COLUMNS.length} 列，实际 ${cells.length} 列`,
      );
    }
    const row = Object.fromEntries(LEDGER_COLUMNS.map((k, i) => [k, cells[i]]));
    if (!KIND_VALUES.includes(row.kind)) {
      throw new CompileError(`sources.md 中 ${row.id} 的 kind 非法：${row.kind}（合法值：${KIND_VALUES.join("、")}）`);
    }
    if (!STATUS_VALUES.includes(row.status)) {
      throw new CompileError(`sources.md 中 ${row.id} 的 status 非法：${row.status}（合法值：${STATUS_VALUES.join("、")}）`);
    }
    if (byId.has(row.id)) {
      throw new CompileError(`sources.md 中来源编号重复：${row.id}`);
    }
    byId.set(row.id, row);
    rows.push(row);
  }
  if (rows.length === 0) throw new CompileError("sources.md 中没有可识别的台账记录");
  return { rows, byId };
}

// 解析 log.md 检索运行记录。
export function parseRuns(text) {
  const runs = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("\\")) continue;
    const node = parseLine(line);
    if (!node) continue;
    if (node.cmd !== "run") continue;
    if (node.args.length !== 6) {
      throw new CompileError(`log.md 中 ${node.args[0] ?? "未编号"} 的 \\run 应为 6 个字段：{编号}{平台}{检索式}{日期}{命中概况}{筛选结论}`);
    }
    const [id, platform, query, date, hits, conclusion] = node.args;
    if (!/^R\d+$/.test(id)) throw new CompileError(`log.md 运行编号非法：${id}（应为 R1、R2……）`);
    for (const [label, value] of [
      ["平台", platform],
      ["检索式", query],
      ["日期", date],
      ["命中概况", hits],
      ["筛选结论", conclusion],
    ]) {
      if (!value.trim()) throw new CompileError(`log.md 中 ${id} 的${label}为空`);
    }
    runs.push({ id, platform, query, date, hits, conclusion });
  }
  if (runs.length === 0) throw new CompileError("log.md 中没有 \\run 检索记录");
  return runs;
}

function requireArg(marker, cmd, expected, fieldLabel) {
  if (marker.args.length !== expected) {
    throw new CompileError(`report.md 中 \\${cmd} 应为 ${expected} 个字段（${fieldLabel}），实际 ${marker.args.length} 个`);
  }
}

// 主校验：读三份工作件，返回结构化结果；任何硬门槛不通过都抛 CompileError，且不落盘。
export function compileTask(dir) {
  const reportText = readTaskFile(dir, "report.md");
  const logText = readTaskFile(dir, "log.md");
  const sourceText = readTaskFile(dir, "sources.md");

  const { rows: sources, byId } = parseLedger(sourceText);
  const runs = parseRuns(logText);
  const runIds = new Set(runs.map((r) => r.id));

  const report = { markers: [], results: [] };
  const required = {
    topic: { cmd: "topic", expected: 1, label: "检索主题" },
    question: { cmd: "question", expected: 1, label: "检索问题" },
    scope: { cmd: "scope", expected: 2, label: "检索平台}{检索日期" },
    method: { cmd: "method", expected: 1, label: "检索方法" },
    analysis: { cmd: "analysis", expected: 1, label: "分析" },
    conclusion: { cmd: "conclusion", expected: 1, label: "结论" },
    limits: { cmd: "limits", expected: 1, label: "检索局限" },
  };
  const seen = new Set();

  for (const raw of reportText.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("\\")) continue;
    const node = parseLine(line);
    if (!node) continue;
    report.markers.push(node);

    if (node.cmd === "result") {
      requireArg(node, "result", 7, "运行号}{名称}{来源编号}{裁判要点}{相似点}{区别点}{效力层级}");
      const [runId, name, sourceId, holding, similarity, distinction, force] = node.args;
      if (!/^R\d+$/.test(runId)) throw new CompileError(`report.md 结果 ${name} 的运行号非法：${runId}`);
      if (!runIds.has(runId)) {
        throw new CompileError(`report.md 结果「${name}」引用的检索运行 ${runId} 不存在于 log.md`);
      }
      if (!/^S\d+$/.test(sourceId)) throw new CompileError(`report.md 结果「${name}」的来源编号非法：${sourceId}`);
      if (!byId.has(sourceId)) {
        throw new CompileError(`report.md 结果「${name}」引用的 ${sourceId} 不在 sources.md 台账中`);
      }
      const source = byId.get(sourceId);
      if (source.status === "not_found") {
        throw new CompileError(`report.md 结果「${name}」引用了状态为 not_found 的来源 ${sourceId}，不得当作类案或依据使用`);
      }
      for (const token of node.citations) {
        const c = parseCitation(token);
        if (!byId.has(c.id)) {
          throw new CompileError(`report.md 结果「${name}」的引注 [${token}] 不在台账中`);
        }
        if (byId.get(c.id).status === "not_found") {
          throw new CompileError(`引注 [${token}] 对应来源状态为 not_found，不得作为依据引用`);
        }
      }
      for (const [label, value] of [
        ["名称", name],
        ["裁判要点", holding],
        ["相似点", similarity],
        ["区别点", distinction],
        ["效力层级", force],
      ]) {
        if (!value.trim()) throw new CompileError(`report.md 结果「${name}」的${label}为空`);
      }
      report.results.push({ runId, name, sourceId, holding, similarity, distinction, force, citations: node.citations });
      continue;
    }

    const spec = required[node.cmd];
    if (spec) {
      requireArg(node, node.cmd, spec.expected, spec.label);
      if (!node.args[0].trim()) throw new CompileError(`report.md 中 \\${node.cmd}（${spec.label}）内容为空`);
      seen.add(node.cmd);
    }
  }

  for (const cmd of Object.keys(required)) {
    if (!seen.has(cmd)) throw new CompileError(`report.md 缺少必需命令：\\${cmd}{…}`);
  }

  // 全文引注交叉引用校验：报告与日志中出现的每个 S 号都必须在台账中，且 not_found 不得被引用。
  const allCitations = [...scanCitations(reportText), ...scanCitations(logText)];
  const citedIds = new Set();
  for (const c of allCitations) {
    if (!byId.has(c.id)) throw new CompileError(`正文引注 [${c.id}@${c.locator}] 不在 sources.md 台账中`);
    if (byId.get(c.id).status === "not_found") {
      throw new CompileError(`来源 ${c.id} 状态为 not_found，不得在正文中作为依据引用`);
    }
    citedIds.add(c.id);
  }

  if (report.results.length === 0) {
    throw new CompileError("report.md 至少需要一条 \\result{…} 检索结果");
  }

  // unverified 来源允许引用，但汇总为警告，在交付报告中明确提示。
  const warnings = sources
    .filter((s) => citedIds.has(s.id) && s.status === "unverified")
    .map((s) => `${s.id}（${s.title}）为未核验来源，使用前请回查官方原文`);

  const meta = {};
  for (const node of report.markers) {
    if (node.cmd === "topic") meta.topic = node.args[0];
    if (node.cmd === "question") meta.question = node.args[0];
    if (node.cmd === "scope") meta.scope = { platform: node.args[0], date: node.args[1] };
    if (node.cmd === "method") meta.method = node.args[0];
    if (node.cmd === "analysis") meta.analysis = node.args[0];
    if (node.cmd === "conclusion") meta.conclusion = node.args[0];
    if (node.cmd === "limits") meta.limits = node.args[0];
  }

  return { meta, results: report.results, runs, sources, warnings, citedIds };
}

// 生成交付报告 Markdown；输出内容确定性，不依赖当前时间。
export function renderReport(result) {
  const { meta, results, runs, sources, warnings } = result;
  const lines = [];
  lines.push(`# 类案检索报告：${meta.topic}`);
  lines.push("");
  lines.push(`## 一、检索问题`);
  lines.push(`- 检索主题：${meta.topic}`);
  lines.push(`- 具体问题：${meta.question}`);
  lines.push(`- 检索范围：${meta.scope.platform}；检索日期：${meta.scope.date}`);
  lines.push("");
  lines.push(`## 二、检索方法`);
  lines.push(meta.method);
  lines.push("");
  lines.push(`## 三、检索记录`);
  for (const run of runs) {
    lines.push(`- ${run.id}｜平台：${run.platform}｜检索式：${run.query}｜日期：${run.date}`);
    lines.push(`  - 命中概况：${run.hits}`);
    lines.push(`  - 筛选结论：${run.conclusion}`);
  }
  lines.push("");
  lines.push(`## 四、检索结果`);
  for (const [i, r] of results.entries()) {
    const s = sources.find((x) => x.id === r.sourceId);
    const cite = r.citations.length > 0 ? `[${r.citations.join("][")}]` : `[${r.sourceId}]`;
    lines.push(`### 结果 ${i + 1}：${r.name}`);
    lines.push(`- 来源：${r.sourceId}（${s.title}）${cite}`);
    lines.push(`- 对应检索：${r.runId}`);
    lines.push(`- 裁判要点 / 文献要点：${r.holding}`);
    lines.push(`- 相似点：${r.similarity}`);
    lines.push(`- 区别点：${r.distinction}`);
    lines.push(`- 效力层级：${r.force}`);
    lines.push("");
  }
  lines.push(`## 五、分析`);
  lines.push(meta.analysis);
  lines.push("");
  lines.push(`## 六、结论`);
  lines.push(meta.conclusion);
  lines.push("");
  lines.push(`## 七、检索局限`);
  lines.push(meta.limits);
  lines.push("");
  if (warnings.length > 0) {
    lines.push(`## 八、未核验来源提示`);
    for (const w of warnings) lines.push(`- ${w}`);
    lines.push("");
  }
  lines.push(`## 台账来源`);
  for (const s of sources) {
    lines.push(`- ${s.id}｜${s.kind}｜${s.title}｜${s.status}${s.locator ? `｜定位：${s.locator}` : ""}${s.note ? `｜备注：${s.note}` : ""}`);
  }
  lines.push("");
  return lines.join("\n");
}

// 生成 search.json 的确定性载荷。
export function buildPayload(result) {
  return {
    skill: "eaue-search",
    meta: result.meta,
    results: result.results.map((r) => ({
      runId: r.runId,
      name: r.name,
      sourceId: r.sourceId,
      holding: r.holding,
      similarity: r.similarity,
      distinction: r.distinction,
      force: r.force,
      citations: r.citations,
    })),
    runs: result.runs,
    sources: result.sources,
    warnings: result.warnings,
    stats: {
      resultCount: result.results.length,
      runCount: result.runs.length,
      sourceCount: result.sources.length,
      unverifiedCount: result.sources.filter((s) => s.status === "unverified").length,
    },
  };
}

// 校验任务目录是否可访问；不可访问属于用法错误（退出 2）。
export function assertTaskDir(dir) {
  if (!dir) throw new UsageError("用法：node scripts/compile.mjs <任务目录> [--help]");
  if (!existsSync(dir)) throw new UsageError(`任务目录不存在：${dir}`);
  if (!statSync(dir).isDirectory()) throw new UsageError(`路径不是目录：${dir}`);
}
