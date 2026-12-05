import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readGeneratedText } from "./docx-text.mjs";
import { readPaper } from "./evidence.mjs";
import { LAYOUT_NOTICE, matchesOutput, outputFingerprint, paperSnapshot, SCRIPT_VERSION, scriptHash, sha256 } from "./paper-snapshot.mjs";
import { DEFAULT_FONT, LATIN_FONT, renderDocx } from "./render-docx.mjs";
import { renderMap } from "./render-map.mjs";
import { verifySourceIdentities } from "./verify-sources.mjs";

export function submissionFilename(paper) {
  const title = paper.title.replace(/[\\/:*?"<>|]/gu, "_").trim();
  if (!title) throw new Error("文章题目不能为空，无法生成提交版文件名");
  return `${title}.docx`;
}

async function run() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      "east-asian-font": { type: "string", default: DEFAULT_FONT },
      "layout-verified": { type: "boolean", default: false },
      "no-mindmap": { type: "boolean", default: false },
      offline: { type: "boolean", default: false },
      "doi-cache": { type: "string" },
    },
  });
  if (positionals.length !== 2) {
    throw new Error("使い方：node scripts/build-paper.mjs research.json 出力先 [--east-asian-font NAME] [--layout-verified] [--no-mindmap] [--offline] [--doi-cache PATH]");
  }
  const [input, target] = positionals;
  const output = resolve(target);
  if (existsSync(output)) throw new Error(`出力先がすでに存在します。新しい場所を指定してください：${output}`);
  const rawInput = readFileSync(input);
  const paper = readPaper(JSON.parse(rawInput.toString("utf8").replace(/^\uFEFF/u, "")));
  const eastAsia = values["east-asian-font"].trim();
  if (!eastAsia) throw new Error("--east-asian-font にはフォント名を指定してください");
  const layoutVerified = values["layout-verified"];
  if (!layoutVerified && !paper.limitations.includes(LAYOUT_NOTICE)) paper.limitations.push(LAYOUT_NOTICE);
  const snapshot = JSON.stringify(paperSnapshot(paper), null, 2) + "\n";
  // Render directly from the public snapshot. Private paths stay in the verification pass.
  const published = readPaper(JSON.parse(snapshot), { publicSnapshot: true, warn: () => {} });
  const [doiVerification, word, submission, map] = await Promise.all([
    verifySourceIdentities(paper.sources, dirname(resolve(input)), {
      offline: values.offline, cachePath: values["doi-cache"],
    }),
    renderDocx(published, eastAsia),
    renderDocx(published, eastAsia, { submission: true }),
    values["no-mindmap"] ? null : renderMap(published),
  ]);
  const [researchText, submissionText] = await Promise.all([readGeneratedText(word), readGeneratedText(submission)]);
  for (const text of [researchText, submissionText]) {
    if (!text.paragraphs.length || Object.keys(text.footnotes).length !== paper.claims.size) {
      throw new Error("Word の本文または脚注の抽出に失敗しました");
    }
  }
  const manifest = {
    schema_version: 5,
    script_version: SCRIPT_VERSION,
    script_sha256: scriptHash(),
    input_sha256: sha256(rawInput),
    paper_sha256: sha256(snapshot),
    word_text_sha256: sha256(JSON.stringify(researchText)),
    submission_word_text_sha256: sha256(JSON.stringify(submissionText)),
    fonts: { latin: LATIN_FONT, east_asian: eastAsia },
    built_at: new Date().toISOString(),
    node_version: process.version,
    layout_verified: layoutVerified,
    doi_verification: doiVerification,
  };
  manifest.output_sha256 = outputFingerprint(manifest, word, submission);
  const parent = dirname(output);
  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(join(parent, ".eaue-"));
  try {
    writeFileSync(join(staging, "论文.docx"), word, { flag: "wx" });
    writeFileSync(join(staging, submissionFilename(paper)), submission, { flag: "wx" });
    if (map !== null) writeFileSync(join(staging, "论文思维导图.html"), map, { encoding: "utf8", flag: "wx" });
    writeFileSync(join(staging, "paper.json"), snapshot, { flag: "wx" });
    writeFileSync(join(staging, "build-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
    const saved = JSON.parse(readFileSync(join(staging, "build-manifest.json"), "utf8"));
    if (saved.paper_sha256 !== sha256(readFileSync(join(staging, "paper.json"))) || !matchesOutput(staging, saved, paper) ||
        (map !== null && sha256(map) !== sha256(readFileSync(join(staging, "论文思维导图.html"))))) {
      throw new Error("保存後の成果物が構築内容と一致しません");
    }
    if (existsSync(output)) throw new Error(`出力先がすでに存在します：${output}`);
    renameSync(staging, output);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  console.log(`${basename(output)}：本文 ${paper.bodyCount} 字、論点 ${paper.claims.size} 件、出典 ${paper.sources.size} 件。`);
  const density = [...paper.sectionStats]
    .sort((left, right) => left.claims / left.paragraphs - right.claims / right.paragraphs)
    .slice(0, 2)
    .map(({ heading, claims, paragraphs }) => `${heading}（論点 ${claims}／段落 ${paragraphs}）`);
  console.log(`論点密度の低い章：${density.join("、")}`);
  if (paper.proseNumbers.length) {
    const notable = paper.proseNumbers.filter(({ value }) => /[.%]/u.test(value));
    const samples = (notable.length ? notable : paper.proseNumbers).slice(0, 3).map(({ value }) => value).join("、");
    console.warn(`警告：散文に未登録の数値が ${paper.proseNumbers.length} 件あります（${samples} など）。数値は論点として登録し、脚注で出典を示してください。`);
  }
}

try {
  await run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
