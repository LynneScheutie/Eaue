import assert from "node:assert/strict";
import test from "node:test";
import {
  arrange,
  csvCell,
  parseArchive,
  parseLedger,
  parseMaterials,
  render,
  scanPrivacy,
  scanPrivacyText,
  toCsv,
  validate,
} from "../scripts/core.mjs";
import { example, read } from "./helpers.mjs";

const HEADER = ["id", "文件名", "材料类型", "形成日期", "来源", "页数", "原件", "备注"];
function tsv(rows) {
  return rows.map((r) => r.join("\t")).join("\n") + "\n";
}

function load(dir) {
  const materials = parseMaterials(read(dir, "materials.tsv"));
  const parsed = parseArchive(read(dir, "archive.md"));
  const ledger = parseLedger(read(dir, "sources.md"));
  return { materials, parsed, ledger, result: validate(parsed, materials, ledger) };
}

test("示例任务校验通过且台账含 unverified 条目", () => {
  const { result, ledger } = load(example());
  assert.deepEqual(result.errors, []);
  assert.ok(ledger.sources.get("S2").status === "unverified");
  assert.ok(ledger.sources.get("S3").status === "unverified");
});

test("时间排序：组内按形成日期升序", () => {
  const dir = example();
  const { materials, parsed } = load(dir);
  const rows = arrange(parsed, materials);
  const g2 = rows.filter((r) => r.groupId === "G2");
  assert.deepEqual(g2.map((r) => r.matId), ["D3", "D2", "D4"]);
  const g5 = rows.filter((r) => r.groupId === "G5");
  assert.deepEqual(g5.map((r) => r.matId), ["D10", "D9", "D11"]);
});

test("类型排序：先按材料类型枚举顺序，再按日期", () => {
  const materials = parseMaterials(tsv([
    HEADER,
    ["D1", "甲", "程序文书", "2024-03-10", "某来源", "2", "是", ""],
    ["D2", "乙", "证据材料", "2024-03-08", "某来源", "1", "是", ""],
  ]));
  const parsed = parseArchive([
    "\\case{测试卷宗}",
    "\\stage{结案}",
    "\\owner{甲}",
    "\\date{2024-05-21}",
    "\\order{类型}",
    "\\group{G1}{测试组}{说明}",
    "\\mat{M1}{G1}{D1}{甲}{程序文书}{2024-03-10}{2}",
    "\\mat{M2}{G1}{D2}{乙}{证据材料}{2024-03-08}{1}",
    "\\missing{X1}{暂未发现缺失}{低}{无}",
    "\\note{归档说明}",
  ].join("\n"));
  const ledger = parseLedger("");
  const { errors } = validate(parsed, materials, ledger);
  assert.deepEqual(errors, []);
  const rows = arrange(parsed, materials);
  assert.deepEqual(rows.map((r) => r.matId), ["D1", "D2"]);
});

test("跨组页码连续累计：起始页与结束页正确", () => {
  const dir = example();
  const { materials, parsed } = load(dir);
  const rows = arrange(parsed, materials);
  assert.equal(rows[0].start, 1);
  assert.equal(rows[0].end, 2);
  let prevEnd = 0;
  for (const r of rows) {
    assert.equal(r.start, prevEnd + 1);
    assert.equal(r.end, r.start + r.pages - 1);
    prevEnd = r.end;
  }
  assert.equal(prevEnd, 35);
});

test("分组编号跳号时报错", () => {
  const dir = example();
  const { materials, parsed, ledger } = load(dir);
  parsed.groups[2].id = "G4";
  const { errors } = validate(parsed, materials, ledger);
  assert.ok(errors.some((e) => /G 编号未从 1 连续/.test(e)));
});

test("CSV 转义：逗号、引号、换行按 RFC 4180 处理", () => {
  assert.equal(csvCell("a,b"), `"a,b"`);
  assert.equal(csvCell('a"b'), `"a""b"`);
  assert.equal(csvCell("a\nb"), `"a\nb"`);
  assert.equal(csvCell("普通文本"), "普通文本");
  const csv = toCsv([
    { groupName: "组,一", seqInGroup: 1, seqAll: 1, name: '名"称', type: "其他", date: "2024-03-01", pages: 1, start: 1, end: 1, original: "是", source: "某,来源" },
  ]);
  const line = csv.split(/\r?\n/)[1];
  assert.match(line, /"组,一"/);
  assert.match(line, /"名""称"/);
  assert.match(line, /"某,来源"/);
});

