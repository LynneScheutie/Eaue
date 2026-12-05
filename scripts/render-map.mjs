import { legalCitation } from "./legal-citation.mjs";
import { readFileSync } from "node:fs";
import { ACCESS, CLAIM_TYPE, fullTitle, NEWS_CHANNEL, RELATION } from "./evidence.mjs";

const CSS = readFileSync(new URL("../assets/map.css", import.meta.url), "utf8");
const SCRIPT = readFileSync(new URL("../assets/map.js", import.meta.url), "utf8");
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escape(value) {
  return String(value).replace(/[&<>"']/gu, (character) => entities[character]);
}

function external(url, label) {
  return url ? `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>` : "";
}

function claimLinks(ids, claims) {
  return ids.map((id) => {
    const label = claims ? `${id}（脚注 ${claims.get(id).footnote}）` : id;
    return `<a href="#${id}" data-claim="${id}">${label}</a>`;
  }).join("、");
}

function node(claim) {
  return `<li class="branch"><a class="claim-node" href="#${claim.id}" data-claim="${claim.id}">
  <span class="ref">${claim.id}</span><span>${escape(claim.label)}</span>
  <span class="node-kind">${CLAIM_TYPE[claim.type]}</span>
  </a></li>`;
}

function branch(section) {
  const claims = section.paragraphs.flat().filter(({ id }) => id);
  return `<li class="chapter"><details open><summary>${escape(section.heading)}</summary>
  ${claims.length ? `<ul class="children">${claims.map(node).join("\n")}</ul>` : ""}
  </details></li>`;
}

function legalHtml(source, locator) {
  const line = escape(legalCitation(source, locator));
  const title = escape(source.title);
  return source.language === "en" ? line.replace(title, () => "<i>" + title + "</i>") : line;
}

function citation(item) {
  const { source, relation, locator, reading, url } = item;
  return `<li class="citation">
    <div class="citation-title"><span class="relation ${relation}">${RELATION[relation]}</span>
      <a href="#${source.id}">${source.id} ${escape(source.title)}</a></div>
    <p class="locator">${legalHtml(source, locator)}</p>
    ${item.verification_note ? "<p class=\"detail\">核对记录：" + escape(item.verification_note) + "</p>" : ""}${reading ? "<p>" + escape(reading) + "</p>" : ""}
    <p class="detail">${ACCESS[source.access]} · 核验 ${escape(source.checkedOn)} ${external(url || source.url, "原文")}</p>
  </li>`;
}

function proof(claim, claims) {
  return `<article class="proof" id="${claim.id}" data-proof="${claim.id}">
    <p class="eyebrow">${claim.id} · ${CLAIM_TYPE[claim.type]} · Word 脚注 ${claim.footnote}</p>
    <h3>${escape(claim.text.trim())}</h3>
    ${claim.premises.length ? `<p class="premises">推论前提 ${claimLinks(claim.premises, claims)}</p>` : ""}
    ${claim.evidence.length ? `<ul class="citations">${claim.evidence.map(citation).join("\n")}</ul>` : ""}
  </article>`;
}

function counterexampleNode(counterexample, claims) {
  return `<li class="chapter" id="counterexample"><details open>
  <summary>最强反例</summary>
  <div class="root">
    <p>${escape(counterexample.situation)}</p>
    <p class="premises">${claimLinks(counterexample.grounds, claims)}</p>
    <p class="eyebrow">受到挑战的前提</p><p>${escape(counterexample.weakened_premise)}</p>
    <p class="eyebrow">修订后的判断</p><p>${escape(counterexample.revision)}</p>
  </div>
  </details></li>`;
}

function catalog(source) {
  const checks = source.checks.map((check) => `<li>${external(check.url, check.provider)} · ${escape(check.date)}
    <p>${escape([check.title, check.authors || check.author, check.translators && check.translators + "译", check.edition, check.venue, check.year, check.doi].filter(Boolean).join("，"))}</p></li>`).join("");
  return `<li id="${source.id}" class="source">
    <div class="source-key">${source.id}</div><div>
      <h3>${escape(source.title)}</h3>
      <p>${legalHtml(source)}</p>
      <p class="detail">${ACCESS[source.access]} · 核验 ${escape(source.checkedOn)}</p>
      ${source.news ? `<p>${escape(source.news.publisher)} · ${external(source.news.officialUrl, NEWS_CHANNEL[source.news.channel])}</p>` : ""}
      ${source.url ? `<p>${external(source.url, "查看来源")}${source.doi ? ` · ${external(source.doiUrl, `DOI ${source.doi}`)}` : ""}</p>` : ""}
      ${source.localReference ? `<p>本地材料 ${escape(source.localReference)}</p>` : ""}
      ${source.local_check ? '<p>本地版本核对：' + escape(source.local_check.locator) + '</p>' : ""}
      ${source.fileHash ? `<p class="digest">SHA-256 <code>${escape(source.fileHash)}</code></p>` : ""}
      ${checks ? `<details class="checks"><summary>书目核对</summary><ul>${checks}</ul></details>` : ""}
    </div></li>`;
}

function search(item) {
  const database = item.url ? external(item.url, item.database) : escape(item.database);
  return `<li><div class="detail">${database} · <time>${escape(item.date)}</time></div>
    <p>${escape(item.query)}</p><p class="detail">${escape(item.result)}</p></li>`;
}

function machineTrace(paper) {
  const claims = Array.from(paper.claims.values(), (claim) => ({
    ...claim,
    evidence: claim.evidence.map((item) => ({ ...item, source: item.source.id })),
  }));
  return JSON.stringify({
    title: fullTitle(paper), subtitle: paper.subtitle, research_question: paper.question, thesis: paper.thesis,
    thesis_claims: paper.thesisClaims, state: paper.state, claims,
    sources: Array.from(paper.sources.values(), ({ localFile, ...publicSource }) => publicSource),
    search_log: paper.searchLog, limitations: paper.limitations, counterexample: paper.counterexample,
  }).replace(/</gu, "\\u003c");
}

export function renderMap(paper) {
  const hasClaims = paper.claims.size > 0;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(fullTitle(paper))} · 论文思维导图</title>
<style>${CSS}</style>
</head>
<body>
<header class="mast">
  <div class="wrap mast-inner"><span class="brand">论证<span>导图</span></span>
  <nav aria-label="导图目录"><a href="#map">论证</a>${paper.sources.size ? '<a href="#sources">来源</a>' : ""}${paper.searchLog.length ? '<a href="#searches">检索记录</a>' : ""}</nav>
  </div>
</header>
<main class="wrap">
  <header class="intro"><p class="eyebrow">论文思维导图 · ${paper.state === "final" ? "定稿" : "审阅稿"}</p>
  <h1>${escape(fullTitle(paper))}</h1><p class="question">${escape(paper.question)}</p></header>
  <section class="workspace" id="map" aria-labelledby="map-h">
    <div class="map">
      <h2 id="map-h">论证结构</h2>
      <div class="root"><p class="eyebrow">中心命题</p><p>${escape(paper.thesis)}</p>
      ${paper.thesisClaims.length ? `<div class="root-refs">${claimLinks(paper.thesisClaims)}</div>` : ""}
      </div>
      <ol class="tree">${paper.sections.map(branch).join("\n")}
        ${paper.counterexample ? counterexampleNode(paper.counterexample, paper.claims) : ""}
      </ol>
    </div>
    <aside class="inspect" aria-labelledby="proof-h">
      <div class="inspect-head"><h2 id="proof-h">证据与引注</h2><span id="selection" class="detail" aria-live="polite"></span></div>
      ${hasClaims ? Array.from(paper.claims.values(), (claim) => proof(claim, paper.claims)).join("\n") : '<p class="detail">本稿暂无可映射的已核实论点。</p>'}
    </aside>
  </section>
  ${paper.sources.size ? `<section class="ledger" id="sources"><h2>来源索引</h2><ol class="source-list">${Array.from(paper.sources.values(), catalog).join("\n")}</ol></section>` : ""}
  ${paper.searchLog.length ? `<section class="ledger" id="searches"><h2>检索记录</h2><ol class="search-list">${paper.searchLog.map(search).join("\n")}</ol></section>` : ""}
  ${paper.limitations.length ? `<section class="ledger" id="limitations"><h2>研究局限</h2><ul class="limits">${paper.limitations.map((item) => `<li>${escape(item)}</li>`).join("")}</ul></section>` : ""}
</main>
<script type="application/json" id="eaue-trace">${machineTrace(paper)}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
