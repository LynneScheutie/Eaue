import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { compileTask, renderTsv } from "../scripts/core.mjs";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

const SOURCES = `## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | statute | 中华人民共和国民法典（2020 年通过）合同编一般规则 | 全国人民代表大会 | 2020-05-28 | 全国人大法律法规数据库 | 合同编 |  | verified | 教学示例对照 |
| S2 | other | 教学节选（匿名化改写） | 本技能示例 |  | 教学材料 | 第 1 条 |  | unverified | 未核验原文 |
`;

const ZH_TEXT = `第一条 保密信息指一方在与拟议交易相关的沟通中向对方披露的全部非公开信息，包括商业计划、技术规格、客户名单与财务数据。
第二条 接收方应当对保密信息予以保密，未经披露方事先书面同意，不得向任何第三方披露。
第三条 本协议受中华人民共和国法律管辖，并依其解释。`;

const ZH_NOTES = String.raw`\mode{translate-zh-en}
\source{中文合同条款教学节选（教学示例）}
\seg{P1}{第一条 保密信息指一方在与拟议交易相关的沟通中向对方披露的全部非公开信息，包括商业计划、技术规格、客户名单与财务数据。}{Confidential Information means all non-public information disclosed by either Party in connection with the Proposed Transaction, including business plans, technical specifications, customer lists, and financial data.}{定义条款先给被定义项，再以 including 列举信息类别；拟议交易译作 Proposed Transaction。}
\seg{P2}{第二条 接收方应当对保密信息予以保密，未经披露方事先书面同意，不得向任何第三方披露。}{The Receiving Party shall keep all Confidential Information confidential and shall not disclose it to any third party without the prior written consent of the Disclosing Party.}{事先书面同意译作 prior written consent；作为义务与禁止并列。}
\seg{P3}{第三条 本协议受中华人民共和国法律管辖，并依其解释。}{This Agreement shall be governed by and construed in accordance with the laws of the People's Republic of China.}{governed by 对应法律适用，construed in accordance with 对应合同解释。}
\term{T1}{confidential information}{保密信息}{一方披露的非公开信息，范围通常宽于商业秘密。}{勿与 trade secret 混同。}
\term{T2}{prior written consent}{事先书面同意}{行为之前取得的书面许可。}{prior 强调时间先后。}
\term{T3}{governing law}{准据法；管辖法律}{合同适用的法律体系。}{与 jurisdiction 区分。}
\card{memo 的 Question Presented 回答什么？}{用一句话概括需要解决的法律问题及关键事实。}
\card{准据法与管辖法院如何区分？}{governing law 指适用法律，jurisdiction 指有权审理的法院。}
\card{保密信息与商业秘密有何不同？}{保密信息范围更宽，未必满足商业秘密的法定构成要件。}
\card{合同披露信息前通常需要什么？}{取得对方事先书面同意，并在合同中界定保密信息范围。}
`;

const WRITING_NOTES = String.raw`\mode{writing}
\source{课程作业：法律备忘录草稿（教学示例）}
\doc{memo}
\writing{}
\section{W1}{Question Presented}{Whether the buyer may terminate the supply agreement after the supplier missed two delivery deadlines, where the contract provides that timely delivery is a material obligation and that either party may terminate upon written notice if the other party fails to cure within fifteen days.}
\section{W2}{Brief Answer and Facts}{The buyer likely has a contractual right to terminate, provided that it gave written notice and allowed the fifteen-day cure period to expire without cure. The agreement was concluded in March, the first delivery was delayed by ten days, and the second shipment arrived three weeks after the agreed date. The supplier argues that the delays were caused by upstream shortages beyond its control.}
\section{W3}{Analysis and Conclusion}{Under the contract, timely delivery is a material obligation, and termination follows notice and an uncured breach. The supplier's force majeure argument must be assessed against the contract's own definition and the applicable civil law rules. On the current facts, the buyer should document the delays, send a formal cure notice, and reserve its rights before treating the agreement as terminated. Further review of the delivery records and the notice language is recommended before issuing any formal termination.}
\review{}
\err{E1}{搭配}{delivery 与 deadline 的搭配宜用 miss a deadline / delay a delivery，避免中式组合。}
\card{memo 开头通常回答什么问题？}{Question Presented：用一句话概括需要解决的法律问题及关键事实。}
\card{合同终止前一般需要什么程序？}{书面通知并给予合理补救期；补救期届满仍未补救，方可依约终止并保留权利。}
\card{material obligation 在合同中指什么？}{重大义务：违反可能构成根本违约，触发解除或终止权。}
\card{force majeure 抗辩需要对照什么？}{先对照合同对不可抗力的定义与免责范围，再结合适用法律判断。}
`;

