import { mkdtempSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { parseArgs, isDeepStrictEqual } from "node:util";
import { fullTitle } from "./evidence.mjs";
import { validateRequest } from "./workflow.mjs";
import { applyProsePatch, hash, makeSample } from "./sampling.mjs";
import { assertPatchSafe, parseTex, renderTex } from "./tex-paper.mjs";

const stages = ["plan", "sources", "draft", "revise", "delivery"];
const read = (path) => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/u, ""));
const emit = (value) => console.log(JSON.stringify(value));

function write(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
}

function inside(root, name) {
  if (!name || isAbsolute(name)) throw new Error("请使用任务目录内的相对路径");
  const path = realpathSync(resolve(root, name));
  const rel = relative(root, path);
  if (!rel || rel === ".." || rel.startsWith("../") || rel.startsWith("..\\") || isAbsolute(rel)) {
    throw new Error("不能读取任务目录外的文件");
  }
  return path;
}

function openTask(directory) {
  const root = realpathSync(directory);
  const request = read(inside(root, "request.json"));
  validateRequest(request);
  return { root, request, read: (name) => read(inside(root, name)) };
}

function start(parent, requestFile) {
  const request = read(requestFile);
  validateRequest(request);
  const root = resolve(parent);
  mkdirSync(root, { recursive: true });
  const task = mkdtempSync(join(realpathSync(root), "eaue-"));
  try {
    write(join(task, "request.json"), { topic: request.topic, words: request.words, mode: request.mode ?? "new" });
    write(join(task, "checkpoint.json"), {
      stage: request.mode === "existing" ? "revise" : "plan",
      next: request.mode === "existing" ? "第 13 步：导入已指定的文章，开始第一轮润色。" : "第 1 步：确认题目、目标字数和任务目录。",
      files: [],
      issues: [],
    });
  } catch (error) {
    rmSync(task, { recursive: true, force: true });
    throw error;
  }
  console.log(task);
}

