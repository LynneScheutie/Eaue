import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const GENRES = ["演讲稿", "致辞", "主持词", "讲话稿", "议论文", "时评", "叙事散文", "随笔", "科普说明", "书评影评", "其他"];
export const LANGUAGES = ["zh", "en", "ja", "ko", "mixed"];
export const PACE_BY_LANG = { zh: 220, en: 140, ja: 300, ko: 280, mixed: 220 };
export const SPEECH_LIKE = new Set(["演讲稿", "致辞", "主持词", "讲话稿"]);
export const PACE = { 演讲稿: 220, 致辞: 200, 主持词: 240, 讲话稿: 200, 叙事散文: 300, 其他: 220 };

export function normalizeLanguage(value) {
  const lang = String(value ?? "zh").trim().toLowerCase();
  return LANGUAGES.includes(lang) ? lang : "zh";
}

export const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const read = (file) => readFileSync(file, "utf8").replace(/^\uFEFF/u, "");
export const readJson = (file) => JSON.parse(read(file));

const isHan = (ch) => /\p{Script=Han}/u.test(ch);
const isKana = (ch) => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch);
const isHangul = (ch) => /\p{Script=Hangul}/u.test(ch);

// 汉字、假名、韩文音节、数字各计 1，英文按词计；标点与空白不计。
export function countText(text) {
  let units = 0;
  for (const ch of text) {
    if (isHan(ch) || isKana(ch) || isHangul(ch) || /[0-9]/u.test(ch)) units += 1;
  }
  const latin = text.match(/[A-Za-z][A-Za-z'’-]*/gu);
  return units + (latin ? latin.length : 0);
}

const CITE = /\[(S\d+)(?:@([^\]\n]+))?\]/gu;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

// 中文/日文/韩文换行直接相接；拉丁字母之间补一个空格，避免英文单词粘连。
function joinLines(lines) {
  return lines.reduce((acc, line) => {
    if (!acc) return line;
    return acc + (CJK.test(acc.at(-1)) || CJK.test(line[0]) ? "" : " ") + line;
  }, "");
}

export function segments(text) {
  const out = [];
  let last = 0;
  for (const match of text.matchAll(CITE)) {
    if (match.index > last) out.push({ text: text.slice(last, match.index) });
    out.push({ cite: { id: match[1], locator: (match[2] ?? "").trim() } });
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out.filter((part) => part.cite || part.text.trim());
}

export function parseArticle(text, file = "article.txt") {
  const lines = text.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n").split("\n");
  const meta = {};
  const sections = [];
  let current = null;
  let buffer = [];
  let bufferLine = 0;
  let headerOpen = true;

  const flush = () => {
    if (!buffer.length) return;
    if (!current) throw new Error(`${file}:${bufferLine} 正文须先写「# 小节」`);
    current.blocks.push({ type: "p", text: joinLines(buffer).trim(), line: bufferLine });
    buffer = [];
  };

  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    const no = index + 1;
    if (!line) { flush(); continue; }
    if (line.startsWith("//")) continue;
    if (headerOpen && !current && line.startsWith("@")) {
      const match = /^@([^\s]+)\s+(.+)$/u.exec(line);
      if (!match) throw new Error(`${file}:${no} 头部字段写成「@字段 值」`);
      meta[match[1].toLowerCase()] = match[2].trim();
      continue;
    }
    if (line.startsWith("#")) {
      flush();
      headerOpen = false;
      const heading = line.replace(/^#+\s*/u, "").trim();
      if (!heading) throw new Error(`${file}:${no} 小节标题为空`);
      const [title, kicker = ""] = heading.split("｜").map((part) => part.trim());
      current = { heading: title, kicker, blocks: [] };
      sections.push(current);
      continue;
    }
    if (line.startsWith(">")) {
      flush();
      const quote = line.replace(/^>\s?/u, "").trim();
      if (!quote) throw new Error(`${file}:${no} 引文块为空`);
      if (!current) throw new Error(`${file}:${no} 引文须在小节内`);
      current.blocks.push({ type: "quote", text: quote, line: no });
      continue;
    }
    if (line.startsWith("-")) {
      flush();
      const item = line.replace(/^-\s?/u, "").trim();
      if (!item) throw new Error(`${file}:${no} 列表项为空`);
      if (!current) throw new Error(`${file}:${no} 列表须在小节内`);
      const last = current.blocks.at(-1);
      if (last?.type === "list") last.items.push(item);
      else current.blocks.push({ type: "list", items: [item], line: no });
      continue;
    }
    if (!buffer.length) bufferLine = no;
    buffer.push(line);
  }
  flush();

  if (!meta.title) throw new Error(`${file} 缺少 @title`);
  if (!sections.length) throw new Error(`${file} 至少需要一个「# 小节」`);
  for (const section of sections) {
    if (!section.blocks.some((block) => block.type === "p")) throw new Error(`${file} 「${section.heading}」没有正文段落`);
  }
  return { meta, sections };
}

export function parseSources(text, file = "sources.md") {
  const sources = new Map();
  let current = null;
  for (const [index, raw] of text.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n").split("\n").entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("//")) continue;
    const head = /^##\s*(S\d+)/u.exec(line);
    if (head) {
      current = { id: head[1], fields: {} };
      sources.set(current.id, current);
      continue;
    }
    if (!current) continue;
    const field = /^-\s*([^：:]+)[：:]\s*(.*)$/u.exec(line);
    if (!field) throw new Error(`${file}:${index + 1} 台账行写成「- 字段：值」`);
    current.fields[field[1].trim()] = field[2].trim();
  }
  return sources;
}

export function loadTask(dir) {
  const articleFile = join(dir, "article.txt");
  if (!existsSync(articleFile)) throw new Error("任务目录缺少 article.txt");
  const articleText = read(articleFile);
  const article = parseArticle(articleText, "article.txt");
  const sourcesFile = join(dir, "sources.md");
  const sources = existsSync(sourcesFile) ? parseSources(read(sourcesFile), "sources.md") : new Map();
  const outlineFile = join(dir, "outline.json");
  const outline = existsSync(outlineFile) ? readJson(outlineFile) : null;
  const jobFile = join(dir, "job.json");
  const job = existsSync(jobFile) ? readJson(jobFile) : null;
  return { dir, articleText, article, sources, outline, job };
}

export function pace(job, genre, lang = "zh") {
  const value = Number(job?.pace);
  if (Number.isFinite(value) && value > 0) return value;
  if (normalizeLanguage(lang) !== "zh") return PACE_BY_LANG[normalizeLanguage(lang)];
  return PACE[genre] ?? (SPEECH_LIKE.has(genre) ? 220 : 300);
}

export function sourceNote(source, locator) {
  const f = source.fields;
  const author = f["作者"] || f["机构"];
  const title = f["题名"] || f["标题"] || "";
  const place = f["出处"] || f["出版"] || "";
  const date = f["日期"] || f["年"] || "";
  const link = f["链接"] || "";
  const head = [author, title && `《${title}》`, place, date].filter(Boolean).join("，");
  const tail = [locator, link].filter(Boolean).join("，");
  return [head, tail].filter(Boolean).join("，") + "。";
}

export function compileTask(dir) {
  const task = loadTask(dir);
  const { meta, sections } = task.article;
  const genre = meta.genre || task.job?.genre || "其他";
  const language = normalizeLanguage(meta.language || task.job?.language);
  const unit = language === "en" ? "words" : "字";
  const speed = pace(task.job, genre, language);
  const warnings = [];
  const citations = [];
  const seen = new Map();

  for (const section of sections) {
    section.chars = 0;
    for (const block of section.blocks) {
      const items = block.type === "list" ? block.items : [block.text];
      // 每段（列表每项）一组 segments，渲染时按 block.type 取用。
      block.segments = items.map((item) => segments(item));
      block.chars = items.reduce((sum, item) => sum + countText(item.replace(CITE, "")), 0);
      for (const parts of block.segments) {
        for (const part of parts) {
          if (!part.cite) continue;
          const { id, locator } = part.cite;
          const key = id + "|" + locator;
          if (!seen.has(key)) {
            const record = { n: seen.size + 1, id, locator, source: task.sources.get(id) ?? null };
            seen.set(key, record);
            citations.push(record);
          }
        }
      }
      section.chars += block.chars;
    }
  }

  const chars = sections.reduce((sum, section) => sum + section.chars, 0);
  const minutes = chars / speed;

  for (const record of citations) {
    const source = record.source;
    if (!source) throw new Error(`正文引用了 ${record.id}，sources.md 中不存在`);
    if (!source.fields["题名"] && !source.fields["标题"]) throw new Error(`${record.id} 缺少「题名」`);
    const verified = source.fields["核验"] ?? "";
    if (!/^pass\b/iu.test(verified)) throw new Error(`${record.id} 尚未通过核验（核验需以 pass 开头）`);
    record.note = sourceNote(source, record.locator);
    if (!record.locator) warnings.push(`${record.id} 引用没有定位`);
  }
  for (const [id, source] of task.sources) {
    if (!seen.has(id) && !/^(pass|pending)/iu.test(source.fields["核验"] ?? "")) {
      warnings.push(`${id} 未核验且未被引用`);
    }
  }

  if (!SPEECH_LIKE.has(genre) && !meta.minutes && !task.job?.minutes) warnings.push("非演讲类建议给出目标字数");

  if (task.outline?.sections && task.outline.sections.length !== sections.length) {
    warnings.push(`大纲 ${task.outline.sections.length} 节，正文 ${sections.length} 节`);
  } else if (task.outline?.sections) {
    for (const [index, plan] of task.outline.sections.entries()) {
      const actual = sections[index].chars;
      const target = Number(plan.words);
      if (!Number.isFinite(target) || !target) continue;
      if (Math.abs(actual - target) / target > 0.25) warnings.push(`「${sections[index].heading}」${actual} ${unit}，与大纲 ${target} ${unit}偏差超过 25%`);
    }
  }

  const targetWords = Number(task.job?.words ?? task.outline?.total_words ?? meta.words);
  if (Number.isFinite(targetWords) && targetWords > 0 && Math.abs(chars - targetWords) / targetWords > 0.10) {
    warnings.push(`正文 ${chars} ${unit}，与目标 ${targetWords} ${unit}偏差超过 10%`);
  }
  const targetMinutes = Number(task.job?.minutes ?? meta.minutes);
  if (Number.isFinite(targetMinutes) && targetMinutes > 0 && Math.abs(minutes - targetMinutes) / targetMinutes > 0.15) {
    warnings.push(`预计 ${minutes.toFixed(1)} 分钟，与目标 ${targetMinutes} 分钟偏差超过 15%`);
  }

  return {
    job: task.job,
    title: task.job?.title || meta.title,
    subtitle: meta.subtitle || "",
    author: meta.author || "",
    genre,
    venue: meta.venue || "",
    date: meta.date || "",
    language,
    unit,
    sections,
    citations,
    stats: { chars, minutes: Number(minutes.toFixed(2)), pace: speed, unit },
    fingerprint: sha256(task.articleText),
    warnings,
  };
}

export function bylineText(job, article) {
  return [article.author, job?.author].find((value) => value && value.trim()) ?? "";
}

export function safeName(title) {
  const cleaned = title.replace(/[\\/:*?"<>|\p{Cc}]/gu, " ").replace(/\s+/gu, " ").trim();
  return cleaned.length > 80 ? cleaned.slice(0, 80) + "等" : cleaned;
}