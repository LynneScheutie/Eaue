# 来源与核验台账

`sources.md` 和 `audit.md` 是模型手写的两张表，一行一条记录，没有嵌套和缩进。`compile` 把它们展开成校验器要的 JSON。

## sources.md

```md
## 来源

| id | kind | authors | title | venue | published | language | work | access | accessed_on | edition | doi | url |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S1 | book | 王泽鉴 | 民法总则 | 北京大学出版社 | 2009 | zh | original | fulltext | 2026-12-03 | 第2版 |  |  |
| S2 | journal | 陈兴良 | 刑法教义学 | 中外法学 | 2021 | zh | original | fulltext | 2026-12-03 |  |  |  |

## 核验记录

| source | provider | date | title | author | year | doi | url |
|---|---|---|---|---|---|---|---|
| S1 | 国家图书馆 | 2026-12-01 | 民法总则 | 王泽鉴 | 2009 |  | https://… |
| S1 | 出版社官网 | 2026-12-01 | 民法总则 | 王泽鉴 | 2009 |  | https://… |
```

空单元格表示该项不适用。列可以留空但不能少写或多写，`compile` 会按列数报错。

来源表全部列：`id, kind, authors, title, venue, published, language, work, access, accessed_on, edition, translators, nationality, volume, issue, first_page, collection, editors, degree, pattern, version, doi, url, local_reference, file_sha256`。

`kind` 取 book / journal / chapter / web / report / law / case / document / thesis / native；`access` 取 fulltext / abstract / metadata。译本的 `translators` 必须写全所有人，不能用"等"。

## audit.md

```md
## 来源核验

| source | round | status | evidence | finding |
|---|---|---|---|---|
| S1 | identity | pass | 国图与出版社目录作者、题名、年份、DOI 一致 | 来源存在且未撤稿 |
| S1 | edition | pass | 对照版权页第2版与译名页 | 版次与引注所记一致 |

## 定位核验

| claim | source | locator | relation | status | evidence | finding |
|---|---|---|---|---|---|---|
| C1 | S1 | 第32页 | support | pass | 打开原文该页核对 | 该页写明所引内容 |
```

`round` 只能是 `identity`（第一轮：文献身份）或 `edition`（第二轮：署名与版本）。`status` 为 pass / fail / unverified。

公开社媒来源另需结局证明，加三列：

```md
| claim | source | locator | relation | status | evidence | finding | outcome | outcome_source | outcome_locator |
|---|---|---|---|---|---|---|---|---|---|
| C6 | S12 | 原帖第2段 | support | pass | 原帖仍可打开 | 帖子发布了该说法 | 项目于2025年3月终止 | S14 | 公告第3项 |
```

`outcome` 填结果本身，`outcome_source` 指向独立原始材料，`outcome_locator` 是那份材料里的位置。

## 与 tex 的对应

`claim` 列写正文的最终 C 号，即第几个 `\claim` 或 `\quote`。段落增删后编号会变，重跑 `compile` 会按新位置重映射，但台账里的 C 号需要同步更新——`compile` 报"前提 Cx 在正文里不存在"时就是漏改了。

`source` 列写最终 S 号，即该来源在正文首次被引用的次序。
