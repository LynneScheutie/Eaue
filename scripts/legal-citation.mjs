// Bibliographic identity is checked in evidence.mjs. Never infer language, work or edition from a title.
const kinds = new Set(["book", "journal", "chapter", "web", "report", "law", "case", "document", "thesis", "native"]);
const fields = ["kind", "work", "language", "edition", "translators", "nationality", "volume", "issue",
  "first_page", "collection", "editors", "degree", "pattern"];
const uncertain = /(?:待[核查補补填定]|不[明确詳详]|佚名|匿名|无名氏|無名氏|未知|未[知署注明詳详]|无作者|無作者|某某|推测|推測|疑似|可能是|据说|大概|或许|暂缺|暫缺|不明|不详|不詳|存疑|[?？]$|\b(?:unknown|anonymous|tbd|todo|n\/a|unverified|probably)\b)/iu;
const vague = /^(?:作者|译者|譯者|原作者|编者|作者不详|网络|网络资料|有关部门|相关机构|某(?:人|学者|作者|机构|出版社)|等|同上|同上注|前引|全文|正文|全书|见原文|原文|相关(?:内容|部分|章节|段落|页码|页面)|若干页|多处|中文版|译本|翻译版|版本|初版不详|最新版|网络版|某版|另外一处|摘要以外|author|translator|ibid|passim|et al)\.?$/iu;

export function specific(value, path) {
  if (!/[\p{L}\p{N}]/u.test(value) || uncertain.test(value) || vague.test(value.trim())) {
    throw new Error(path + " には推測や仮置きでなく、確認済みの具体的な情報を指定してください");
  }
  return value;
}

export function legalFields(record, path, text) {
  const out = {};
  for (const name of fields) {
    if (record[name] != null) out[name] = text(record[name], path + "." + name);
  }
  const requireField = (name) => specific(text(record[name], path + "." + name), path + "." + name);
  if (!kinds.has(out.kind)) throw new Error(path + ".kind に資料種別が必要です");
  if (!["zh", "en", "other"].includes(out.language)) throw new Error(path + ".language に zh / en / other が必要です");
  if (!["original", "translation"].includes(out.work)) throw new Error(path + ".work に original / translation が必要です");
  for (const name of ["authors", "venue", "published"]) requireField(name);
  if (!/\p{L}/u.test(record.authors) || /(?:译|譯|译者|譯者|译注|translators?)$/iu.test(record.authors.trim())) {
    throw new Error(path + ".authors には原著者または責任機関を指定してください");
  }
  if (!/^(?:\d{4})(?:年.*|-\d\d-\d\d)?$/u.test(record.published.trim())) throw new Error(path + ".published に実際の出版年が必要です");
  for (const name of ["edition", "nationality", "volume", "issue", "first_page", "editors", "collection", "degree", "version"]) {
    if (record[name] != null) requireField(name);
  }
  if (out.work === "translation") {
    const translators = requireField("translators");
    requireField("edition");
    if (!/\p{L}/u.test(translators) || /(?:等|et al\.?|译|譯)$/iu.test(translators)) throw new Error(path + ".translators に訳者全員の署名を記録してください");
    if (out.language === "zh") requireField("nationality");
  } else if (out.translators) throw new Error(path + ".translators は翻訳版だけに指定できます");
  if (["journal", "book", "chapter", "thesis"].includes(out.kind) && !/^\d{4}$/u.test(record.published.trim())) {
    throw new Error(path + ".published に西暦4桁を指定してください");
  }
  if (out.kind === "journal") {
    if (out.language === "zh") requireField("issue");
    if (out.language === "en") {
      requireField("volume");
      requireField("first_page");
    }
  }
  if (out.kind === "chapter") {
    requireField("collection");
    requireField("editors");
  }
  if (out.kind === "thesis") requireField("degree");
  if (out.kind === "web" && !record.url) throw new Error(path + ".url に記事の直接 URL が必要です");
  if (out.language === "other" || out.kind === "native") {
    const pattern = requireField("pattern");
    for (const key of ["authors", "title", "venue", "published", ...fields.slice(3, -1).filter((key) => out[key])]) {
      if (!pattern.includes("{" + key + "}")) throw new Error(path + ".pattern に {" + key + "} が必要です");
    }
    const allowed = new Set(["authors", "title", "venue", "published", ...fields.slice(3, -1)]);
    for (const [, key] of pattern.matchAll(/\{([^}]*)\}/gu)) {
      if (!allowed.has(key) || !record[key]) throw new Error(path + ".pattern に未定義の項目があります");
    }
  } else if (out.pattern) throw new Error(path + ".pattern は個別の外国語・特殊資料の体例専用です");
  return out;
}