const REVIEW_TEXT = `Many people think a promise is always binding, but contract law is more careful. The contract provide that timely delivery is material. The buyer asked for compensation for the damages caused by the late shipment. A party who suffers a breach should know the required notice and cure period before ending the agreement. Without clear consideration, even a written promise may not be enforced in court.`;

const REVIEW_REVISED = `Contract formation requires an offer, acceptance, and consideration exchanged between the parties. Consideration is something of value given in return for a promise, and it distinguishes a binding contract from a gratuitous promise. A promise supported by consideration is generally enforceable, while a gift promise usually is not unless it falls within a recognized exception. In commercial practice, parties should state the consideration expressly, describe the exchanged performance with enough precision, and avoid language that suggests a purely gratuitous intent. Courts examine whether each party incurred a legal detriment and whether the bargained-for exchange matches the agreement. When the consideration is nominal or illusory, the contract may be vulnerable, so the parties should document the real exchange before signing.`;

const REVIEW_NOTES = String.raw`\mode{review}
\source{课程作业：英文论述文草稿（教学示例）}
\text{${REVIEW_TEXT}}
\review{}
\err{E1}{语法}{The contract provide that timely delivery is material.}{The contract provides that timely delivery is material.}{主语第三人称单数，谓语动词须加 -s，保持主谓一致。}
\err{E2}{术语}{The buyer asked for compensation for the damages.}{The buyer sought damages for the breach.}{damages 指损害赔偿，compensation 语义宽泛；seek 为法律书面用语。}
\revised{${REVIEW_REVISED}}
\card{consideration 在合同中指什么？}{对价：为换取允诺而付出的有价值代价，区分合同与无偿允诺。}
\card{主谓一致常见错误是什么？}{第三人称单数主语后的谓语未加 -s/-es，如 provide 应为 provides。}
\card{damages 与 damage 如何区分？}{damages 指损害赔偿（金额），damage 指损害本身。}
\card{修改作文时应先改什么？}{先纠正语法与主谓一致，再调整术语与搭配，最后理顺段落结构。}
`;

function seed(dir, notes, text) {
  write(dir, "notes.md", notes);
  write(dir, "text.md", text);
  write(dir, "sources.md", SOURCES);
}

test("示例任务端到端编译成功，交付文件齐全且内容正确", () => {
  const dir = example();
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  assert.ok(existsSync(join(dir, "交付", "法律英语笔记.md")));
  assert.ok(existsSync(join(dir, "交付", "卡片.tsv")));
  assert.ok(existsSync(join(dir, "english.json")));

  const md = read(dir, join("交付", "法律英语笔记.md"));
  assert.match(md, /精读分析/);
  assert.match(md, /长难句精读/);
  assert.match(md, /术语表 Glossary/);
  assert.match(md, /自测卡片/);
  assert.match(md, /核验状态/);

  const tsv = read(dir, join("交付", "卡片.tsv")).trim().split("\n");
  assert.equal(tsv[0], "#separator:tab");
  assert.equal(tsv[1], "#html:false");
  assert.equal(tsv[2], "#columns:Front\tBack\tTags");
  assert.equal(tsv.length, 3 + 7 + 5);
  for (const row of tsv.slice(3)) {
    const cols = row.split("\t");
    assert.equal(cols.length, 3);
    assert.ok(cols[2].startsWith("lex-legal-english"));
  }

  const json = JSON.parse(read(dir, "english.json"));
  assert.equal(json.mode, "analyze");
  assert.equal(json.counts.sentences, 3);
  assert.equal(json.counts.terms, 7);
  assert.equal(json.counts.cards, 5);
  assert.equal(json.citations.length, 4);
  assert.ok(json.warnings.length >= 1);
});

