import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { compileTask, countText, SPEECH_LIKE } from "./core.mjs";

const plain = (parts) => parts.map((part) => (part.cite ? "" : part.text)).join("").trim();

const EMPTY_PHRASES = ["众所周知", "毋庸置疑", "不言而喻", "显而易见", "值得注意的是", "不难发现",
  "由此可见", "综上所述", "总而言之", "一言以蔽之", "赋能", "抓手", "闭环", "底层逻辑", "颗粒度", "组合拳"];
const EMPTY_PATTERNS = [
  { pattern: /随着[^。！？]{0,12}的发展/u, label: "随着……的发展" },
  { pattern: /在这个[^。！？]{0,12}的时代/u, label: "在这个……的时代" },
  { pattern: /不仅[^。！？]{0,20}更是/u, label: "不仅……更是" },
];

const sentences = (text) => text.split(/(?<=[。！？!?])/u).map((line) => line.trim()).filter(Boolean);

function collect(article) {
  const paragraphs = [];
  for (const section of article.sections) {
    for (const block of section.blocks) {
      if (block.type === "list") for (const parts of block.segments) paragraphs.push({ section: section.heading, text: plain(parts) });
      else paragraphs.push({ section: section.heading, text: plain(block.segments[0]) });
    }
  }
  return paragraphs;
}

export function lint(article) {
  const paragraphs = collect(article);
  const all = paragraphs.map((item) => item.text).join("");
  const allSentences = paragraphs.flatMap((item) => sentences(item.text));
  const findings = [];
  const push = (rule, level, message, sample) => findings.push({ rule, level, message, sample });

  const english = article.language === "en";
  const measure = english
    ? (text) => (text.match(/[A-Za-z][A-Za-z'’-]*/gu) ?? []).length
    : (text) => countText(text);
  const limit = english ? 30 : 60;
  const unit = english ? "words" : "字";
  for (const sentence of allSentences) {
    const length = measure(sentence);
    if (length > limit) push("长句", "warn", `单句 ${length} ${unit}`, sentence.slice(0, 40) + "…");
  }
  for (const paragraph of paragraphs) {
    if (countText(paragraph.text) > 300) push("长段", "info", `段落 ${countText(paragraph.text)} 字`, paragraph.text.slice(0, 30) + "…");
  }

  for (const phrase of EMPTY_PHRASES) {
    const hits = all.split(phrase).length - 1;
    if (hits) push("空话", "warn", `「${phrase}」${hits} 次`, phrase);
  }
  for (const { pattern, label } of EMPTY_PATTERNS) {
    const hits = all.match(new RegExp(pattern.source, "gu"));
    if (hits) push("空话", "warn", `${label} ${hits} 次`, hits[0]);
  }

  if (english) {
    const lower = all.toLowerCase();
    for (const phrase of ["it is important to note", "in today's world", "at the end of the day", "needless to say", "it goes without saying"]) {
      const hits = lower.split(phrase).length - 1;
      if (hits) push("空话", "warn", `「${phrase}」${hits} 次`, phrase);
    }
  }

  const first = all.split("首先").length - 1;
  const second = all.split("其次").length - 1;
  const last = all.split("最后").length - 1;
  if (first && second && last) push("机械三段", "warn", `首先 ${first}／其次 ${second}／最后 ${last}`, "改成内容推进");

  const passive = allSentences.filter((sentence) => sentence.includes("被")).length;
  if (allSentences.length && passive / allSentences.length > 0.2) {
    push("被动", "warn", `被动句 ${passive}/${allSentences.length}`, "改主动");
  }

  if (SPEECH_LIKE.has(article.genre) && article.language === "zh") {
    for (const match of all.matchAll(/[0-9]+[%&]|\.[0-9]+|[0-9]+\.[0-9]+/gu)) {
      push("数字格式", "warn", "不宜口读的写法", match[0]);
    }
    for (const match of all.matchAll(/[\u4e00-\u9fa5][,;:!?]/gu)) {
      push("标点", "warn", "中文后半角标点", match[0]);
    }
  }

  const grams = new Map();
  for (const sentence of allSentences) {
    const text = sentence.replace(/[^\p{Script=Han}]/gu, "");
    for (let i = 0; i + 4 <= text.length; i += 1) {
      const gram = text.slice(i, i + 4);
      grams.set(gram, (grams.get(gram) ?? 0) + 1);
    }
  }
  const repeated = [...grams].filter(([, count]) => count > 2).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (repeated.length) push("重复", "info", "四字串高频重复", repeated.map(([gram, count]) => `${gram}×${count}`).join(" "));

  const stats = {
    paragraphs: paragraphs.length,
    averagePara: Math.round(countText(all) / Math.max(1, paragraphs.length)),
    longestSentence: Math.max(0, ...allSentences.map((sentence) => countText(sentence))),
    passiveRatio: allSentences.length ? Number((passive / allSentences.length).toFixed(2)) : 0,
  };
  return { stats, findings };
}

const [dir, ...flags] = process.argv.slice(2);
if (dir && fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  try {
    const result = lint(compileTask(dir));
    if (flags.includes("--json")) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      const { stats } = result;
      console.log(`段落 ${stats.paragraphs}｜平均 ${stats.averagePara} 字｜最长句 ${stats.longestSentence} 字｜被动句占比 ${stats.passiveRatio}`);
      for (const item of result.findings) console.log(`[${item.rule}] ${item.message}：${item.sample}`);
      if (!result.findings.length) console.log("未发现语体问题。");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}