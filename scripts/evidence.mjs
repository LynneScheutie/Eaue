import { legalCitation, legalFields, specific, verifyEdition } from "./legal-citation.mjs";

const HAN = "[\\p{Unified_Ideograph}〇]";
const COUNTABLE = new RegExp(`${HAN}|(?:(?!${HAN})[\\p{L}\\p{N}])+`, "gu");

// 散文に裸で置かれた数値を拾う。年号、月日、モデル名やベンチマーク名に付く数字は除く。
const PROSE_NUMBER = /\d+(?:\.\d+)?%?/gu;
const YEAR_LIKE = /^(?:1[6-9]\d{2}|20\d{2})$/u;

export function unregisteredNumbers(value) {
  const found = [];
  for (const match of value.matchAll(PROSE_NUMBER)) {
    const raw = match[0];
    const after = value.slice(match.index + raw.length, match.index + raw.length + 1);
    const before = value.slice(Math.max(0, match.index - 1), match.index);
    if (YEAR_LIKE.test(raw.replace(/%$/u, ""))) continue;
    if (/[A-Za-z@]/u.test(before) || /[A-Za-z]/u.test(after)) continue;
    if (/^[年月日]/u.test(after)) continue;
    found.push(raw);
  }
  return found;
}
const NON_SIMPLIFIED = /[ぁ-んァ-ヶ國際臺灣體論證學與為實開發關應權後見說讀寫頁號點廣產業務庫資據價數設計擇備讓獲過還這個們時會將進對從長總綜網絡風險範圍機術經濟處測試運轉錄歷獨參標題綱檔獻獎審閱約優續層費額幣競爭減壓擴擋規劃準舉劑評斷譯義簡驅級編礎滿確貢協調護觀則維聯並斂隨強視異廠區積熱損嚴緊覈驗醫療龍門馬東魚鳥師線連萬億誰聽難現選問頭親舊單質]/u;
const NO_EXTERNAL_COUNTER = /(?:未(?:能)?(?:发现|找到|取得|核实)|没有|缺少|缺乏|无)[^。！？\n]{0,24}外部反证/u;
const CONCLUSION_HEADING = /(?:结语|结论|总结)/u;

export function expectedSectionCount(targetWords) {
  if (!Number.isSafeInteger(targetWords) || targetWords < 1000) return null;
  return Math.max(4, Math.min(10, Math.ceil(targetWords / 1000)));
}

export const RELATION = { support: "支持", qualify: "限定", counter: "反向证据" };
export const ACCESS = { fulltext: "正文或原件", abstract: "摘要", metadata: "仅书目" };
export const CLAIM_TYPE = { fact: "文献事实", quote: "直接引文", inference: "作者推论" };
export const NEWS_CHANNEL = { official_site: "机构官网", official_account: "机构官方账号", public_account: "实名公开账号" };

const socialSites = [
  "x.com", "twitter.com", "facebook.com", "instagram.com", "threads.net", "threads.com",
  "tiktok.com", "youtube.com", "youtu.be", "linkedin.com", "reddit.com", "bsky.app", "t.me",
  "weibo.com", "weibo.cn", "douyin.com", "bilibili.com", "xiaohongshu.com",
];

export function bibliographyKey(value) {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
}

export function publicationYears(value) {
  return value.match(/(?<!\d)\d{4}(?!\d)/gu) ?? [];
}

function fail(path, message) {
  throw new Error(`${path}${message}`);
}

function object(value, path) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(path, "にはオブジェクトを指定してください");
  return value;
}

function list(value, path, required = false) {
  if (!Array.isArray(value) || (required && !value.length)) fail(path, required ? "には 1 件以上の要素を含む配列を指定してください" : "には配列を指定してください");
  return value;
}

function text(value, path, preserveSpacing = false) {
  if (typeof value !== "string" || !value.trim()) fail(path, "には空でない文字列を指定してください");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(value)) fail(path, "に Word で扱えない文字が含まれています");
  return preserveSpacing ? value : value.trim();
}

function optionalText(value, path) {
  return value == null ? "" : text(value, path);
}

function simplified(value, path, preserveSpacing = false) {
  const content = text(value, path, preserveSpacing);
  const suspect = content.match(NON_SIMPLIFIED);
  if (suspect) fail(path, `は簡体字中国語で指定してください。要確認の文字：${suspect[0]}`);
  return content;
}

