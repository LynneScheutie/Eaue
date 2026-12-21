import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCitations,
  countChinese,
  detectCycle,
  parseAudit,
  parseLedger,
  parseComment,
  validate,
} from "../scripts/core.mjs";

test("汉字计数只统计 \u4e00-\u9fff，忽略标点、数字与标记", () => {
  assert.equal(countChinese("甲乙丙"), 3);
  assert.equal(countChinese("合同第577条，违约 123 元；[S1@理由]"), 9);
  assert.equal(countChinese(""), 0);
  assert.equal(countChinese("English 汉字"), 2);
});

test("参考文献按首次引用编号，重复引用沿用同一编号", () => {
  const ledger = parseLedger(`## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | case | 判决甲 | 某法院 | 2024-01-01 | 库 | 理由 |  | verified |  |
| S2 | statute | 法条乙 | 全国人大 | 2020-05-28 | 库 | 条号 |  | verified |  |
`);
  const refs = [
    { id: "S1", locator: "理由" },
    { id: "S2", locator: "条号" },
    { id: "S1", locator: "理由" },
  ];
  const { number, entries } = buildCitations(ledger, refs);
  assert.equal(number.get("S1"), 1);
  assert.equal(number.get("S2"), 2);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].n, 1);
  assert.equal(entries[1].n, 2);
});

test("环检测：互为人为前提的论点识别为循环，单向链条无环", () => {
  const cyclic = [
    { id: "C1", pre: ["C2"] },
    { id: "C2", pre: ["C1"] },
  ];
  assert.equal(detectCycle(cyclic).length, 1);

  const acyclic = [
    { id: "C1", pre: [] },
    { id: "C2", pre: ["C1"] },
    { id: "C3", pre: ["C1", "C2"] },
  ];
  assert.equal(detectCycle(acyclic).length, 0);
});

test("台账解析：拒绝非法类型与状态，接受合法行", () => {
  const good = parseLedger(`## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | case | 判决甲 | 某法院 | 2024-01-01 | 库 | 理由 |  | verified |  |
`);
  assert.equal(good.errors.length, 0);
  assert.equal(good.sources.get("S1").kind, "case");

  const bad = parseLedger(`## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S2 | manga | 非法类型 | 某人 | 2024 | 库 | 页 |  | maybe |  |
`);
  assert.ok(bad.errors.some((e) => e.includes("来源类型非法")));
  assert.ok(bad.errors.some((e) => e.includes("核验状态非法")));
});

test("审计解析：拒绝非法轮次取值", () => {
  const good = parseAudit(`## 核验记录

| id | identity | locator | note |
|---|---|---|---|
| S1 | pass | pass | 通过 |
`);
  assert.equal(good.errors.length, 0);

  const bad = parseAudit(`## 核验记录

| id | identity | locator | note |
|---|---|---|---|
| S2 | maybe | pass | 非法身份轮 |
`);
  assert.ok(bad.errors.some((e) => e.includes("identity 轮取值非法")));
});

test("校验：summary 含引注标记、章节缺失、前置论点悬空均报错", () => {
  const ledger = parseLedger(`## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | case | 判决甲 | 某法院 | 2024-01-01 | 库 | 理由 |  | verified |  |
`);
  const audit = parseAudit(`## 核验记录

| id | identity | locator | note |
|---|---|---|---|
| S1 | pass | pass | 通过 |
`);

  const withRef = parseComment(String.raw`\title{评释}
\caseinfo{案号}{法院}{2024-01-01}
\summary{摘要[S1@理由]}
\section{一、案件事实与程序}
\para{事实。}
\section{二、裁判要旨与争点}
\para{争点。}
\section{三、裁判逻辑评析}
\para{评析。}
\section{四、学理争议}
\para{学说。}
\section{五、比较法与类案}
\para{对照。}
\section{六、结论与启示}
\para{结论。}
`);
  const v1 = validate(withRef, ledger, audit);
  assert.ok(v1.errors.some((e) => e.includes("summary")));

  const missing = parseComment(String.raw`\title{评释}
\caseinfo{案号}{法院}{2024-01-01}
\summary{摘要。}
\section{一、案件事实与程序}
\para{事实。}
`);
  const v2 = validate(missing, ledger, audit);
  assert.ok(v2.errors.some((e) => e.includes("缺少章节")));

  const dangling = parseComment(String.raw`\title{评释}
\caseinfo{案号}{法院}{2024-01-01}
\summary{摘要。}
\section{一、案件事实与程序}
\pre{C9}
\claim{论点。}[S1@理由]
\section{二、裁判要旨与争点}
\para{争点。}
\section{三、裁判逻辑评析}
\para{评析。}
\section{四、学理争议}
\para{学说。}
\section{五、比较法与类案}
\para{对照。}
\section{六、结论与启示}
\para{结论。}
`);
  const v3 = validate(dangling, ledger, audit);
  assert.ok(v3.errors.some((e) => e.includes("C9 不存在")));
});

test("论点编号不连续时校验报错", () => {
  const ledger = parseLedger(`## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | case | 判决甲 | 某法院 | 2024-01-01 | 库 | 理由 |  | verified |  |
`);
  const audit = parseAudit(`## 核验记录

| id | identity | locator | note |
|---|---|---|---|
| S1 | pass | pass | 通过 |
`);
  const sections = [
    "一、案件事实与程序",
    "二、裁判要旨与争点",
    "三、裁判逻辑评析",
    "四、学理争议",
    "五、比较法与类案",
    "六、结论与启示",
  ].map((name) => ({ name, blocks: [] }));
  const parsed = {
    title: "评释",
    subtitle: "",
    author: "",
    caseinfo: { caseNo: "案号", court: "法院", date: "2024-01-01", refs: [] },
    summary: "摘要。",
    summaryRefs: [],
    target: 1200,
    sections,
    claims: [
      { id: "C1", text: "论点一。", refs: [], pre: [] },
      { id: "C3", text: "论点二。", refs: [], pre: [] },
    ],
    quotes: [],
    unknown: [],
  };
  const v = validate(parsed, ledger, audit);
  assert.ok(v.errors.some((e) => e.includes("编号未连续")));
});