// A single opened record (or a page in the hashed local copy) must identify the entire translation.
export function verifyEdition(source, path) {
  const records = [...source.checks, ...(source.local_check ? [source.local_check] : [])];
  if (source.work === "original" && records.some((row) => row.translators)) {
    throw new Error(path + ".work が訳者の記録と矛盾しています");
  }
  const keys = ["authors", "translators", "edition", "venue", "nationality"].filter((key) => source[key]);
  for (const row of records) {
    for (const key of keys) {
      if (row[key] && row[key] !== source[key]) throw new Error(path + "." + key + " が使用版の照合記録と一致しません");
    }
  }
  if (source.work !== "translation") return;
  if (!records.some((row) => keys.every((key) => row[key] === source[key]) && row.year === source.published.slice(0, 4))) {
    throw new Error(path + ".checks に原著者、訳者、版、発行元、刊年を同じ翻訳版で確認した記録が必要です");
  }
}

export function legalCitation(s, locator = "") {
  const { authors, title, venue, published, edition, translators, version, kind, language } = s;
  const zh = language === "zh";
  const sep = zh ? "，" : ", ";
  const join = (...pieces) => pieces.filter(Boolean).join(sep);
  const date = zh && /^\d{4}$/u.test(published) ? published + "年" : published;
  const printing = venue + date.replace(/版$/u, "") + "版";
  const by = (s.nationality ? "[" + s.nationality + "]" : "") + authors;
  const head = by + "：《" + title + "》" + (edition ? "（" + edition + "）" : "");
  const translation = translators && (zh ? translators + "译" : "translated by " + translators);
  let base;
  if (s.pattern) {
    base = s.pattern.replace(/\{(\w+)\}/gu, (_, key) => s[key]);
  } else if (zh) {
    const lead = join(head, translation);
    switch (kind) {
      case "book": base = join(lead, printing); break;
      case "journal": base = join(lead, "载《" + venue + "》" + date + (s.volume ? "第" + s.volume + "卷" : "") + "第" + s.issue + "期"); break;
      case "chapter": base = join(lead, "载" + s.editors + "主编：《" + s.collection + "》", printing); break;
      case "thesis": base = join(lead, venue + date + s.degree + "学位论文"); break;
      case "web": base = join(lead, "载" + venue + date); break;
      case "law": case "document": base = join(lead + "（" + venue + "）", date); break;
      case "case": base = join(title, authors + venue, date, edition, translation); break;
      default: base = join(lead, venue, date);
    }
  } else {
    const lead = join(authors, title, edition, translation);
    switch (kind) {
      case "journal": {
        const journal = s.volume + " " + venue + " " + s.first_page;
        base = join(lead, journal, locator) + " (" + date + ")";
        locator = "";
        break;
      }
      case "chapter": base = join(lead, "in " + s.editors + " (eds.), " + s.collection, venue, date); break;
      case "web": base = join(lead, venue + " (" + date + ")"); break;
      case "thesis": base = join(lead, s.degree, venue, date); break;
      default: base = join(lead, venue, date);
    }
  }
  const internet = kind === "web" ? join(s.url, zh ? "最后访问于" + s.checkedOn : "accessed " + s.checkedOn) : "";
  return join(base, version, locator, internet, s.doi && "DOI " + s.doi, !s.url && s.localReference,
    s.access === "abstract" && "仅据摘要") + (zh ? "。" : ".");
}
