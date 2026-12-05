// The ledger replaces sources.json and audit.json with three line-oriented Markdown tables.
// One line per record: no nesting, no indentation, no repeated field names. compile.mjs
// expands them back into the JSON the existing validators already expect.
//
// Fixed columns keep the format unambiguous — no delimiter can collide with a value, and a
// missing field is simply an empty cell.

const SOURCE_COLUMNS = [
  "id", "kind", "authors", "title", "venue", "published", "language", "work", "access", "accessed_on",
  "edition", "translators", "nationality", "volume", "issue", "first_page", "collection", "editors",
  "degree", "pattern", "version", "doi", "url", "local_reference", "file_sha256",
];

const CHECK_COLUMNS = ["source", "provider", "date", "title", "author", "year", "doi", "url"];

const cell = (value) => String(value ?? "").replace(/\|/gu, "\\|").trim();
const split = (line) => line.replace(/^\|/u, "").replace(/\|$/u, "")
  .split(/(?<!\\)\|/u).map((value) => value.replace(/\\\|/gu, "|").trim());
const row = (values) => "| " + values.map(cell).join(" | ") + " |";
const isHeader = (cells) => cells[0] === "id" || cells[0] === "source";

export function renderSources(sources) {
  const lines = [
    "# 来源台账",
    "",
    "一张表一条来源，一张表一条核验记录。空单元格表示该项不适用。",
    "",
    "## 来源",
    "",
    row(SOURCE_COLUMNS),
  ];
  for (const source of sources) lines.push(row(SOURCE_COLUMNS.map((name) => source[name])));
  const checks = sources.flatMap((source) => (source.checks ?? []).map((check) => ({ source: source.id, ...check })));
  if (checks.length) {
    lines.push("", "## 核验记录", "", row(CHECK_COLUMNS));
    for (const check of checks) lines.push(row(CHECK_COLUMNS.map((name) => check[name])));
  }
  return lines.join("\n") + "\n";
}

function readTable(text, path, tables, onRow) {
  let table = null;
  for (const [number, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (line.startsWith("##")) { table = line.replace(/^#+/u, "").trim(); continue; }
    if (!line.startsWith("|")) continue;
    if (!Object.hasOwn(tables, table)) throw new Error(`${path} 第 ${number + 1} 行没有归属的表格，请先写「## 表名」`);
    const columns = tables[table];
    const cells = split(line);
    if (cells.every((value, i) => value === columns[i])) continue;
    if (cells.every((value) => /^:?-{2,}:?$/u.test(value))) continue;
    // Trailing columns may be omitted: an unlisted field is simply absent.
    if (cells.length > columns.length) {
      throw new Error(`${path} 第 ${number + 1} 行有 ${cells.length} 列，${table} 表最多 ${columns.length} 列`);
    }
    onRow(Object.fromEntries(cells.map((value, i) => [columns[i], value])), table, number + 1);
  }
}

export function parseSources(text, path = "sources.md") {
  const sources = new Map();
  const checks = [];
  readTable(text, path, { 来源: SOURCE_COLUMNS, 核验记录: CHECK_COLUMNS }, (record, table, line) => {
    if (table === "来源") {
      if (!record.id) throw new Error(`${path} 第 ${line} 行缺少 S 编号`);
      if (sources.has(record.id)) throw new Error(`${path} 第 ${line} 行的来源编号重复：${record.id}`);
      const source = {};
      for (const name of SOURCE_COLUMNS) if (record[name]) source[name] = record[name];
      sources.set(record.id, source);
      return;
    }
    for (const name of ["source", "provider", "date", "title", "author", "url"]) {
      if (!record[name]) throw new Error(`${path} 第 ${line} 行的核验记录缺少 ${name}`);
    }
    const { source, ...check } = record;
    const entry = {};
    for (const [name, value] of Object.entries(check)) if (value) entry[name] = value;
    checks.push({ source, check: entry });
  });
  if (!sources.size) throw new Error(`${path} 里没有读到任何来源`);
  for (const { source, check } of checks) {
    const owner = sources.get(source);
    if (!owner) throw new Error(`${path} 的核验记录指向不存在的来源 ${source}`);
    (owner.checks ??= []).push(check);
  }
  return [...sources.values()];
}

const PROOF = ["status", "evidence", "finding"];

export function renderAudit(audit) {
  const lines = ["# 核验台账", "", "## 来源核验", "", row(["source", "round", ...PROOF])];
  for (const [id, record] of Object.entries(audit.sources ?? {})) {
    for (const round of ["identity", "edition"]) {
      const proof = record[round];
      if (proof) lines.push(row([id, round, ...PROOF.map((key) => proof[key])]));
    }
  }
  lines.push("", "## 定位核验", "", row(["claim", "source", "locator", "relation", ...PROOF, "outcome", "outcome_source", "outcome_locator"]));
  for (const pinpoint of audit.pinpoints ?? []) {
    lines.push(row([pinpoint.claim, pinpoint.source, pinpoint.locator, pinpoint.relation,
      ...PROOF.map((key) => pinpoint[key]),
      pinpoint.outcome?.result, pinpoint.outcome?.source, pinpoint.outcome?.locator]));
  }
  return lines.join("\n") + "\n";
}

const PINPOINT_COLUMNS = ["claim", "source", "locator", "relation", ...PROOF, "outcome", "outcome_source", "outcome_locator"];

export function parseAudit(text, path = "audit.md") {
  const sources = {};
  const pinpoints = [];
  readTable(text, path, { 来源核验: ["source", "round", ...PROOF], 定位核验: PINPOINT_COLUMNS }, (record, table, line) => {
    if (table === "定位核验") {
      for (const name of ["claim", "source", "locator", "relation", ...PROOF]) {
        if (!record[name]) throw new Error(`${path} 第 ${line} 行的定位核验缺少 ${name}`);
      }
      const entry = Object.fromEntries(["claim", "source", "locator", "relation", ...PROOF].map((key) => [key, record[key]]));
      if (record.outcome) {
        entry.outcome = { result: record.outcome, source: record.outcome_source, locator: record.outcome_locator };
        if (!entry.outcome.source || !entry.outcome.locator) {
          throw new Error(`${path} 第 ${line} 行的 outcome 需要同时填写 outcome_source 和 outcome_locator`);
        }
      }
      pinpoints.push(entry);
      return;
    }
    if (!["identity", "edition"].includes(record.round)) {
      throw new Error(`${path} 第 ${line} 行的 round 须为 identity 或 edition，实际为 ${record.round}`);
    }
    (sources[record.source] ??= {})[record.round] =
      Object.fromEntries(PROOF.map((key) => [key, record[key]]));
  });
  if (!Object.keys(sources).length) throw new Error(`${path} 里没有读到任何来源核验记录`);
  return { sources, pinpoints };
}

export function renderLedger(sources, audit) {
  return { "sources.md": renderSources(sources), "audit.md": renderAudit(audit) };
}
