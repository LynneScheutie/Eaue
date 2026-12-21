import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, run, SYNTH_AUDIT, SYNTH_LEDGER, temp, write } from "./helpers.mjs";

const BASE_TEX = String.raw`\title{合成评释}
\subtitle{副题}
\author{研习生}
\caseinfo{案号}{某法院}{2024-01-01}[S1@理由]
\summary{这是要旨摘要。}
\target{1200}

\section{一、案件事实与程序}
\para{事实叙述一段。}[S1@事实]
\claim{论点一。}[S1@理由]

\section{二、裁判要旨与争点}
\para{争点叙述。}

\section{三、裁判逻辑评析}
\pre{C1}
\claim{论点二。}[S2@条文]

\section{四、学理争议}
\para{学说分歧。}[S4@观点]

\section{五、比较法与类案}
\para{比较对照。}

\section{六、结论与启示}
\para{结论启示。}
`;

function synth(tex, ledger = SYNTH_LEDGER, audit = SYNTH_AUDIT) {
  const dir = temp();
  write(dir, "comment.tex", tex);
  write(dir, "sources.md", ledger);
  write(dir, "audit.md", audit);
  return dir;
}

test("--help 打印用法并退出 0", () => {
  const r = run(["--help"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /compile\.mjs/);
  assert.match(r.stdout, /任务目录/);
});

test("示例任务端到端编译成功，交付物齐全且引注编号正确", () => {
  const dir = example();
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);

  const mdPath = join(dir, "交付", "判例评释.md");
  const jsonPath = join(dir, "comment.json");
  assert.ok(existsSync(mdPath), "判例评释.md 已生成");
  assert.ok(existsSync(jsonPath), "comment.json 已生成");

  const md = read(dir, "交付", "判例评释.md");
  for (const section of [
    "一、案件事实与程序",
    "二、裁判要旨与争点",
    "三、裁判逻辑评析",
    "四、学理争议",
    "五、比较法与类案",
    "六、结论与启示",
  ]) {
    assert.match(md, new RegExp(section), `包含章节 ${section}`);
  }
  // 参考文献按首次引用编号，共 4 条
  for (const n of ["1", "2", "3", "4"]) {
    assert.match(md, new RegExp(`^\\[${n}\\]`, "m"), `参考文献 [${n}] 存在`);
  }
  assert.match(md, /未核验来源提示：S4/);

  const json = JSON.parse(read(dir, "comment.json"));
  assert.equal(json.claims.length, 5);
  assert.equal(json.quotes.length, 2);
  assert.equal(json.citations.length, 4);
  assert.deepEqual(json.unverified, ["S4"]);
  assert.deepEqual(json.not_found, []);
  assert.ok(json.wordCount >= 1080 && json.wordCount <= 1320, `字数在区间内：${json.wordCount}`);
  // 重复引用沿用同一编号：S1 在正文多处出现，标记均为 [1]
  const s1Markers = md.match(/\[1\]/g) ?? [];
  assert.ok(s1Markers.length >= 3, "S1 重复引用复用编号 [1]");
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/判例评释.md", "comment.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("缺少任务目录参数时退出 2", () => {
  const r = run([]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /用法/);
});

test("任务目录不存在时退出 2", () => {
  const r = run([join(temp(), "no-such-dir")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /任务目录不存在/);
});

test("缺少章节时退出 1 且不落盘", () => {
  const tex = BASE_TEX.split(/\r?\n/).filter((l) => !l.startsWith("\\section{四、")).join("\n");
  const dir = synth(tex);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /学理争议/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "comment.json")));
});