test("translate-zh-en 最小合法样例编译成功，双语对照渲染正确", () => {
  const dir = temp();
  seed(dir, ZH_NOTES, ZH_TEXT);
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  const md = read(dir, join("交付", "法律英语笔记.md"));
  assert.match(md, /中译英对照译文/);
  assert.match(md, /双语对照译文/);
  assert.match(md, /Confidential Information means all non-public/);
  assert.match(md, /翻译说明/);

  const json = JSON.parse(read(dir, "english.json"));
  assert.equal(json.mode, "translate-zh-en");
  assert.equal(json.counts.segs, 3);
  assert.equal(json.counts.terms, 3);
  assert.equal(json.counts.cards, 4);
});

test("writing 最小合法样例编译成功，章节与词数达标", () => {
  const dir = temp();
  seed(dir, WRITING_NOTES, "（writing 模式不依赖原文片段匹配）");
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  const md = read(dir, join("交付", "法律英语笔记.md"));
  assert.match(md, /英文写作成品（memo）/);
  assert.match(md, /Question Presented/);
  assert.match(md, /自审意见/);

  const json = JSON.parse(read(dir, "english.json"));
  assert.equal(json.mode, "writing");
  assert.equal(json.counts.sections, 3);
  assert.ok(json.counts.writingWords >= 150);
  assert.equal(json.counts.reviewErrs, 0);
  assert.equal(json.cards.length, 4);
});

test("review 最小合法样例编译成功，批改对照与修改稿齐全", () => {
  const dir = temp();
  seed(dir, REVIEW_NOTES, REVIEW_TEXT);
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  const md = read(dir, join("交付", "法律英语笔记.md"));
  assert.match(md, /批改对照与修改稿/);
  assert.match(md, /待改作文/);
  assert.match(md, /批改对照/);
  assert.match(md, /修改稿/);
  assert.match(md, /The contract provides that/);

  const json = JSON.parse(read(dir, "english.json"));
  assert.equal(json.mode, "review");
  assert.equal(json.counts.reviewErrs, 2);
  assert.ok(json.counts.revisedWords >= 80);
  assert.equal(json.cards.length, 4);
});

test("两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const resA = run("compile.mjs", [dirA]);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resA.status, 0, resA.stderr);
  assert.equal(resB.status, 0, resB.stderr);

  for (const name of [
    join("交付", "法律英语笔记.md"),
    join("交付", "卡片.tsv"),
    "english.json",
  ]) {
    assert.equal(read(dirA, name), read(dirB, name));
  }
});

test("模式非法退出 1 且不写任何交付文件", () => {
  const dir = example();
  const notes = read(dir, "notes.md").replace("\\mode{analyze}", "\\mode{foo}");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /模式非法/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "english.json")));
});

test("analyze 句子不足 3 条或术语不足 5 条退出 1", () => {
  const dirSent = example();
  const sentRe = /\\sentence\{EN\d+\}[^\n]*\n?/g;
  let notes = read(dirSent, "notes.md");
  const sentMatches = [...notes.matchAll(sentRe)];
  for (const m of sentMatches.slice(0, 1)) notes = notes.replace(m[0], "");
  write(dirSent, "notes.md", notes);
  const resSent = run("compile.mjs", [dirSent]);
  assert.equal(resSent.status, 1);
  assert.match(resSent.stderr, /句子/);
  assert.ok(!existsSync(join(dirSent, "交付")));

  const dirTerm = example();
  const termRe = /\\term\{T\d+\}[^\n]*\n?/g;
  let termNotes = read(dirTerm, "notes.md");
  const termMatches = [...termNotes.matchAll(termRe)];
  for (const m of termMatches.slice(0, 3)) termNotes = termNotes.replace(m[0], "");
  write(dirTerm, "notes.md", termNotes);
  const resTerm = run("compile.mjs", [dirTerm]);
  assert.equal(resTerm.status, 1);
  assert.match(resTerm.stderr, /术语/);
  assert.ok(!existsSync(join(dirTerm, "交付")));
});

