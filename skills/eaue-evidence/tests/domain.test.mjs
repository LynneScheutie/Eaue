import assert from "node:assert/strict";
import test from "node:test";
import {
  continuousIds,
  parseEvidence,
  parseLedger,
  render,
  validate,
} from "../scripts/core.mjs";
import { example, read } from "./helpers.mjs";

function load(dir) {
  const parsed = parseEvidence(read(dir, "evidence.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  return { parsed, ledger, result: validate(parsed, ledger) };
}

test("编号连续性：通过、跳号、格式非法分别识别", () => {
  assert.equal(continuousIds(["I1", "I2", "I3"], "I").ok, true);
  const gap = continuousIds(["I1", "I3"], "I");
  assert.equal(gap.ok, false);
  assert.match(gap.reason, /未从 1 连续/);
  const bad = continuousIds(["IA", "I2"], "I");
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /格式非法/);
});

test("台账拒绝非法类型与核验状态", () => {
  const ledger = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 民法典 | 全国人大 | 2020-05-28 | 数据库 | 第五百七十七条 |  | verified |  |",
    "| S2 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe |  |",
  ].join("\n"));
  assert.equal(ledger.errors.length, 2);
  assert.match(ledger.errors.join("\n"), /来源类型非法/);
  assert.match(ledger.errors.join("\n"), /核验状态非法/);
});

test("示例任务校验通过且含 unverified 警告", () => {
  const { result } = load(example());
  assert.deepEqual(result.errors, []);
  assert.ok(result.warnings.length >= 1);
  assert.match(result.warnings[0], /S2/);
});

test("证据缺少一项三性评价时报错", () => {
  const dir = example();
  const parsed = parseEvidence(read(dir, "evidence.md"));
  parsed.tris = parsed.tris.filter((t) => !(t.evId === "E3" && t.triName === "真实性"));
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /E3 缺少 真实性/.test(e)));
});

test("未评估但缺少说明时报错", () => {
  const dir = example();
  const parsed = parseEvidence(read(dir, "evidence.md"));
  const tri = parsed.tris.find((t) => t.evId === "E3" && t.triName === "真实性");
  tri.value = "未评估";
  tri.note = "";
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /未评估，必须在冒号后补充说明/.test(e)));
});

test("非中立立场下存疑证据缺少 challenge 时报错", () => {
  const dir = example();
  const parsed = parseEvidence(read(dir, "evidence.md"));
  parsed.side = "被告";
  parsed.challenges = parsed.challenges.filter((c) => c.evId !== "E4");
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /E4.*\\challenge/.test(e)));
});

test("中立立场下存疑证据未登记 challenge 不报错", () => {
  const dir = example();
  const parsed = parseEvidence(read(dir, "evidence.md"));
  parsed.challenges = [];
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(!errors.some((e) => /challenge/.test(e)));
});

test("渲染交付物结构完整，矩阵表与三性表齐全", () => {
  const dir = example();
  const { parsed, ledger } = load(dir);
  const { analysisMd, outlineMd } = render(parsed, ledger);
  for (const section of ["举证责任分配", "待证事实-证据矩阵", "三性评估表", "证据链", "证据缺口与补强建议"]) {
    assert.match(analysisMd, new RegExp(section));
  }
  for (const ev of ["E1", "E2", "E3", "E4", "E5"]) assert.match(analysisMd, new RegExp(ev));
  assert.match(outlineMd, /质证提纲/);
});

test("无 challenge 时质证提纲给出补充提示", () => {
  const dir = example();
  const parsed = parseEvidence(read(dir, "evidence.md"));
  parsed.challenges = [];
  const ledger = parseLedger(read(dir, "sources.md"));
  const { outlineMd } = render(parsed, ledger);
  assert.match(outlineMd, /未登记/);
  assert.match(outlineMd, /真实性、合法性、关联性/);
});

test("悬空来源标记进入正文时报错", () => {
  const dir = example();
  const parsed = parseEvidence(read(dir, "evidence.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  ledger.sources.get("S1").status = "not_found";
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /S1.*not_found/.test(e)));
});

test("证据类型枚举与三性名称非法时分别报错", () => {
  const dir = example();
  const parsed = parseEvidence(read(dir, "evidence.md"));
  parsed.evs[2].type = "票据";
  parsed.tris[0].triName = "证明力";
  const ledger = parseLedger(read(dir, "sources.md"));
  const { errors } = validate(parsed, ledger);
  assert.ok(errors.some((e) => /证据类型非法/.test(e)));
  assert.ok(errors.some((e) => /三性名称非法/.test(e)));
});