function attributed(value, path) {
  if (/(?:^|[，。；！？])\s*(?:有(?:学者|观点|研究|人)(?:认为|指出|表明|提出)|据(?:说|推测|传闻)|学界普遍认为)/u.test(value)) {
    fail(path, " の主張には著者と根拠を明示してください");
  }
  return value;
}

function readFormat(raw, state) {
  const defaults = {
    statusLabel: state === "final" ? "论文定稿" : "论文审阅稿",
    abstractLabel: "摘要：",
    keywordLabel: "关键词：",
    keywordSeparator: "；",
    limitationsHeading: "资料局限与待核事项",
  };
  const format = { ...defaults };
  if (raw === undefined) return format;
  for (const [key, value] of Object.entries(object(raw, "format"))) {
    const path = `format.${key}`;
    if (!Object.hasOwn(defaults, key)) fail(path, "は未対応の版式項目です");
    if (key === "statusLabel" && value === null && state === "final") format[key] = null;
    else if (key === "keywordSeparator" && typeof value === "string" && /^[ \u3000]*$/u.test(value)) format[key] = value;
    else format[key] = simplified(value, path, true);
  }
  return format;
}

function date(value, path) {
  const day = text(value, path);
  const parsed = Date.parse(day);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(day) || !Number.isFinite(parsed) ||
    new Date(parsed).toISOString().slice(0, 10) !== day) fail(path, "には実在する日付を YYYY-MM-DD 形式で指定してください");
  return day;
}

function httpUrl(value, path) {
  const raw = text(value, path);
  let url;
  try {
    url = new URL(raw);
  } catch {
    fail(path, "には絶対 URL を指定してください");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    fail(path, "には認証情報を含まない HTTP または HTTPS の URL を指定してください");
  }
  return url.href;
}

function optionalUrl(value, path) {
  return value == null ? "" : httpUrl(value, path);
}

function choice(value, options, path) {
  if (typeof value !== "string" || !Object.hasOwn(options, value)) fail(path, `には ${Object.keys(options).join("、")} のいずれかを指定してください`);
  return value;
}

function identifier(value, prefix, path) {
  if (typeof value !== "string" || !new RegExp(`^${prefix}[1-9][0-9]*$`, "u").test(value)) {
    fail(path, `には ${prefix}1 形式の識別子を指定してください`);
  }
  return value;
}

function insert(map, key, item, path) {
  if (map.has(key)) fail(path, `の識別子が重複しています：${key}`);
  map.set(key, item);
}

function distinctIds(value, prefix, path) {
  const ids = list(value ?? [], path).map((item, i) => identifier(item, prefix, `${path}[${i}]`));
  if (new Set(ids).size !== ids.length) fail(path, "に重複した識別子があります");
  return ids;
}

function website(url) {
  return new URL(url).hostname.replace(/\.$/u, "").replace(/^www\./u, "");
}

function isWithinSite(host, site) {
  return host === site || host.endsWith(`.${site}`);
}

function sameSite(left, right) {
  return isWithinSite(left, right) || isWithinSite(right, left);
}

function isSocialLink(url) {
  if (!url) return false;
  const host = website(url);
  return socialSites.some((site) => isWithinSite(host, site));
}

function withoutFragment(url) {
  return url.split("#", 1)[0];
}

function readNews(raw, url, access, path) {
  if (raw == null && !isSocialLink(url)) return null;
  if (raw == null) fail(path, "には機関公式アカウントと確認できる記録が必要です");
  const record = object(raw, path);
  const channel = choice(record.channel, NEWS_CHANNEL, `${path}.channel`);
  const publisher = text(record.publisher, `${path}.publisher`);
  const officialUrl = httpUrl(record.official_url, `${path}.official_url`);
  if (!bibliographyKey(publisher)) fail(`${path}.publisher`, "には発信機関の名称を指定してください");
  if (!url || access !== "fulltext") fail(path, "には公開されている記事・投稿の全文 URL が必要です");
  if (isSocialLink(officialUrl)) fail(`${path}.official_url`, "には運営機関の公式サイトを指定してください");
  if (channel === "official_site" && (isSocialLink(url) || !sameSite(website(url), website(officialUrl)))) {
    fail(path, "の記事 URL が発信機関の公式サイトと一致しません");
  }
  if (channel !== "official_site" && sameSite(website(url), website(officialUrl))) {
    fail(path, "には投稿の URL とアカウントを案内する機関公式サイトの URL が必要です");
  }
  const identity = channel === "public_account"
    ? specific(text(record.identity, path + ".identity"), path + ".identity")
    : undefined;
  if (channel === "public_account" && !isSocialLink(url)) fail(path, "须登记可打开的公开社交媒体原帖");
  return { channel, publisher, officialUrl, identity };
}

