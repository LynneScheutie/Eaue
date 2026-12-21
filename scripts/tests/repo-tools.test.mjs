// 仓库级工具脚本的自测：node --test scripts/tests/*.test.mjs
// 覆盖跨 Agent 安装器与技能包校验器；依赖仓库里已存在法学技能（eaue-* / lex-*）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, readlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");
const node = process.execPath;
const run = (script, args) => spawnSync(node, [join(REPO, "scripts", script), ...args], { encoding: "utf8" });

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "eaue-root-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("install-skills：--project 复制安装 eaue-case，重复安装跳过，--force --link 改为链接", (t) => {
  const dir = tempDir(t);
  const first = run("install-skills.mjs", ["--project", dir, "--skills", "eaue-case"]);
  assert.equal(first.status, 0, first.stderr);
  const dest = join(dir, ".agents", "skills", "eaue-case");
  assert.ok(existsSync(join(dest, "SKILL.md")), "安装后应存在 SKILL.md");
  assert.ok(existsSync(join(dest, "references", "format.md")));
  assert.ok(existsSync(join(dest, "agents", "openai.yaml")));

  const second = run("install-skills.mjs", ["--project", dir, "--skills", "eaue-case"]);
  assert.equal(second.status, 0);
  assert.match(second.stdout, /已存在，跳过/u);

  const third = run("install-skills.mjs", ["--project", dir, "--skills", "eaue-case", "--force", "--link"]);
  assert.equal(third.status, 0, third.stderr);
  assert.ok(lstatSync(dest).isSymbolicLink(), "强制 + --link 后应为符号链接");
  const target = resolve(readlinkSync(dest));
  assert.equal(target, join(REPO, "skills", "eaue-case"));
});

test("install-skills：--dry-run 不写磁盘，--list 列出 eaue-* 技能", (t) => {
  const dir = tempDir(t);
  const dry = run("install-skills.mjs", ["--project", dir, "--skills", "eaue-*", "--dry-run"]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /预演/u);
  assert.ok(!existsSync(join(dir, ".agents")), "预演不应创建目录");

  const list = run("install-skills.mjs", ["--list"]);
  assert.equal(list.status, 0);
  for (const name of ["eaue-case", "eaue-statute", "eaue-read", "eaue-search", "eaue-drill", "eaue-moot", "eaue-topic", "eaue-commonlaw", "eaue-plan", "eaue-comment", "eaue-draft", "eaue-contract", "eaue-cite", "eaue-exam", "eaue-evidence", "eaue-client", "eaue-negotiate", "eaue-career", "eaue-present", "eaue-legal", "eaue-email", "eaue-memo", "eaue-deadline", "eaue-amend", "eaue-archive", "eaue-dd", "eaue-minutes", "eaue-post", "eaue-outline", "eaue-court"]) {
    assert.ok(list.stdout.includes(name), `--list 应包含 ${name}`);
  }
});

test("install-skills：未知 --agent 退出 2", () => {
  const res = run("install-skills.mjs", ["--agent", "nope", "--dry-run"]);
  assert.equal(res.status, 2);
  assert.match(res.stderr, /未知的 --agent/u);
});

test("check-skills：全部 eaue-* 法学技能通过跨 Agent 契约校验", () => {
  const res = run("check-skills.mjs", ["eaue-*"]);
  assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /错误 0/u);
  assert.match(res.stdout, /30 个法学技能/u);
});

test("test-skills --help 正常退出", () => {
  const res = run("test-skills.mjs", ["--help"]);
  assert.equal(res.status, 0);
  assert.match(res.stdout, /用法/u);
});