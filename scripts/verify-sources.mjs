import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { bibliographyKey, publicationYears } from "./evidence.mjs";

const CSL_JSON = "application/vnd.citationstyles.csl+json";
const registrars = new Set(["doi.org", "api.crossref.org", "data.crossref.org", "api.datacite.org", "data.datacite.org", "data.medra.org", "www.medra.org"]);

async function getMetadata(url, accept = "application/json") {
  const signal = AbortSignal.timeout(7000);
  let endpoint = new URL(url);
  for (let redirects = 0; redirects < 4; redirects++) {
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password ||
        endpoint.port || !registrars.has(endpoint.hostname)) return null;
    try {
      const response = await fetch(endpoint, { headers: { Accept: accept }, signal, redirect: "manual" });
      if (response.ok) return await response.json();
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (response.status < 300 || response.status >= 400 || !location) return null;
      endpoint = new URL(location, endpoint);
    } catch {
      return null;
    }
  }
  return null;
}

function cslRecord(data) {
  if (!data || typeof data.DOI !== "string") return null;
  const first = data.author?.[0] ?? data.editor?.[0] ?? {};
  const years = [data.issued, data.published, data["published-print"], data["published-online"]]
    .map((date) => date?.["date-parts"]?.[0]?.[0]).filter(Number.isInteger).map(String);
  return {
    doi: data.DOI,
    titles: [data.title].flat(),
    authors: [first.family, first.literal, first.name, `${first.given ?? ""} ${first.family ?? ""}`],
    years,
  };
}

function dataciteRecord(data) {
  const record = data?.data?.attributes;
  if (!record || typeof record.doi !== "string") return null;
  const first = record.creators?.[0] ?? {};
  return {
    doi: record.doi,
    titles: (record.titles ?? []).map(({ title }) => title),
    authors: [first.familyName, first.name, `${first.givenName ?? ""} ${first.familyName ?? ""}`],
    years: record.publicationYear ? [String(record.publicationYear)] : [],
  };
}

async function registryRecord(doiUrl) {
  const path = new URL(doiUrl).pathname;
  const crossref = await getMetadata(`https://api.crossref.org/works${path}`);
  const registered = cslRecord(crossref?.message);
  if (registered) return registered;
  const datacite = dataciteRecord(await getMetadata(`https://api.datacite.org/dois${path}`));
  return datacite ?? cslRecord(await getMetadata(doiUrl, CSL_JSON));
}

function verifyDoi(source, record) {
  if (!record) throw new Error("登録機関から DOI の書誌を取得できませんでした。DOI と接続状況を確認してください");
  if (record.doi.toLowerCase() !== source.doi.toLowerCase()) throw new Error("登録機関の DOI が一致しません");
  const titles = record.titles.filter((value) => typeof value === "string")
    .map((value) => bibliographyKey(value.replace(/<\/?[a-z][^>]*>/giu, "")));
  if (!titles.includes(bibliographyKey(source.title))) throw new Error("表題が登録機関の書誌と一致しません");
  const names = record.authors.filter((value) => typeof value === "string").map(bibliographyKey).filter(Boolean);
  if (names.length && source.checks.some(({ author }) => !names.includes(bibliographyKey(author)))) {
    throw new Error("照合記録の先頭著者・機関名が登録機関の書誌と一致しません");
  }
  const years = publicationYears(source.published);
  if (record.years.length && ((years.length && !years.some((year) => record.years.includes(year))) ||
      source.checks.some(({ year }) => year && !record.years.includes(year)))) {
    throw new Error("出版年が登録機関の書誌と一致しません");
  }
}

function readCache(path) {
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    if (data.schema_version !== 1 || !data.records || typeof data.records !== "object" || Array.isArray(data.records)) {
      throw new Error("未対応の DOI キャッシュ形式");
    }
    return data.records;
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`警告：DOI キャッシュを読み込めません。オンライン照合で更新します：${error.message}`);
    return {};
  }
}

function writeCache(path, refreshed) {
  const records = { ...readCache(path), ...Object.fromEntries(refreshed) };
  const parent = dirname(path);
  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(join(parent, ".eaue-cache-"));
  try {
    const pending = join(staging, "cache.json");
    writeFileSync(pending, JSON.stringify({ schema_version: 1, records }, null, 2) + "\n");
    renameSync(pending, path);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

async function verifyFile(source, base) {
  const path = resolve(base, source.localFile);
  const hash = createHash("sha256");
  try {
    if (!(await stat(path)).isFile()) throw new Error();
    for await (const chunk of createReadStream(path)) hash.update(chunk);
  } catch {
    throw new Error("指定されたローカル資料を読み込めませんでした");
  }
  if (hash.digest("hex") !== source.fileHash.toLowerCase()) throw new Error("ローカル資料の SHA-256 が一致しません");
}

export async function verifySourceIdentities(sources, base, { offline = false, cachePath } = {}) {
  const entries = Array.from(sources.values());
  const path = resolve(cachePath ?? join(base, ".eaue-cache.json"));
  const cache = !offline && entries.some((source) => source.doi) ? readCache(path) : {};
  const records = new Map();
  const refreshed = new Map();
  const cached = new Set();
  async function check(source) {
    const key = source.doi.toLowerCase();
    if (!records.has(key)) records.set(key, registryRecord(source.doiUrl));
    const live = await records.get(key);
    const saved = Object.hasOwn(cache, key) ? cache[key] : undefined;
    verifyDoi(source, live ?? saved?.record);
    if (live) refreshed.set(key, { checked_at: new Date().toISOString(), record: live });
    else if (!cached.has(key)) {
      cached.add(key);
      console.warn(`警告：${source.doi} の登録機関に到達できないため、保存済みの照合記録（${saved.checked_at}）を使いました。`);
    }
  }
  const failures = [];
  // Keep four slots busy even when one registry or local file is slow.
  const pending = entries.values();
  async function worker() {
    for (const source of pending) {
      try {
        await Promise.all([
          source.doi && !offline && check(source),
          source.localFile && verifyFile(source, base),
        ]);
      } catch (error) {
        failures.push(source.id + "：" + error.message);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(entries.length, 4) }, worker));
  if (failures.length) throw new Error(`出典の照合に失敗しました。\n${failures.join("\n")}`);
  if (refreshed.size) writeCache(path, refreshed);
  return { mode: offline ? "offline" : "registry", refreshed: refreshed.size, cached: cached.size };
}
