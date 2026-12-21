import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = () => mkdtempSync(join(tmpdir(), "eaue-comment-"));

export function example() {
  const dir = temp();
  cpSync(join(ROOT, "examples", "task"), dir, { recursive: true });
  return dir;
}

export function write(dir, name, content) {
  writeFileSync(join(dir, name), content, "utf8");
}

export function read(dir, ...parts) {
  return readFileSync(join(dir, ...parts), "utf8");
}

export function run(args) {
  return spawnSync(process.execPath, [join(ROOT, "scripts", "compile.mjs"), ...args], {
    encoding: "utf8",
  });
}

// 合成台账与审计记录（测试用最小合法集）。
export const SYNTH_LEDGER = `## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | case | 合成教学判决（匿名化） | 某法院 | 2024-01-01 | 教学节选 | 理由部分 |  | verified | 教学示例 |
| S2 | statute | 中华人民共和国民法典 第五百七十七条 | 全国人民代表大会 | 2020-05-28 | 全国人大法律法规数据库 | 第五百七十七条 | https://flk.npc.gov.cn/ | verified | 违约责任 |
| S4 | journal | 合成教学论文（化名） | 化名作者 | 2023 | 教学刊名 | 观点部分 |  | unverified | 待查原文 |
`;

export const SYNTH_AUDIT = `## 核验记录

| id | identity | locator | note |
|---|---|---|---|
| S1 | pass | pass | 合成示例核验通过 |
| S2 | pass | pass | 条文与数据库比对 |
| S4 | unverified | unverified | 未查到论文原文 |
`;
