import { readFileSync, writeFileSync, copyFileSync, constants, mkdtempSync, rmSync, mkdirSync, renameSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { sha256 } from "./paper-snapshot.mjs";
import { readPaper, fullTitle } from "./evidence.mjs";
import { applyProsePatch, bodyParagraphs, chooseTopic, makeSample, seedMarkdown } from "./sampling.mjs";
import { parseTex } from "./tex-paper.mjs";

const read = (file) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/u, ""));
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const nonempty = (value) => typeof value === "string" && value.trim().length > 0;

// A .tex draft is parsed into the same shape research.json has, so sampling is unchanged.
const openDraft = (file) => /\.tex$/iu.test(file)
  ? parseTex(readFileSync(file, "utf8").replace(/^\uFEFF/u, ""), file)
  : read(file);

export function validateRequest({ topic, words, mode = "new", title, ppt, html }, confirmed = false) {
  if (!nonempty(topic) || /[\r\n]/u.test(topic) || !Number.isSafeInteger(words) || words < 1) {
    throw new Error("须输入题目及正整数字数，缺一停止");
  }
  if (mode !== "new" && mode !== "existing") throw new Error("mode 须为 new 或 existing");
  if (confirmed && (!nonempty(title) || /[\r\n]/u.test(title) || typeof ppt !== "boolean" || typeof html !== "boolean")) {
    throw new Error("缺少选定题目、PPT 或 HTML 选项");
  }
}

function proof(row, label) {
  if (!row || row.status !== "pass" || !nonempty(row.evidence) || !nonempty(row.finding)) {
    throw new Error(label + " 缺少通过的核验记录、检查依据或发现");
  }
}

export function verifyAudit(paper, audit) {
  for (const claim of paper.claims.values()) {
    for (const { source, locator, relation } of claim.evidence) {
      const record = audit.sources?.[source.id];
      proof(record?.identity, source.id + " 第一轮（文献身份）");
      proof(record?.edition, source.id + " 第二轮（署名与版本）");
      const check = Array.isArray(audit.pinpoints) && audit.pinpoints.find((r) =>
        r.claim === claim.id && r.source === source.id && r.locator === locator && r.relation === relation);
      proof(check, claim.id + "/" + source.id + " 第三轮（原文与引注）");
      if (["official_account", "public_account"].includes(source.news?.channel)) {
        const outcome = check.outcome;
        if (!nonempty(outcome?.result) || !nonempty(outcome.locator) ||
            !claim.evidence.some((e) => e.source.id === outcome.source && !e.source.news &&
              e.source.access === "fulltext" && e.locator === outcome.locator)) {
          throw new Error(claim.id + " 的公开社交媒体消息缺少可定位的独立原始结局证明");
        }
      }
    }
  }
}

function validateRounds(jobDir, rounds, job) {
  if (!Array.isArray(rounds) || rounds.length !== (job.mode === "existing" ? 2 : 1)) {
    throw new Error("生成任务须有一轮抽样，已有文章须有两轮");
  }
  return rounds.map(({ snapshot, plan }) => {
    const paper = read(resolve(jobDir, snapshot));
    const actual = read(resolve(jobDir, plan));
    if (!Number.isInteger(actual.oldSeed)) throw new Error("抽样计划缺少旧种子");
    if (fullTitle(paper) !== job.title || !isDeepStrictEqual(makeSample(paper, actual.oldSeed), actual)) {
      throw new Error("抽样题目、正文或种子记录无法复现 " + plan);
    }
    return actual;
  });
}

async function exportJob(jobFile, paperFile, target, flags) {
  const job = read(jobFile);
  const jobDir = dirname(resolve(jobFile));
  validateRequest(job, true);
  const paper = readPaper(read(paperFile));
  if (fullTitle(paper) !== job.title || paper.targetWords !== job.words) throw new Error("定稿题目或目标字数与任务不一致");
  const audit = read(resolve(jobDir, job.audit));
  if (audit.paper_sha256 !== sha256(readFileSync(paperFile))) throw new Error("核验记录与最终稿指纹不符");
  verifyAudit(paper, audit);
  const samples = validateRounds(jobDir, job.rounds, job);
  if (job.ppt) {
    if (!nonempty(job.pptx) || !/\.pptx$/iu.test(job.pptx)) throw new Error("所选 PPT 尚未生成");
    const { OOXMLZip } = await import("../vendor/docx.mjs");
    const zip = await OOXMLZip.loadAsync(readFileSync(resolve(jobDir, job.pptx)));
    if (!zip.file("ppt/presentation.xml") || !zip.file(/^ppt\/slides\/slide\d+\.xml$/u).length) {
      throw new Error("PPTX 缺少演示文稿或幻灯片");
    }
  }
  const output = resolve(target);
  if (existsSync(output)) throw new Error("交付路径已经存在 " + output);
  mkdirSync(dirname(output), { recursive: true });
  const stage = mkdtempSync(join(dirname(output), ".eaue-job-"));
  const files = join(stage, "delivery");
  try {
    const script = fileURLToPath(new URL("./build-paper.mjs", import.meta.url));
    const result = spawnSync(process.execPath, [script, resolve(paperFile), files,
      ...(!job.html ? ["--no-mindmap"] : []), ...flags], { stdio: "inherit" });
    if (result.status !== 0) throw result.error ?? new Error("Word 导出失败");
    writeFileSync(join(files, "抽样种子.md"), seedMarkdown(samples), { flag: "wx" });
    if (job.ppt) copyFileSync(resolve(jobDir, job.pptx), join(files, "论文汇报.pptx"), constants.COPYFILE_EXCL);
    if (existsSync(output)) throw new Error("交付路径已经存在 " + output);
    renameSync(files, output);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

function assertArgs(args, expected) {
  if (args.length !== expected || args.some((s) => !s)) throw new Error("参数不足或过多。见 references/workflow.md");
}

async function main([cmd, ...args]) {
  if (cmd === "request") {
    assertArgs(args, 1);
    validateRequest(read(args[0]));
  } else if (cmd === "choose") {
    assertArgs(args, 2);
    validateRequest(read(args[0]));
    console.log(chooseTopic(read(args[1])));
  } else if (cmd === "paragraphs") {
    assertArgs(args, 1);
    console.log(JSON.stringify(bodyParagraphs(read(args[0]))));
  } else if (cmd === "sample") {
    assertArgs(args, 2);
    save(args[1], makeSample(openDraft(args[0])));
  } else if (cmd === "apply") {
    if (![3, 4].includes(args.length)) throw new Error("apply 需要输入、补丁、输出及可选抽样计划");
    const [input, edits, output, plan] = args;
    const paper = openDraft(input);
    const sample = plan ? read(plan) : null;
    if (sample && (!Number.isInteger(sample.oldSeed) || !isDeepStrictEqual(makeSample(paper, sample.oldSeed), sample))) {
      throw new Error("抽样计划与正文不一致");
    }
    save(output, applyProsePatch(paper, read(edits), sample));
  } else if (cmd === "export") {
    const [job, paper, out, ...flags] = args;
    if (!job || !paper || !out || flags.some((flag) => !["--offline", "--layout-verified"].includes(flag))) {
      throw new Error("export 需要 job.json、research.json、输出目录");
    }
    await exportJob(job, paper, out, flags);
  } else {
    throw new Error("可用命令 request / choose / paragraphs / sample / apply / export");
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