function checkSocialLink(link, sourceUrl, news, path) {
  if (isSocialLink(link) && (!["official_account", "public_account"].includes(news?.channel) || withoutFragment(link) !== withoutFragment(sourceUrl))) {
    fail(path, "の投稿はを確認済みの公式・実名公開アカウントの出典として登録してください");
  }
}

function editionDetails(entry, path) {
  const out = {};
  for (const key of ["authors", "edition", "translators", "venue", "nationality"]) {
    if (entry[key] != null) out[key] = specific(text(entry[key], path + "." + key), path + "." + key);
  }
  return out;
}

function readSource(raw, path, publicSnapshot, legacy) {
  const record = object(raw, path);
  const doi = optionalText(record.doi, `${path}.doi`);
  if (doi && !/^10\.\d{4,9}(?:\.\d+)*\/\S+$/iu.test(doi)) fail(`${path}.doi`, "には DOI 識別子を指定してください");
  const doiUrl = doi ? `https://doi.org/${doi.split("/").map(encodeURIComponent).join("/")}` : "";
  const url = optionalUrl(record.url, `${path}.url`) || doiUrl;
  const localReference = optionalText(record.local_reference, `${path}.local_reference`);
  if (!url && !localReference) fail(path, "には公開 URL、DOI、特定可能なローカル資料のいずれかが必要です");
  const localFile = optionalText(record.local_file, `${path}.local_file`);
  const fileHash = optionalText(record.file_sha256, `${path}.file_sha256`);
  if ((localFile || fileHash) &&
      ((!localFile && !publicSnapshot) || !localReference || !/^[a-f0-9]{64}$/iu.test(fileHash))) {
    fail(path, "のローカルファイルの照合には local_file、local_reference、有効な file_sha256 が必要です");
  }
  const access = choice(record.access, ACCESS, `${path}.access`);
  const news = readNews(record.news, url, access, `${path}.news`);
  const authors = text(record.authors, `${path}.authors`);
  const title = text(record.title, `${path}.title`);
  const published = optionalText(record.published, `${path}.published`);
  const version = optionalText(record.version, `${path}.version`);
  if (!published && !version) fail(path, "には published または version を指定してください");
  const legal = legacy ? {} : legalFields(record, path, text);
  const years = publicationYears(published);
  const titleKey = bibliographyKey(title);
  if (!titleKey) fail(`${path}.title`, "には照合できる表題を指定してください");
  const checks = list(record.checks ?? [], `${path}.checks`).map((item, i) => {
    const at = `${path}.checks[${i}]`;
    const entry = object(item, at);
    const observedTitle = text(entry.title, `${at}.title`);
    const author = text(entry.author, `${at}.author`);
    const authorKey = bibliographyKey(author);
    if (!legacy) {
      specific(author, at + ".author");
      const first = authors.split(/、|, | & | and | et al\.?| 等/u)[0];
      const surname = first.trim().split(/\s+/u).at(-1);
      if (![authors, first, surname].some((name) => bibliographyKey(name) === authorKey)) {
        fail(at + ".author", "が筆頭著者・責任機関と一致しません");
      }
    }
    const year = optionalText(entry.year, `${at}.year`);
    const observedDoi = optionalText(entry.doi, `${at}.doi`);
    if (bibliographyKey(observedTitle) !== titleKey) fail(`${at}.title`, "が出典の表題と一致しません");
    if (!authorKey || !bibliographyKey(authors).includes(authorKey)) fail(`${at}.author`, "が出典の著者・機関名と一致しません");
    if ((year && !/^\d{4}$/u.test(year)) || (years.length && !years.includes(year))) {
      fail(`${at}.year`, "には出典と一致する出版年を指定してください");
    }
    if (observedDoi.toLowerCase() !== doi.toLowerCase()) fail(`${at}.doi`, "が出典の DOI と一致しません");
    const checkUrl = httpUrl(entry.url, `${at}.url`);
    checkSocialLink(checkUrl, url, news, `${at}.url`);
    return {
      provider: text(entry.provider, `${at}.provider`),
      url: checkUrl,
      date: date(entry.date, `${at}.date`),
      title: observedTitle, author, year, doi: observedDoi,
      ...(!legacy && editionDetails(entry, at)),
    };
  });
  const hosts = new Set(checks.map(({ url: link }) => new URL(link).hostname.replace(/^(www|api)\./u, "")));
  const providers = new Set(checks.map(({ provider }) => bibliographyKey(provider)));
  if (doi && (hosts.size < 2 || providers.size < 2)) fail(path, "の DOI は独立した二つのサイトでの書誌照合が必要です");
  if (!doi && !checks.length && !localFile && !(publicSnapshot && fileHash)) {
    fail(path, "には原典・公式目録の照合記録、または照合できるローカルファイルが必要です");
  }
  const venue = optionalText(record.venue, `${path}.venue`);
  const customCitation = optionalText(record.citation, `${path}.citation`);
  const source = {
    id: identifier(record.id, "S", path + ".id"), authors, title, venue, published, version, ...legal,
    access, checkedOn: date(record.accessed_on, path + ".accessed_on"), url, doi, doiUrl, localReference,
    localFile, fileHash, checks, ...(news ? { news } : {}),
  };
  // Only check-drift reads previously exported, pre-schema-5 bibliographies.
  if (legacy) return { ...source, citation: customCitation || [authors, "《" + title + "》", venue, published, version].filter(Boolean).join("，") };
  if (record.local_check != null) {
    if (!fileHash) fail(path + ".local_check", " には照合したローカルファイルが必要です");
    const at = path + ".local_check";
    const row = object(record.local_check, at);
    source.local_check = {
      ...editionDetails(row, at), year: text(row.year, at + ".year"),
      locator: specific(text(row.locator, at + ".locator"), at + ".locator"),
    };
  }
  verifyEdition(source, path);
  source.citation = legalCitation(source);
  if (customCitation && customCitation !== source.citation) {
    fail(path + ".citation", " が検証済みの法学引注と一致しません。手入力を除き、構造化した書誌を確認してください");
  }
  return source;
}