test("翻译片段找不到、译文为空或译文雷同退出 1", () => {
  const dirMiss = temp();
  seed(dirMiss, ZH_NOTES, "完全不同的中文文本，不包含任何条款片段。");
  const resMiss = run("compile.mjs", [dirMiss]);
  assert.equal(resMiss.status, 1);
  assert.match(resMiss.stderr, /未找到/);
  assert.ok(!existsSync(join(dirMiss, "交付")));

  const dirEmpty = temp();
  const emptyNotes = ZH_NOTES.replace(
    /\\seg\{P1\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/,
    "\\seg{P1}{$1}{}{$3}",
  );
  seed(dirEmpty, emptyNotes, ZH_TEXT);
  const resEmpty = run("compile.mjs", [dirEmpty]);
  assert.equal(resEmpty.status, 1);
  assert.match(resEmpty.stderr, /译文/);
  assert.ok(!existsSync(join(dirEmpty, "交付")));

  const dirSame = temp();
  const sameNotes = ZH_NOTES.replace(
    /(\\seg\{P1\}\{[^{}]*\}\{)([^{}]*)(\}\{[^{}]*\})/,
    "$1第一条 保密信息指一方在与拟议交易相关的沟通中向对方披露的全部非公开信息，包括商业计划、技术规格、客户名单与财务数据。$3",
  );
  seed(dirSame, sameNotes, ZH_TEXT);
  const resSame = run("compile.mjs", [dirSame]);
  assert.equal(resSame.status, 1);
  assert.match(resSame.stderr, /不得整段与原文相同/);
  assert.ok(!existsSync(join(dirSame, "交付")));
});

test("writing 章节不足 3 节或正文词数不足 150 退出 1", () => {
  const dirSec = temp();
  const secRe = /\\section\{W\d+\}[^\n]*\n?/g;
  let secNotes = WRITING_NOTES;
  const secMatches = [...secNotes.matchAll(secRe)];
  for (const m of secMatches.slice(0, 1)) secNotes = secNotes.replace(m[0], "");
  seed(dirSec, secNotes, "（无原文片段）");
  const resSec = run("compile.mjs", [dirSec]);
  assert.equal(resSec.status, 1);
  assert.match(resSec.stderr, /章节/);
  assert.ok(!existsSync(join(dirSec, "交付")));

  const dirWords = temp();
  const shortNotes = WRITING_NOTES.replace(
    /\\section\{W3\}\{Analysis and Conclusion\}\{[^{}]*\}/,
    "\\section{W3}{Analysis and Conclusion}{The buyer should send notice and reserve rights.}",
  );
  seed(dirWords, shortNotes, "（无原文片段）");
  const resWords = run("compile.mjs", [dirWords]);
  assert.equal(resWords.status, 1);
  assert.match(resWords.stderr, /词数/);
  assert.ok(!existsSync(join(dirWords, "交付")));
});

test("review 批改不足 2 条或修改稿词数不足 80 退出 1", () => {
  const dirErr = temp();
  const errRe = /\\err\{E\d+\}[^\n]*\n?/g;
  let errNotes = REVIEW_NOTES;
  const errMatches = [...errNotes.matchAll(errRe)];
  for (const m of errMatches.slice(0, 1)) errNotes = errNotes.replace(m[0], "");
  seed(dirErr, errNotes, REVIEW_TEXT);
  const resErr = run("compile.mjs", [dirErr]);
  assert.equal(resErr.status, 1);
  assert.match(resErr.stderr, /批改/);
  assert.ok(!existsSync(join(dirErr, "交付")));

  const dirWords = temp();
  const shortRevised = REVIEW_NOTES.replace(REVIEW_REVISED, "The buyer should send notice and reserve its rights before ending the agreement.");
  seed(dirWords, shortRevised, REVIEW_TEXT);
  const resWords = run("compile.mjs", [dirWords]);
  assert.equal(resWords.status, 1);
  assert.match(resWords.stderr, /词数/);
  assert.ok(!existsSync(join(dirWords, "交付")));
});

test("卡片不足 4 张退出 1", () => {
  const dir = example();
  const cardRe = /\\card\{[^{}]*\}\{[^{}]*\}\n?/g;
  let notes = read(dir, "notes.md");
  const matches = [...notes.matchAll(cardRe)];
  for (const m of matches.slice(0, 2)) notes = notes.replace(m[0], "");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /卡片/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "english.json")));
});

