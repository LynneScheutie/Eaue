import assert from "node:assert/strict";
import test from "node:test";
import {
  KINDS,
  NORM_FIELDS,
  REQUIRED_FIELDS,
  extractFootnotes,
  missingRequired,
  parseLedger,
  parseRefs,
  validate,
} from "../scripts/core.mjs";

test("extractFootnotes 按正文顺序提取脚注编号并保留重复", () => {
  const text = "句一[^1] 句二[^2] 句三[^3] 句四[^3]";
  const { order, isolated } = extractFootnotes(text);
  assert.deepEqual(order, [1, 2, 3, 3]);
  assert.equal(isolated, false);
});

test("extractFootnotes 识别未编号或未闭合的孤立标记", () => {
  assert.equal(extractFootnotes("残片[^abc]").isolated, true);
  assert.equal(extractFootnotes("残片 [^ 未闭合").isolated, true);
  assert.equal(extractFootnotes("正文[^1]结尾").isolated, false);
});

test("parseRefs 解析专著字段、规范引注与 issue 登记", () => {
  const text = [
    "\\note{N1}{kind=book}{王某某 著作权法教程}",
    "\\meta{N1}{authors=王某某}{title=著作权法教程}{publisher=北京大学出版社}{year=2020}{pages=第32页}",
    "\\norm{N1}{王某某：《著作权法教程》，北京大学出版社2020年版，第32页。}",
    "\\note{N2}{kind=journal}{李某某 论文 缺期数}",
    "\\meta{N2}{authors=李某某}{title=论文}{container=法学研究}{year=2021}{pages=第45页}",
    "\\norm{N2}{李某某：《论文》，载《法学研究》2021年，第45页。}",
    "\\issue{N2}{缺少期数}{请补第×期}",
  ].join("\n");
  const { notes, issues, unknown } = parseRefs(text);
  assert.equal(notes.size, 2);
  const n1 = notes.get("N1");
  assert.equal(n1.kind, "book");
  assert.equal(n1.fields.authors, "王某某");
  assert.equal(n1.fields.publisher, "北京大学出版社");
  assert.match(n1.norm, /第32页/);
  assert.equal(issues.size, 1);
  const issue = issues.get("N2")[0];
  assert.match(issue.description, /缺少期数/);
  assert.match(issue.suggestion, /第×期/);
  assert.deepEqual(unknown, []);
});

test("parseRefs 将未识别命令记入 unknown", () => {
  const { unknown } = parseRefs("\\foo{bar}");
  assert.equal(unknown.length, 1);
  assert.match(unknown[0], /未识别命令/);
});

test("必备字段表覆盖全部合法类型", () => {
  assert.deepEqual([...KINDS].sort(), Object.keys(REQUIRED_FIELDS).sort());
  for (const kind of KINDS) {
    assert.ok(Array.isArray(REQUIRED_FIELDS[kind]));
    assert.ok(REQUIRED_FIELDS[kind].length > 0);
    assert.ok(NORM_FIELDS[kind].length > 0);
  }
});

test("missingRequired 按类型核对必备字段与法律版本/条款备选", () => {
  const bookFields = { authors: "王某某", title: "教程", publisher: "北大社", year: "2020" };
  assert.deepEqual(missingRequired("book", bookFields), ["pages"]);

  const statuteBare = { title: "著作权法" };
  const missingStatute = missingRequired("statute", statuteBare);
  assert.ok(missingStatute.includes("version 或 clause"));

  const statuteWithVersion = { title: "著作权法", version: "2020年修正" };
  assert.deepEqual(missingRequired("statute", statuteWithVersion), []);
});

test("validate：裁判文书 norm 缺案号时报错", () => {
  const refs = parseRefs([
    "\\note{N1}{kind=case}{某案}",
    "\\meta{N1}{title=某侵害著作权纠纷案}{case_no=（2023）粤01民终×××号}{court=广州市中级人民法院}{year=2023}",
    "\\norm{N1}{某侵害著作权纠纷案，广州市中级人民法院2023年判决。}",
  ].join("\n"));
  const ledger = parseLedger("");
  const manuscript = "见本案[^1]";
  const { errors } = validate(refs, ledger, manuscript);
  assert.ok(errors.some((e) => e.includes("case_no")));
});

test("validate：合法示例文稿与台账无错误", () => {
  const refs = parseRefs([
    "\\note{N1}{kind=book}{王某某 教程}",
    "\\meta{N1}{authors=王某某}{title=著作权法教程}{publisher=北京大学出版社}{year=2020}{pages=第32页}",
    "\\norm{N1}{王某某：《著作权法教程》，北京大学出版社2020年版，第32页。}",
  ].join("\n"));
  const ledger = parseLedger([
    "## 来源",
    "",
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 著作权法第二十四条 | 全国人大常委会 | 2020-11-11 | 法律法规数据库 | 第二十四条 |  | verified | 逐字比对 |",
  ].join("\n"));
  const { errors, warnings } = validate(refs, ledger, "引用专著[^1]");
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 0);
});

test("validate：台账悬空 S 号报错，not_found 当依据报错", () => {
  const refs = parseRefs("\\note{N1}{kind=web}{某网页 [S9@定位]}");
  const ledger = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | web | 某网页 | 某机关 | 2026-12-01 | 某网站 | 首页 |  | not_found | 未找到 |",
  ].join("\n"));
  const dangling = validate(refs, ledger, "正文[S9@定位]");
  assert.ok(dangling.errors.some((e) => e.includes("S9")));

  const refsFound = parseRefs("\\note{N1}{kind=web}{某网页 [S1@定位]}");
  const usedNotFound = validate(refsFound, ledger, "正文[S1@定位]");
  assert.ok(usedNotFound.errors.some((e) => e.includes("not_found")));
});