function canCorroborate(report, candidate) {
  const { source } = candidate;
  if (source.id === report.source.id || candidate.relation !== report.relation || source.access !== "fulltext" ||
      withoutFragment(source.url) === withoutFragment(report.source.url)) return false;
  if (!source.news) return true;
  return bibliographyKey(source.news.publisher) !== bibliographyKey(report.source.news.publisher) &&
    !sameSite(website(source.news.officialUrl), website(report.source.news.officialUrl));
}

function readClaim(raw, path, sources, footnote, legacy) {
  const part = object(raw, path);
  const id = identifier(part.id, "C", `${path}.id`);
  if (Number(id.slice(1)) !== footnote) {
    fail(`${path}.id`, `の C 番号は本文の順番と脚注番号にそろえてください：${id} の位置は C${footnote} です`);
  }
  const type = choice(part.type, CLAIM_TYPE, `${path}.type`);
  const premises = distinctIds(part.premises, "C", `${path}.premises`);
  const evidence = list(part.evidence ?? [], `${path}.evidence`).map((item, i) => {
    const at = `${path}.evidence[${i}]`;
    const row = object(item, at);
    const sourceId = identifier(row.source, "S", `${at}.source`);
    const source = sources.get(sourceId);
    if (!source) fail(at, `が存在しない出典 ${sourceId} を参照しています`);
    if (source.access === "metadata") fail(at, `の出典 ${sourceId} は書誌情報のみのため、論証に使えません`);
    const url = optionalUrl(row.url, `${at}.url`);
    checkSocialLink(url, source.url, source.news, `${at}.url`);
    return {
      source,
      relation: choice(row.relation, RELATION, `${at}.relation`),
      locator: source.kind ? specific(text(row.locator, at + ".locator"), at + ".locator") : text(row.locator, at + ".locator"),
      ...(row.verification_note != null && { verification_note: text(row.verification_note, at + ".verification_note") }),
      // reading is an optional memo shown only in the mind map; the footnote renders locator.
      reading: typeof row.reading === "string" && row.reading.trim()
        ? simplified(row.reading, `${at}.reading`) : "",
      url,
    };
  });
  for (const item of evidence) {
    if (item.source.news && !evidence.some((candidate) => canCorroborate(item, candidate))) {
      fail(`${path}.evidence`, `の報道・発表 ${item.source.id} には、同じ論点を照合した一次資料または別機関の独自報道が必要です`);
    }
  }
  if (type === "inference") {
    if (!premises.length) fail(path, "の推論には本文中の前提の識別子が必要です");
  } else {
    if (premises.length) fail(path, "の事実や直接引用には出典を指定し、推論は別の論点として記録してください");
    if (!evidence.some((entry) => entry.relation === "support" &&
      (type !== "quote" || entry.source.access === "fulltext"))) {
      fail(path, "を直接支える根拠がありません。直接引用は本文または原本で箇所を特定してください");
    }
  }
  const claimText = (type === "quote" ? text : simplified)(part.text, `${path}.text`, true);
  if (type !== "quote" && !legacy) attributed(claimText, path + ".text");
  const label = part.label == null ? claimText.trim() : simplified(part.label, `${path}.label`);
  return {
    id, type, text: claimText, evidence, premises, footnote, label,
  };
}

