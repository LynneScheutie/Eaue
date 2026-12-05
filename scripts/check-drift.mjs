import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readPaper } from "./evidence.mjs";
import { matchesOutput, SCRIPT_VERSION, scriptHash, sha256, submissionFilename } from "./paper-snapshot.mjs";

// Align unchanged paragraphs first, so one insertion does not shift every later comparison.
function reportDifferences(expected, actual, label) {
  if (expected.length === actual.length && expected.every((text, i) => text === actual[i])) return false;
  const common = Array.from({ length: expected.length + 1 }, () => new Uint32Array(actual.length + 1));
  for (let a = expected.length - 1; a >= 0; a--) {
    for (let b = actual.length - 1; b >= 0; b--) {
      common[a][b] = expected[a] === actual[b] ? 1 + common[a + 1][b + 1] : Math.max(common[a + 1][b], common[a][b + 1]);
    }
  }
  let a = 0, b = 0, startA = 0, startB = 0;
  const reportBlock = () => {
    const oldLines = expected.slice(startA, a);
    const newLines = actual.slice(startB, b);
    for (let i = 0; i < Math.max(oldLines.length, newLines.length); i++) {
      const at = [];
      if (i < oldLines.length) at.push(`预期第 ${startA + i + 1} 段`);
      if (i < newLines.length) at.push(`实际第 ${startB + i + 1} 段`);
      console.error(`${label}（${at.join("，")}）`);
      if (i < oldLines.length) console.error(`- ${oldLines[i]}`);
      if (i < newLines.length) console.error(`+ ${newLines[i]}`);
    }
  };
  while (a < expected.length && b < actual.length) {
    if (expected[a] === actual[b]) {
      reportBlock();
      startA = ++a;
      startB = ++b;
    } else if (common[a + 1][b] >= common[a][b + 1]) a++;
    else b++;
  }
  a = expected.length;
  b = actual.length;
  reportBlock();
  return true;
}

async function checkWord(output, paper, eastAsia, hash, filename, options) {
  const [{ renderDocx }, { readDocxText }] = await Promise.all([import("./render-docx.mjs"), import("./docx-text.mjs")]);
  const [expected, actual] = await Promise.all([
    renderDocx(paper, eastAsia, options).then(readDocxText),
    readDocxText(readFileSync(join(output, filename))),
  ]);
  let drift = reportDifferences(expected.paragraphs, actual.paragraphs, `${filename} 文档段落`);
  const notes = new Set([...Object.keys(expected.footnotes), ...Object.keys(actual.footnotes)]);
  for (const id of notes) {
    const different = reportDifferences(expected.footnotes[id] ?? [], actual.footnotes[id] ?? [], `${filename} 脚注 ${id}`);
    drift ||= different;
  }
  if (drift) process.exitCode = 1;
  else if (sha256(JSON.stringify(actual)) !== hash) {
    throw new Error(`${filename} 的文本 SHA-256 与构建清单不一致`);
  } else {
    console.log(`${filename} 的正文、文末段落与脚注均与 paper.json 一致。`);
  }
}

async function run() {
  const args = process.argv.slice(2);
  const full = args[0] === "--full";
  if (full) args.shift();
  if (args.length !== 1) throw new Error("使い方：node scripts/check-drift.mjs [--full] 出力先");
  const output = resolve(args[0]);
  const input = readFileSync(join(output, "paper.json"));
  const manifest = JSON.parse(readFileSync(join(output, "build-manifest.json"), "utf8"));
  if (![1, 2, 3, 4, 5].includes(manifest.schema_version) || typeof manifest.fonts?.east_asian !== "string" ||
      (manifest.schema_version >= 2 && typeof manifest.submission_word_text_sha256 !== "string")) {
    throw new Error("build-manifest.json の形式を確認してください");
  }
  if (sha256(input) !== manifest.paper_sha256) throw new Error("paper.json 的 SHA-256 与构建清单不一致");
  const sameRenderer = manifest.script_version === SCRIPT_VERSION && manifest.script_sha256 === scriptHash();
  if (!sameRenderer) {
    console.warn(`警告：当前脚本与构建时版本或指纹不同（构建时 ${manifest.script_version}，当前 ${SCRIPT_VERSION}）。`);
  }
  const paper = readPaper(JSON.parse(input.toString("utf8")), { publicSnapshot: true, legacySnapshot: manifest.schema_version < 5, warn: () => {} });
  if (!full && sameRenderer && matchesOutput(output, manifest, paper)) {
    console.log("paper.json、两版 Word 与构建时的文件和文本指纹均一致。");
    return;
  }
  const legacy = manifest.schema_version < 3;
  await checkWord(output, paper, manifest.fonts.east_asian, manifest.word_text_sha256, "论文.docx", { legacy });
  if (manifest.schema_version >= 2) {
    await checkWord(output, paper, manifest.fonts.east_asian,
      manifest.submission_word_text_sha256, submissionFilename(paper), { submission: true, legacy, includeResearchDetails: manifest.schema_version < 4 });
  }
}

try {
  await run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
