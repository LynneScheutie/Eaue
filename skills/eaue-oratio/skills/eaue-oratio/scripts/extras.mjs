const plain = (parts) => parts
  .map((part) => (part.cite ? "" : part.text))
  .join("")
  .replace(/\s+([，。！？；：、」』）])/gu, "$1")
  .replace(/\s{2,}/gu, " ")
  .trim();

const firstSentence = (text) => {
  const match = /^[^。！？!?]+[。！？!?]?/u.exec(text.trim());
  return (match?.[0] ?? text).trim();
};

const lastSentence = (text) => {
  const parts = text.trim().split(/(?<=[。！？!?])/u).filter(Boolean);
  return (parts.at(-1) ?? text).trim();
};

const clip = (text, max) => (text.length > max ? text.slice(0, max) + "…" : text);

const clock = (minutes) => {
  const total = Math.max(0, Math.round(minutes * 60));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

const paragraphs = (section) => section.blocks
  .filter((block) => block.type === "p")
  .map((block) => plain(block.segments[0]));

const sentenceList = (text) => text.split(/(?<=[。！？!?])/u).map((line) => line.trim()).filter(Boolean);

export function cueCard(article, byline = "") {
  const { chars, minutes, pace } = article.stats;
  const lines = [
    `# 提词卡 · ${article.title}`,
    "",
    [byline, `总时长约 ${minutes} 分钟`, `正文 ${chars} 字`, `语速 ${pace} 字/分`].filter(Boolean).join("｜"),
    "",
  ];
  let offset = 0;
  for (const [i, section] of article.sections.entries()) {
    const length = section.chars / pace;
    const body = paragraphs(section);
    const all = body.flatMap(sentenceList);
    lines.push(`## ${clock(offset)} ${section.heading}（约 ${Math.max(0.5, length).toFixed(1)} 分钟）`, "");
    if (all.length) lines.push(`开口句：「${clip(all[0], 60)}」`, "");
    const points = all.slice(1, 4).map((text) => `- ${clip(text, 26)}`);
    if (points.length) lines.push("要点：", ...points, "");
    if (all.length > 1) lines.push(`转场：「${clip(all.at(-1), 40)}」`, "");
    if (i === 0) lines.push("提示：前 30 秒不寒暄，直接给场景或判断。", "");
    offset += length;
  }
  lines.push("## 收尾", "", `收束句：「${clip(lastSentence(paragraphs(article.sections.at(-1)).at(-1) ?? ""), 60)}」`, "");
  lines.push("## 上台前核对", "", "- 人名、职务、单位排序与主办方名单一致。", "- 数字与年份按口语读法念一遍。", "- 超时预案：先删最长小节中的第二个例子。", "- 设备与话筒试音，准备纸质备份。");
  return lines.join("\n") + "\n";
}

export function slidesOutline(article, byline = "") {
  const lines = [
    `# 幻灯片大纲 · ${article.title}`,
    "",
    `1. 封面：${article.title}${article.subtitle ? "｜" + article.subtitle : ""}${byline ? "｜" + byline : ""}`,
  ];
  let page = 2;
  for (const section of article.sections) {
    const body = paragraphs(section);
    const bullets = body.slice(0, 3).map((text) => `   - ${clip(firstSentence(text), 34)}`);
    lines.push(`${page}. ${section.heading}${section.kicker ? "（" + section.kicker + "）" : ""}`);
    lines.push(...bullets);
    const cites = [...new Set(section.blocks.flatMap((block) => block.segments.flat()
      .filter((part) => part.cite).map((part) => part.cite.id)))];
    if (cites.length) lines.push(`   - 数据来源：${cites.join("、")}`);
    page += 1;
  }
  lines.push(`${page}. 收束：一句判断 + 致谢；按需留联系方式。`, "");
  lines.push("> 每页一句标题、不超过三条要点；需要图表时标注来源编号。要可编辑 PPTX 时改用 ppt-master。");
  return lines.join("\n") + "\n";
}