function verifyPremises(claims) {
  const visiting = new Set();
  const checked = new Set();
  function visit(id) {
    if (checked.has(id)) return;
    const claim = claims.get(id);
    if (!claim) fail(id, "は前提として参照されていますが、本文にありません");
    if (visiting.has(id)) fail(id, "の前提の参照が循環しています");
    visiting.add(id);
    for (const prior of claim.premises) visit(prior);
    visiting.delete(id);
    checked.add(id);
  }
  for (const id of claims.keys()) visit(id);
}

function readCounterexample(raw, claims) {
  if (raw == null) return null;
  const entry = object(raw, "counterexample");
  const grounds = distinctIds(entry.grounds, "C", "counterexample.grounds");
  if (!grounds.length) fail("counterexample.grounds", "には本文の C 番号を 1 件以上指定してください");
  for (const id of grounds) {
    if (!claims.has(id)) fail("counterexample.grounds", `の ${id} は本文にありません`);
  }
  return {
    situation: simplified(entry.situation, "counterexample.situation"),
    grounds,
    weakened_premise: simplified(entry.weakened_premise, "counterexample.weakened_premise"),
    revision: simplified(entry.revision, "counterexample.revision"),
  };
}

export function fullTitle(paper) {
  return paper.subtitle ? `${paper.title}——${paper.subtitle}` : paper.title;
}