test("材料清单字段校验：页数、日期、类型、重复编号分别报错", () => {
  const bad = parseMaterials(tsv([
    HEADER,
    ["D1", "甲", "票据", "2024-13-40", "某来源", "0", "否", ""],
    ["D1", "乙", "其他", "2024-03-01", "某来源", "1", "是", ""],
  ]));
  assert.ok(bad.errors.some((e) => /材料类型非法/.test(e)));
  assert.ok(bad.errors.some((e) => /形成日期非法/.test(e)));
  assert.ok(bad.errors.some((e) => /页数必须为正整数/.test(e)));
  assert.ok(bad.errors.some((e) => /编号重复/.test(e)));
});

test("隐私正则：身份证号、银行卡号、手机号分别命中", () => {
  const idCard = "11010119900307" + "1234";
  assert.equal(scanPrivacyText(idCard)[0].kind, "身份证号");
  const idCardX = "11010119900307" + "123X";
  assert.equal(scanPrivacyText(idCardX)[0].kind, "身份证号");
  const bank = "6222021234567890";
  assert.equal(scanPrivacyText(bank)[0].kind, "银行卡号");
  const bank19 = "6222021234567890123";
  assert.equal(scanPrivacyText(bank19)[0].kind, "银行卡号");
  const mobile = "139" + "1234" + "5678";
  assert.equal(scanPrivacyText(mobile)[0].kind, "手机号");
  assert.equal(scanPrivacyText("联系电话 139****5678").length, 0);
});

test("隐私扫描带位置信息：指出文件、行号与字段", () => {
  const errors = scanPrivacy([
    { file: "materials.tsv", line: 3, label: "D1 字段「备注」", text: "电话 13912345678" },
  ]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /手机号/);
  assert.match(errors[0], /materials.tsv/);
  assert.match(errors[0], /第 3 行/);
  assert.match(errors[0], /备注/);
});

test("校验：遗漏挂接、类型不一致、说明为空、缺失为空分别报错", () => {
  const dir = example();
  const { materials, parsed, ledger } = load(dir);

  const miss = structuredClone(parsed);
  miss.mats = miss.mats.filter((m) => m.matId !== "D11");
  let res = validate(miss, materials, ledger);
  assert.ok(res.errors.some((e) => /D11 未被任何 \\mat 挂接/.test(e)));

  const typeBad = structuredClone(parsed);
  typeBad.mats[11].type = "证据材料";
  res = validate(typeBad, materials, ledger);
  assert.ok(res.errors.some((e) => /材料类型与清单不一致/.test(e)));

  const noteBad = structuredClone(parsed);
  noteBad.notes = [{ text: "" }];
  res = validate(noteBad, materials, ledger);
  assert.ok(res.errors.some((e) => /归档说明不能为空/.test(e)));

  const missEmpty = structuredClone(parsed);
  missEmpty.missing = [];
  res = validate(missEmpty, materials, ledger);
  assert.ok(res.errors.some((e) => /至少需要一条 \\missing/.test(e)));
});

test("校验：枚举非法与悬空引用分别报错", () => {
  const dir = example();
  const { materials, parsed, ledger } = load(dir);

  const stageBad = structuredClone(parsed);
  stageBad.stage = "再审";
  assert.ok(validate(stageBad, materials, ledger).errors.some((e) => /阶段/.test(e)));

  const orderBad = structuredClone(parsed);
  orderBad.order = "乱序";
  assert.ok(validate(orderBad, materials, ledger).errors.some((e) => /排序规则/.test(e)));

  const importanceBad = structuredClone(parsed);
  importanceBad.missing[0].importance = "一般";
  assert.ok(validate(importanceBad, materials, ledger).errors.some((e) => /重要性非法/.test(e)));

  const dangling = structuredClone(parsed);
  dangling.refs = [{ id: "S9", locator: "第一条" }];
  assert.ok(validate(dangling, materials, ledger).errors.some((e) => /S9 不在/.test(e)));
});

test("渲染交付物：目录表、缺失清单、归档说明与台账汇总齐全", () => {
  const dir = example();
  const { materials, parsed, ledger } = load(dir);
  const rows = arrange(parsed, materials);
  const { md, csv, json } = render(parsed, ledger, rows);
  for (const section of ["委托与授权", "程序与受理", "证据材料", "庭审记录", "裁判文书与送达", "缺失材料清单", "归档与保密说明"]) {
    assert.match(md, new RegExp(section));
  }
  assert.match(md, /判决书送达回证/);
  assert.match(md, /未核验来源/);
  assert.match(csv, /组别,组内序号,卷内序号/);
  assert.equal(json.counts.materials, 12);
  assert.equal(json.counts.totalPages, 35);
  assert.deepEqual(json.unverified, ["S2", "S3"]);
});