test("同一英文术语出现两种中文译名退出 1 并指出术语", () => {
  const dir = example();
  const notes = read(dir, "notes.md") + "\n\\term{T8}{confidential information}{机密资料}{重复登记的同一术语。}{与 T1 译名冲突。}\n";
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /confidential information/);
  assert.match(res.stderr, /译名/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("悬空依据标记、not_found 充当依据、台账列数非法退出 1", () => {
  const dirDangling = example();
  write(
    dirDangling,
    "notes.md",
    read(dirDangling, "notes.md").replace("[S1@合同编]", "[S9@合同编]"),
  );
  const resDangling = run("compile.mjs", [dirDangling]);
  assert.equal(resDangling.status, 1);
  assert.match(resDangling.stderr, /S9/);
  assert.match(resDangling.stderr, /不存在/);
  assert.ok(!existsSync(join(dirDangling, "交付")));

  const dirNotFound = example();
  write(
    dirNotFound,
    "sources.md",
    read(dirNotFound, "sources.md").replace(/(\| S1 \| statute \|.*?\| )verified( \|)/, "$1not_found$2"),
  );
  const resNotFound = run("compile.mjs", [dirNotFound]);
  assert.equal(resNotFound.status, 1);
  assert.match(resNotFound.stderr, /not_found/);
  assert.ok(!existsSync(join(dirNotFound, "交付")));

  const dirBad = temp();
  const ref = example();
  write(dirBad, "notes.md", read(ref, "notes.md"));
  write(dirBad, "text.md", read(ref, "text.md"));
  write(dirBad, "sources.md", "| id | kind | title |\n|---|---|---|\n| S1 | statute | 示例 |\n");
  const resBad = run("compile.mjs", [dirBad]);
  assert.equal(resBad.status, 1);
  assert.match(resBad.stderr, /列数/);
  assert.ok(!existsSync(join(dirBad, "交付")));
});

test("CLI 用法与退出码：--help 退出 0，缺参与路径错误退出 2", () => {
  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);

  const missing = run("compile.mjs", []);
  assert.equal(missing.status, 2);

  const badDir = run("compile.mjs", [join(temp(), "no-such-dir")]);
  assert.equal(badDir.status, 2);
  assert.match(badDir.stderr, /任务目录不存在/);
});

test("TSV 渲染：表头三列，术语卡与问答卡逐行三列", () => {
  const dir = example();
  const result = compileTask(dir);
  const tsv = renderTsv(result).trim().split("\n");
  assert.equal(tsv[0], "#separator:tab");
  assert.equal(tsv[2], "#columns:Front\tBack\tTags");
  assert.equal(tsv.length, 3 + result.terms.length + result.cards.length);
  for (const row of tsv.slice(3)) {
    const cols = row.split("\t");
    assert.equal(cols.length, 3);
    assert.ok(cols[0].length > 0);
    assert.ok(cols[1].length > 0);
    assert.ok(cols[2].startsWith("lex-legal-english"));
  }
});
