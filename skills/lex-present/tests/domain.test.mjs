import assert from "node:assert/strict";
import test from "node:test";
import {
  countChars,
  estimateSpeechMinutes,
  formatClock,
  parseLedger,
  parseTalk,
  render,
  slideMarkers,
  validate,
} from "../scripts/core.mjs";
import { example, read } from "./helpers.mjs";

test("时间标记格式化：不足一小时用 MM:SS，达到一小时用 HH:MM:SS", () => {
  assert.equal(formatClock(0), "00:00");
  assert.equal(formatClock(60), "01:00");
  assert.equal(formatClock(90), "01:30");
  assert.equal(formatClock(3600), "01:00:00");
  assert.equal(formatClock(3661), "01:01:01");
});

test("字数估算剔除空白、标点与依据标记", () => {
  assert.equal(countChars("你好，世界！[S1@第二条]"), 4);
  assert.equal(countChars("a b c"), 3);
  assert.equal(countChars("（空）"), 1);
  assert.equal(countChars(""), 0);
});

test("口播时长估算按 220–260 字/分钟给出区间与中点", () => {
  const est = estimateSpeechMinutes(480);
  assert.ok(Math.abs(est.low - 480 / 260) < 1e-9);
  assert.ok(Math.abs(est.mid - 480 / 240) < 1e-9);
  assert.ok(Math.abs(est.high - 480 / 220) < 1e-9);
  assert.equal(est.mid, 2);
  assert.ok(est.low < est.mid && est.mid < est.high);
});

test("时间标记按幻灯片分钟累计起止时间", () => {
  const dir = example();
  const parsed = parseTalk(read(dir, "talk.md"));
  const markers = slideMarkers(parsed);
  assert.equal(markers.length, 5);
  assert.deepEqual(markers[0], { id: "S1", start: "00:00", end: "01:00" });
  assert.deepEqual(markers[1], { id: "S2", start: "01:00", end: "03:00" });
  assert.deepEqual(markers[3], { id: "S4", start: "05:00", end: "06:30" });
  assert.deepEqual(markers[4], { id: "S5", start: "06:30", end: "08:00" });
});

test("示例任务校验通过，含一条 unverified 引用警告", () => {
  const dir = example();
  const parsed = parseTalk(read(dir, "talk.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  const result = validate(parsed, ledger);
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /S4/);
  assert.equal(result.slideSum, 8);
  assert.ok(result.totalChars > 1700);
});

test("幻灯片分钟之和在 ±10% 边界内通过，超出边界报错", () => {
  const dir = example();
  const parsed = parseTalk(read(dir, "talk.md"));
  const ledger = parseLedger(read(dir, "sources.md"));

  parsed.slides[0].minutes = 1.8; // 合计 8.8，恰为上限
  const inside = validate(parsed, ledger);
  assert.ok(!inside.errors.some((e) => /±10%/.test(e)), inside.errors.join("\n"));

  parsed.slides[0].minutes = 1.9; // 合计 8.9，超出上限
  const outside = validate(parsed, ledger);
  assert.ok(outside.errors.some((e) => /±10%/.test(e)));
});

test("台账拒绝非法类型与核验状态", () => {
  const ledger = parseLedger([
    "| id | kind | title | creator | date | container | locator | url | status | note |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S1 | statute | 某法 | 全国人大 | 2020-05-28 | 数据库 | 第二条 |  | verified |  |",
    "| S2 | alien | 某文献 | 某人 | 2024 | 讲义 | 第1页 |  | maybe |  |",
  ].join("\n"));
  assert.equal(ledger.errors.length, 2);
  assert.match(ledger.errors.join("\n"), /来源类型非法/);
  assert.match(ledger.errors.join("\n"), /核验状态非法/);
});

test("渲染交付物结构完整：大纲含时间分配、问答、彩排，讲稿带时间标记", () => {
  const dir = example();
  const parsed = parseTalk(read(dir, "talk.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  const audit = validate(parsed, ledger);
  const { md, scriptMd, json } = render(parsed, ledger, audit);

  for (const section of ["汇报概览", "逐页幻灯片大纲", "时间分配", "预判问答", "彩排清单"]) {
    assert.match(md, new RegExp(section));
  }
  for (const marker of ["00:00–01:00", "03:00–05:00", "06:30–08:00"]) {
    assert.match(scriptMd, new RegExp(marker));
  }
  assert.equal(json.slides.length, 5);
  assert.equal(json.qas.length, 3);
  assert.equal(json.rehearsal.length, 4);
  assert.deepEqual(json.unverified, ["S3", "S4", "S5"]);
});