function checkpoint(task, stage, file) {
  const { next, files = [], issues = [] } = task.read(file);
  const short = (s) => typeof s === "string" && s.trim() && s.length <= 600;
  if (!stages.includes(stage) || !short(next) || !Array.isArray(files) || !Array.isArray(issues) ||
      !files.every(short) || !issues.every(short) || JSON.stringify({ next, files, issues }).length > 2400) {
    throw new Error("检查点只包含简短的下一步、文件路径和未决事项");
  }
  for (const file of files) inside(task.root, file);
  const temp = mkdtempSync(join(task.root, ".checkpoint-"));
  try {
    write(join(temp, "checkpoint.json"), { stage, next, files, issues });
    renameSync(join(temp, "checkpoint.json"), join(task.root, "checkpoint.json"));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function index(value, label) {
  if (!/^\d+$/u.test(value ?? "") || !Number.isSafeInteger(Number(value))) throw new Error(label + "须为非负整数");
  return Number(value);
}

function chapterBrief(data, section) {
  const chapter = data.sections?.[section];
  if (!chapter) throw new Error("章节不存在");
  const { heading, purpose, words } = chapter;
  const terms = Object.fromEntries(Object.entries(data.terms ?? {}).filter(([term]) =>
    !Array.isArray(chapter.terms) || chapter.terms.includes(term)));
  return { title: data.title, question: data.question, thesis: data.thesis, terms,
    chapter: { number: section, heading, purpose, words } };
}

const passed = (row) => row?.status === "pass" && Boolean(row.evidence?.trim?.()) && Boolean(row.finding?.trim?.());

function sourceReady(source, proof) {
  return passed(proof?.identity) && passed(proof?.edition) &&
    proof.source_sha256 === hash(JSON.stringify(source));
}

function sourceStatus(sources, audit) {
  return sources.reduce((status, source) => {
    status[sourceReady(source, audit.sources?.[source.id]) ? "reusable" : "pending"].push(source.id);
    return status;
  }, { reusable: [], pending: [] });
}

function evidence(task, sourceFile, auditFile, section) {
  const sources = new Map(task.read(sourceFile).map((source) => [source.id, source]));
  const audit = task.read(auditFile);
  const ready = new Map();
  const chapter = { verified: [], withheld: 0 };
  for (const note of audit.pinpoints ?? []) {
    if (note.section !== section) continue;
    const source = sources.get(note.source);
    if (!ready.has(note.source)) ready.set(note.source, Boolean(source && sourceReady(source, audit.sources?.[note.source])));
    if (!ready.get(note.source) || !passed(note) ||
        !note.locator?.trim?.() || !note.claim?.trim?.() || !["support", "qualify", "counter"].includes(note.relation)) {
      chapter.withheld++;
      continue;
    }
    const { id, authors, title, edition, translators, published, access } = source;
    chapter.verified.push({ source: id, authors, title, edition, translators, published, access,
      claim: note.claim, locator: note.locator, relation: note.relation, finding: note.finding });
  }
  return chapter;
}

const isTex = (file) => /\.tex$/iu.test(file);

// A .tex draft is parsed into the same shape research.json has, so sampling and pagination
// work unchanged. Only the writing surface differs.
function openPaper(task, file) {
  if (!isTex(file)) return { paper: task.read(file), tex: null };
  return { paper: parseTex(readFileSync(inside(task.root, file), "utf8"), file), tex: file };
}

function row(parts, section, paragraph, editable) {
  return { section, paragraph, fragments: parts.map((part, fragment) => ({
    fragment, text: typeof part === "string" ? part : part.text,
    editable: editable && part.type !== "quote",
  })) };
}

function checkedPlan(task, paper, file) {
  if (!file) return null;
  const plan = task.read(file);
  if (!Number.isInteger(plan.oldSeed) || !isDeepStrictEqual(makeSample(paper, plan.oldSeed), plan)) {
    throw new Error("抽样计划与当前稿不一致");
  }
  return plan;
}

function apply(task, paperFile, patchFile, outputFile, planFile) {
  if (isAbsolute(outputFile)) throw new Error("请使用任务目录内的相对路径");
  const parent = dirname(outputFile);
  const dest = join(parent === "." ? task.root : inside(task.root, parent), basename(outputFile));
  const { paper, tex } = openPaper(task, paperFile);
  const plan = checkedPlan(task, paper, planFile);
  const edits = task.read(patchFile);
  if (!tex) {
    write(dest, applyProsePatch(paper, edits, plan));
    return;
  }
  // Patches address the parsed fragments. Rewrite the fragment text and re-render the whole
  // file, so the citation commands stay exactly as the model wrote them.
  const seen = new Set();
  for (const { section, paragraph, fragment, text } of edits) {
    const id = [section, paragraph, fragment].join("/");
    const parts = paper.sections?.[section]?.paragraphs?.[paragraph];
    const part = parts?.[fragment];
    if (part === undefined) throw new Error(`越界或不可编辑的片段 ${id}`);
    if (seen.has(id)) throw new Error(`重复的片段 ${id}`);
    if (plan && !plan.paragraphs.some((entry) => entry.section === section && entry.paragraph === paragraph)) {
      throw new Error(`片段 ${id} 不在抽样范围内`);
    }
    if (part?.type === "quote") throw new Error(`不能改写直接引文 ${id}`);
    if (typeof text !== "string" || !text.trim() || /[\r\n]/u.test(text)) throw new Error(`片段 ${id} 的新文本无效`);
    const before = typeof part === "string" ? part : part.text;
    assertPatchSafe(before, text, id);
    seen.add(id);
    if (typeof part === "string") parts[fragment] = text;
    else part.text = text;
  }
  writeFileSync(dest, renderTex(paper), { flag: "wx" });
}

function prose(task, paperFile, section, planFile) {
  const { paper } = openPaper(task, paperFile);
  const chapter = paper.sections?.[section];
  if (!chapter) throw new Error("章节不存在");
  let targets = chapter.paragraphs.map((_, i) => i);
  const plan = checkedPlan(task, paper, planFile);
  if (plan) {
    targets = plan.paragraphs.filter((entry) => entry.section === section).map((entry) => entry.paragraph);
  }
  const selected = new Set(targets);
  return { title: fullTitle(paper), heading: chapter.heading, section, count: chapter.paragraphs.length,
    chunks: targets.map((paragraph) => {
      const entries = [];
      for (const nearby of [paragraph - 1, paragraph + 1]) {
        if (plan && chapter.paragraphs[nearby] && !selected.has(nearby)) {
          entries.push(row(chapter.paragraphs[nearby], section, nearby, false));
        }
      }
      return { target: row(chapter.paragraphs[paragraph], section, paragraph, true), context: entries };
    }) };
}

function bounded(value, max) {
  if (JSON.stringify(value).length > max) throw new Error("内容超过视图预算。缩短摘要或为单条阅读提高 --max-chars");
  return value;
}

function compactProsePage(page) {
  const context = new Map();
  const items = page.items.map(({ target, context: neighbors }) => ({
    target,
    context: neighbors.map((neighbor) => {
      context.set(neighbor.paragraph, neighbor);
      return neighbor.paragraph;
    }),
  }));
  const compact = { ...page, items, context: [...context.values()] };
  return JSON.stringify(compact).length < JSON.stringify(page).length ? compact : page;
}

function page(entries, offset, count, max, metadata, format = (value) => value) {
  if (offset > entries.length) throw new Error("分页位置超过条目数");
  const page = { ...metadata, total: entries.length, items: [], nextOffset: null };
  for (let i = offset; i < entries.length && page.items.length < count; i++) {
    const candidate = { ...page, items: [...page.items, entries[i]], nextOffset: i + 1 < entries.length ? i + 1 : null };
    const formatted = format(candidate);
    if (JSON.stringify(formatted).length > max) {
      if (!page.items.length) bounded(formatted, max);
      break;
    }
    Object.assign(page, candidate);
  }
  return bounded(format(page), max);
}

function main([command, ...args]) {
  if (command === "init" && args.length === 2) return start(...args);
  const commands = { resume: 1, checkpoint: 3, brief: 3, "source-digests": 2, "source-status": 3, evidence: 4, prose: 3, apply: 4 };
  if (!Object.hasOwn(commands, command)) throw new Error("使用 init / resume / checkpoint / brief / source-digests / source-status / evidence / prose / apply");
  const { positionals, values } = parseArgs({
    args, allowPositionals: true, options: {
      offset: { type: "string", default: "0" },
      limit: { type: "string", default: "8" },
      "max-chars": { type: "string", default: "6000" },
      plan: { type: "string" },
      compact: { type: "boolean" },
    },
  });
  if (positionals.length !== commands[command]) throw new Error("参数不符。见阶段说明");
  const [directory, a, b, c] = positionals;
  const task = openTask(directory);
  const max = index(values["max-chars"], "字符预算");
  if (command === "resume") return emit(bounded({ request: task.request, ...task.read("checkpoint.json") }, max));
  if (command === "checkpoint") return checkpoint(task, a, b);
  if (command === "apply") return apply(task, a, b, c, values.plan);
  if (command === "brief") return emit(bounded(chapterBrief(task.read(a), index(b, "章号")), max));
  if (command === "source-digests") {
    return emit(Object.fromEntries(task.read(a).map((s) => [s.id, hash(JSON.stringify(s))])));
  }
  if (command === "source-status") return emit(bounded(sourceStatus(task.read(a), task.read(b)), max));
  const offset = index(values.offset, "分页位置");
  const limit = index(values.limit, "每页条目数");
  if (!limit) throw new Error("每页至少一条");
  if (command === "evidence") {
    const { verified, withheld } = evidence(task, a, b, index(c, "章号"));
    return emit(page(verified, offset, limit, max, { withheld }));
  }
  const { chunks, ...metadata } = prose(task, a, index(b, "章号"), values.plan);
  emit(page(chunks, offset, limit, max, metadata, values.compact && values.plan ? compactProsePage : undefined));
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