export function readPaper(input, { publicSnapshot = false, legacySnapshot = false, warn = console.warn } = {}) {
  const data = object(input, "研究データ");
  const legacy = publicSnapshot && legacySnapshot;
  const state = choice(data.state, { final: 1, review: 1 }, "state");
  const format = readFormat(data.format, state);
  const abstract = simplified(data.abstract, "abstract");
  const abstractCount = abstract.match(COUNTABLE)?.length ?? 0;
  if (abstract.match(/\[\[FN/u)) fail("abstract", "に脚注を入れないでください");
  if (abstractCount < 200 || abstractCount > 300) fail("abstract", `は 200〜300 字にしてください。入力は ${abstractCount} 字です`);
  const keywords = list(data.keywords, "keywords").map((item, i) => {
    const value = simplified(item, `keywords[${i}]`).replace(/[；;，,、\s]+$/u, "");
    if (!value) fail(`keywords[${i}]`, "を空にしないでください");
    if ((value.match(COUNTABLE)?.length ?? 0) > 20) fail(`keywords[${i}]`, "が長すぎます");
    return value;
  });
  if (keywords.length < 3 || keywords.length > 5) fail("keywords", "にはキーワードを 3〜5 件指定してください");
  if (new Set(keywords).size !== keywords.length) fail("keywords", "に重複するキーワードがあります");
  const targetWords = data.target_words ?? null;
  if (targetWords !== null && (!Number.isSafeInteger(targetWords) || targetWords < 1)) fail("target_words", "には正の整数または null を指定してください");
  const limitations = list(data.limitations ?? [], "limitations", state === "review")
    .map((item, i) => simplified(item, `limitations[${i}]`));
  const sources = new Map();
  list(data.sources, "sources").forEach((record, i) => {
    const path = `sources[${i}]`;
    const source = readSource(record, path, publicSnapshot, legacy);
    insert(sources, source.id, source, path);
  });
  const searchLog = list(data.search_log, "search_log").map((record, i) => {
    const path = `search_log[${i}]`;
    const entry = object(record, path);
    return {
      database: text(entry.database, `${path}.database`),
      query: text(entry.query, `${path}.query`),
      date: date(entry.date, `${path}.date`),
      result: text(entry.result, `${path}.result`),
      url: optionalUrl(entry.url, `${path}.url`),
    };
  });
  if (Array.from(sources.values()).some(({ url }) => url) && !searchLog.length) {
    fail("search_log", "には公開資料の検索記録が必要です");
  }
  let bodyCount = 0;
  const claims = new Map();
  const proseNumbers = [];
  const sectionStats = [];
  const sections = list(data.sections, "sections", true).map((record, s) => {
    const path = `sections[${s}]`;
    const section = object(record, path);
    const heading = simplified(section.heading, `${path}.heading`);
    const paragraphs = list(section.paragraphs, `${path}.paragraphs`, true).map((paragraph, p) => {
      const at = `${path}.paragraphs[${p}]`;
      const parts = list(paragraph, at, true).map((part, k) => {
        const key = `${at}[${k}]`;
        if (typeof part === "string") {
          const prose = simplified(part, key, true);
          if (!legacy) attributed(prose, key);
          for (const value of unregisteredNumbers(prose)) proseNumbers.push({ section: heading, value, text: prose });
          return { text: prose };
        }
        const claim = readClaim(part, key, sources, claims.size + 1, legacy);
        insert(claims, claim.id, claim, key);
        return claim;
      });
      bodyCount += parts.map((part) => part.text).join("").match(COUNTABLE)?.length ?? 0;
      return parts;
    });
    sectionStats.push({
      heading, claims: paragraphs.flat().filter((part) => part.id).length, paragraphs: paragraphs.length,
    });
    return { heading, paragraphs };
  });
  if (targetWords !== null && Math.abs(bodyCount - targetWords) / targetWords > 0.03) {
    fail("target_words", `の許容差は ±3% です。本文 ${bodyCount} 字、目標 ${targetWords} 字です`);
  }
  const expectedSections = expectedSectionCount(targetWords);
  if (expectedSections !== null) {
    if (sections.length !== expectedSections) {
      fail("sections", `目标 ${targetWords} 字应有 ${expectedSections} 个正文部分（含结语/结论），实际为 ${sections.length} 个`);
    }
    const conclusionIndexes = sections
      .map(({ heading }, index) => CONCLUSION_HEADING.test(heading) ? index : -1)
      .filter((index) => index >= 0);
    if (conclusionIndexes.length !== 1 || conclusionIndexes[0] !== sections.length - 1) {
      fail("sections", "结语或结论必须且只能位于 sections 的最后一项，之后不得追加正文部分");
    }
  }
  verifyPremises(claims);
  const citedSources = new Set();
  let hasCounter = false;
  for (const claim of claims.values()) {
    const seen = new Set();
    const duplicates = new Set();
    for (const { source: { id }, relation } of claim.evidence) {
      if (seen.has(id)) duplicates.add(id);
      seen.add(id);
      citedSources.add(id);
      hasCounter ||= relation === "counter";
    }
    for (const id of duplicates) warn(`警告：${claim.id} の出典 ${id} が重複しています。根拠箇所の統合を検討してください。`);
  }
  const firstUse = [...citedSources];
  for (const [index, id] of firstUse.entries()) {
    const later = firstUse.find((other, at) => at > index && Number(id.slice(1)) > Number(other.slice(1)));
    if (later) fail("sources", `：S 番号は本文の初出順に割り当ててください：${id} が ${later} より先に現れます`);
  }
  for (const [index, id] of firstUse.entries()) {
    if (id !== `S${index + 1}`) fail("sources", `：本文の初出順で S1 から連番にしてください：${id} の位置は S${index + 1} です`);
  }
  if (!hasCounter && !limitations.some((limit) => NO_EXTERNAL_COUNTER.test(limit))) {
    fail("limitations", "：counter の出典がない場合は「未发现可核实的外部反证」などを明記してください");
  }
  for (const source of sources.values()) {
    if (source.news && !citedSources.has(source.id)) fail(source.id, "の報道・発表は、確認済みの論点に結び付けてから登録してください");
  }
  const thesisClaims = distinctIds(data.thesis_claims, "C", "thesis_claims");
  if (state === "final" && !thesisClaims.length) fail("thesis_claims", "には完成稿の中心命題を支える本文の論点を指定してください");
  for (const id of thesisClaims) if (!claims.has(id)) fail("thesis_claims", `の ${id} は本文にありません`);
  return {
    title: simplified(data.title, "title"),
    author: optionalText(data.author, "author"),
    subtitle: data.subtitle == null ? "" : simplified(data.subtitle, "subtitle"),
    question: simplified(data.research_question, "research_question"),
    thesis: simplified(data.thesis, "thesis"),
    thesisClaims, format, counterexample: readCounterexample(data.counterexample, claims),
    targetWords, bodyCount, state, limitations, sections, claims, sources, searchLog,
    abstract, abstractCount, keywords, proseNumbers, sectionStats,
  };
}
