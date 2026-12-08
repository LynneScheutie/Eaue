// paper.tex is the manuscript the model writes. research.json is a derived artifact that
// keeps the existing validators, DOCX renderer and drift check unchanged.
//
// Body markup (the only citation syntax the model types):
//   \claim{需要引注的句子。}\src{S3@第32页}          one source, one locator
//   \claim{句子。}\src{S3@第32页;S7@第40页}          several sources for one claim
//   \claim{句子。}\src{S3@第32页~qualify}            a qualifying or counter relation
//   \claim{推论句子。}\pre{C2,C5}                     an inference resting on earlier claims
//   \quote{逐字引文}\src{S3@第32页}                   a verbatim quotation
//   \label{短标签}                                    optional short label, after a claim
//   \note{扫描第8–9页}                                optional verification memo, after \src
//
// Everything else is ordinary prose. No preamble, no bibliography, no footnote text:
// citation strings are expanded by the renderer from the ledger.

export const TEX_VERSION = "1";

const esc = (s) => s.replace(/[\\{}%&#_$^~]/gu, (c) => "\\" + c);
const unesc = (s) => s.replace(/\\([\\{}%&#_$^~])/gu, "$1");

export function escapeTex(value) {
  return esc(value);
}

export function unescapeTex(value) {
  return unesc(value);
}

// Balanced-brace reader. Returns { value, end } where end is the index after the closing brace.
function readGroup(source, at, path) {
  let depth = 0;
  for (let i = at; i < source.length; i++) {
    const c = source[i];
    if (c === "\\") { i++; continue; }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return { value: source.slice(at + 1, i), end: i + 1 };
    }
  }
  throw new Error(`${path} 的命令括号没有闭合：${source.slice(at, at + 40)}`);
}

// Split a command argument on top-level separators, ignoring those inside nested braces.
function splitTop(value, separator) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === "\\") { i++; continue; }
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (depth === 0 && c === separator) {
      out.push(value.slice(start, i));
      start = i + 1;
    }
  }
  out.push(value.slice(start));
  return out.map((piece) => piece.trim()).filter(Boolean);
}

const isCommand = (source, i, name) =>
  source.startsWith("\\" + name, i) && source[i + name.length + 1] === "{";

const INLINE = ["claim", "quote", "src", "pre", "label", "note"];

const RELATIONS = new Set(["support", "qualify", "counter"]);

// "S3@第32页" or "S3@第32页~qualify": the tilde suffix carries the evidence relation.
function parseSourceList(value, path) {
  const refs = splitTop(value, ";").map((entry) => {
    const tilde = entry.lastIndexOf("~");
    const relation = tilde < 0 ? "support" : entry.slice(tilde + 1).trim();
    const body = tilde < 0 ? entry : entry.slice(0, tilde);
    if (!RELATIONS.has(relation)) {
      throw new Error(`${path} 的引注关系须为 support / qualify / counter，实际为 ${relation}`);
    }
    const at = body.indexOf("@");
    const source = (at < 0 ? body : body.slice(0, at)).trim();
    const locator = at < 0 ? "" : body.slice(at + 1).trim();
    if (!/^S[1-9]\d*$/u.test(source)) throw new Error(`${path} 的引注须写成 \\src{S1@第32页}，实际为 ${entry}`);
    return { source, locator, relation };
  });
  if (!refs.length) throw new Error(`${path} 的 \\src{} 为空`);
  return refs;
}

// Parse one paragraph of body text into the parts array research.json expects.
export function parseInline(text, path = "正文") {
  const parts = [];
  let prose = "";
  const flush = () => {
    if (prose.trim()) parts.push(unesc(prose));
    prose = "";
  };
  let i = 0;
  while (i < text.length) {
    const name = INLINE.find((candidate) => isCommand(text, i, candidate));
    if (!name) {
      if (text[i] === "\\" && /[\\{}%&#_$^~]/u.test(text[i + 1] ?? "")) { prose += text.slice(i, i + 2); i += 2; continue; }
      prose += text[i];
      i++;
      continue;
    }
    const { value, end } = readGroup(text, i + name.length + 1, path);
    if (name === "src") parts.push({ evidence: parseSourceList(value, path) });
    else if (name === "pre") {
      parts.push({
        premises: splitTop(value, ",").map((id) => {
          if (!/^C[1-9]\d*$/u.test(id)) throw new Error(`${path} 的 \\pre{} 须写成 \\pre{C2,C5}，实际为 ${id}`);
          return id;
        }),
      });
    } else if (name === "note") {
      parts.push({ __note: unesc(value) });
    } else {
      flush();
      if (name === "quote") parts.push({ type: "quote", text: unesc(value) });
      else if (name === "label") parts.push({ __label: unesc(value) });
      else parts.push({ __claim: unesc(value) });
    }
    i = end;
  }
  flush();
  return parts;
}

// A claim stays open until a prose run, the next claim or the paragraph end closes it, so
// \pre and \src can both annotate the same claim.
function assemble(parts, path) {
  const out = [];
  let open = null;
  const close = () => {
    if (!open) return;
    if (!open.premises && !open.evidence) throw new Error(`${path} 的 \\claim{} 缺少 \\src{} 或 \\pre{}`);
    out.push(open);
    open = null;
  };
  for (const part of parts) {
    if (typeof part === "string") { close(); out.push(part); continue; }
    if (part.__claim !== undefined || part.type === "quote") {
      close();
      open = { type: part.type === "quote" ? "quote" : "fact", text: part.__claim ?? part.text };
      continue;
    }
    if (part.__label !== undefined) {
      if (!open) throw new Error(`${path} 的 \\label{} 前面没有可命名的论点`);
      open.label = part.__label;
      continue;
    }
    if (part.__note !== undefined) {
      if (!open?.evidence?.length) throw new Error(`${path} 的 \\note{} 前面没有带 \\src{} 的论点`);
      open.evidence.at(-1).verification_note = part.__note;
      continue;
    }
    if (!open) throw new Error(`${path} 的 ${part.premises ? "\\pre{}" : "\\src{}"} 前没有 \\claim{} 或 \\quote{}`);
    if (part.premises) {
      if (open.premises) throw new Error(`${path} 的 \\pre{} 重复出现`);
      open.type = "inference";
      open.premises = part.premises;
    } else {
      if (open.evidence) throw new Error(`${path} 的 \\src{} 重复出现，多个来源请写成 \\src{S1@第2页;S2@第3页}`);
      open.evidence = part.evidence;
    }
  }
  close();
  return out;
}

// readPaper wraps prose as {text} with no type; a claim always carries a type.
export function renderInline(parts) {
  return parts.map((part) => {
    const body = typeof part === "string" ? part : part.text;
    if (typeof part === "string" || !part.type) return esc(body);
    const head = part.type === "quote" ? `\\quote{${esc(body)}}` : `\\claim{${esc(body)}}`;
    const pre = part.premises?.length ? `\\pre{${part.premises.join(",")}}` : "";
    const src = part.evidence?.length
      ? `\\src{${part.evidence.map(({ source, locator, relation }) =>
        `${source.id ?? source}@${locator}${relation && relation !== "support" ? "~" + relation : ""}`).join(";")}}`
        + (part.evidence.at(-1).verification_note ? `\\note{${esc(part.evidence.at(-1).verification_note)}}` : "")
      : "";
    if (!pre && !src) throw new Error(`论点 ${part.id ?? "(未编号)"} 既没有前提也没有来源`);
    const label = part.label && part.label !== body.trim() ? `\\label{${esc(part.label)}}` : "";
    return head + pre + src + label;
  }).join("");
}

export function renderTex(paper) {
  const lines = [];
  lines.push(`\\title{${esc(paper.title)}}`);
  if (paper.subtitle) lines.push(`\\subtitle{${esc(paper.subtitle)}}`);
  if (paper.author) lines.push(`\\author{${esc(paper.author)}}`);
  lines.push(`\\begin{abstract}\n${esc(paper.abstract)}\n\\end{abstract}`);
  lines.push(`\\kw{${paper.keywords.map(esc).join("、")}}`);
  if (paper.question) lines.push(`\\question{${esc(paper.question)}}`);
  if (paper.thesis) lines.push(`\\thesis{${esc(paper.thesis)}}`);
  lines.push("");
  for (const section of paper.sections) {
    lines.push(`\\section{${esc(section.heading)}}`);
    lines.push("");
    for (const parts of section.paragraphs) lines.push(renderInline(parts) + "\n");
  }
  return lines.join("\n").replace(/\n{3,}/gu, "\n\n");
}

const BLOCK = ["title", "subtitle", "author", "kw", "question", "thesis"];

// Parse paper.tex into the shape research.json expects (minus sources, which live in the ledger).
export function parseTex(text, path = "paper.tex") {
  const paper = { sections: [] };
  let abstract = null;
  let section = null;
  let buffer = [];
  const flushParagraph = () => {
    const body = buffer.join("").trim();
    buffer = [];
    if (!body) return;
    if (!section) throw new Error(`${path} 的正文必须写在 \\section{} 之内，实际为：${body.slice(0, 40)}`);
    const parts = assemble(parseInline(body, `${path} ${section.heading}`), `${path} ${section.heading}`);
    if (parts.length) section.paragraphs.push(parts);
  };
  let i = 0;
  while (i < text.length) {
    if (text.startsWith("\\begin{abstract}", i)) {
      const end = text.indexOf("\\end{abstract}", i);
      if (end < 0) throw new Error(`${path} 的 \\begin{abstract} 没有闭合`);
      abstract = unesc(text.slice(i + 16, end).trim());
      i = end + 14;
      continue;
    }
    if (text.startsWith("\\section{", i)) {
      flushParagraph();
      const { value, end } = readGroup(text, i + 8, path);
      section = { heading: unesc(value), paragraphs: [] };
      paper.sections.push(section);
      i = end;
      continue;
    }
    const name = BLOCK.find((candidate) => isCommand(text, i, candidate));
    if (name) {
      flushParagraph();
      const { value, end } = readGroup(text, i + name.length + 1, path);
      const plain = unesc(value);
      if (name === "title") paper.title = plain;
      else if (name === "subtitle") paper.subtitle = plain;
      else if (name === "author") paper.author = plain;
      else if (name === "question") paper.question = plain;
      else if (name === "thesis") paper.thesis = plain;
      else paper.keywords = splitTop(value, "、").map(unesc);
      i = end;
      continue;
    }
    if (text[i] === "\n") {
      const rest = text.slice(i).match(/^\n\s*\n/u);
      if (rest) { flushParagraph(); i += rest[0].length; continue; }
    }
    buffer.push(text[i]);
    i++;
  }
  flushParagraph();
  if (abstract === null) throw new Error(`${path} 缺少 \\begin{abstract}…\\end{abstract}`);
  if (!paper.title) throw new Error(`${path} 缺少 \\title{}`);
  if (!paper.sections.length) throw new Error(`${path} 缺少 \\section{}`);
  paper.abstract = abstract;
  paper.keywords ??= [];
  return paper;
}

// Only \src, \pre and \label carry citation metadata; their arguments must survive a prose
// patch byte for byte. \claim and \quote must keep their kind, but their prose stays editable.
const GUARDED = new Set(["src", "pre", "label", "note"]);
const KINDS = new Set(["claim", "quote"]);

export function assertPatchSafe(original, replacement, path) {
  const guarded = (value) => {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      if (value[i] !== "\\") continue;
      const name = /^[a-zA-Z]+/u.exec(value.slice(i + 1))?.[0];
      if (!name) { i++; continue; }
      i += name.length;
      if (KINDS.has(name)) { out.push(`\\${name}`); continue; }
      if (!GUARDED.has(name)) continue;
      if (value[i + 1] !== "{") { out.push(`\\${name}`); continue; }
      const { value: argument, end } = readGroup(value, i + 1, path);
      out.push(`\\${name}{${argument}}`);
      i = end - 1;
    }
    return out.join("\u0000");
  };
  if (guarded(original) !== guarded(replacement)) {
    throw new Error(`${path} 试图增删或改写引注命令。引注只能改台账，不能改正文`);
  }
  return replacement;
}
