const keyOf = (cite) => cite.id + "|" + cite.locator;

function inline(parts, index) {
  return parts
    .map((part) => (part.cite ? `[^${index.get(keyOf(part.cite))}]` : part.text))
    .join("")
    .trim();
}

export function renderMarkdown(article, byline = "") {
  const index = new Map(article.citations.map((record) => [record.id + "|" + record.locator, record.n]));
  const lines = [`# ${article.title}`];
  if (article.subtitle) lines.push(article.subtitle);
  if (byline) lines.push("", byline);
  lines.push("");
  for (const section of article.sections) {
    lines.push(`## ${section.heading}${section.kicker ? `（${section.kicker}）` : ""}`, "");
    for (const block of section.blocks) {
      if (block.type === "list") {
        for (const parts of block.segments) lines.push(`- ${inline(parts, index)}`);
      } else if (block.type === "quote") {
        lines.push(`> ${inline(block.segments[0], index)}`);
      } else {
        lines.push(inline(block.segments[0], index));
      }
      lines.push("");
    }
  }
  if (article.citations.length) {
    lines.push("## 注释", "");
    for (const record of article.citations) lines.push(`[^${record.n}]: ${record.note}`, "");
  }
  return lines.join("\n").replace(/\n{3,}/gu, "\n\n").trimEnd() + "\n";
}