test("章节顺序错误时退出 1", () => {
  // 显式构造逆序章节：事实 → 逻辑评析 → 要旨争点 → 学理争议
  const swapped = BASE_TEX.replace(
    /(\\section{一、案件事实与程序}[\s\S]*?)(\\section{二、裁判要旨与争点}[\s\S]*?)(\\section{三、裁判逻辑评析}[\s\S]*?)(\\section{四、学理争议})/,
    "$1$3$2$4",
  );
  assert.notEqual(swapped, BASE_TEX, "逆序章节已构造");
  const dir = synth(swapped);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /章节顺序错误/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("结论与启示不是最后一章时退出 1", () => {
  const tex = `${BASE_TEX}\n\\section{五、比较法与类案}\n\\para{追加的尾部章节。}\n`;
  const dir = synth(tex);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /最后一章/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("\\pre 引用不存在的论点时退出 1（悬空）", () => {
  const tex = BASE_TEX.replace("\\pre{C1}", "\\pre{C9}");
  const dir = synth(tex);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /C9 不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("\\pre 引用尚未出现的论点时退出 1", () => {
  const tex = String.raw`\title{合成评释}
\caseinfo{案号}{法院}{2024-01-01}[S1@理由]
\summary{摘要。}
\target{1200}
\section{一、案件事实与程序}
\pre{C2}
\claim{论点一。}[S1@理由]
\section{二、裁判要旨与争点}
\claim{论点二。}[S1@理由]
\section{三、裁判逻辑评析}
\para{评析。}
\section{四、学理争议}
\para{学说。}
\section{五、比较法与类案}
\para{对照。}
\section{六、结论与启示}
\para{结论。}
`;
  const dir = synth(tex);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /尚未出现/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("\\quote 引用 unverified 来源时退出 1", () => {
  const tex = `${BASE_TEX}\n\\quote{未核验来源中的原文摘录。}[S4@观点]\n`;
  const dir = synth(tex);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /直引仅限 verified/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("\\quote 引用类型不合法的来源时退出 1", () => {
  const ledger = `## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | case | 合成教学判决（匿名化） | 某法院 | 2024-01-01 | 教学节选 | 理由部分 |  | verified | 教学示例 |
| S5 | web | 合成网络文章（化名） | 某网站 | 2024-02-02 | 教学平台 | 栏目 |  | verified | 网络来源 |
`;
  const audit = `## 核验记录

| id | identity | locator | note |
|---|---|---|---|
| S1 | pass | pass | 合成示例核验通过 |
| S5 | pass | pass | 网络来源核验通过 |
`;
  const tex = String.raw`\title{合成评释}
\caseinfo{案号}{某法院}{2024-01-01}[S1@理由]
\summary{摘要。}
\target{1200}
\section{一、案件事实与程序}
\para{事实。}[S1@事实]
\section{二、裁判要旨与争点}
\para{争点。}
\section{三、裁判逻辑评析}
\quote{网络来源原文摘录。}[S5@栏目]
\section{四、学理争议}
\para{学说。}
\section{五、比较法与类案}
\para{对照。}
\section{六、结论与启示}
\para{结论。}
`;
  const dir = synth(tex, ledger, audit);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /仅限 case \/ statute \/ book \/ journal/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const tex = BASE_TEX.replace("[S1@理由]", "[S9@理由]");
  const dir = synth(tex);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被当依据引用时退出 1", () => {
  const ledger = SYNTH_LEDGER.replace("| unverified |", "| not_found |");
  const dir = synth(BASE_TEX, ledger);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("audit.md 缺少来源记录时退出 1", () => {
  const audit = SYNTH_AUDIT.split(/\r?\n/).filter((l) => !l.startsWith("| S4")).join("\n");
  const dir = synth(BASE_TEX, SYNTH_LEDGER, audit);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /缺少来源 S4/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("verified 来源 locator 轮非 pass 时退出 1", () => {
  const audit = SYNTH_AUDIT.replace("| S2 | pass | pass |", "| S2 | pass | fail |");
  const dir = synth(BASE_TEX, SYNTH_LEDGER, audit);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /locator 轮必须为 pass/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文汉字超出目标 ±10% 时退出 1", () => {
  const dir = synth(BASE_TEX);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /汉字/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("summary 包含引注标记时退出 1", () => {
  const tex = BASE_TEX.replace("\\summary{这是要旨摘要。}", "\\summary{要旨摘要见判决。}[S1@理由]");
  const dir = synth(tex);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /summary/);
  assert.ok(!existsSync(join(dir, "交付")));
});
