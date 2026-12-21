import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = () => mkdtempSync(join(tmpdir(), "eaue-dd-"));

export function example() {
  const dir = temp();
  cpSync(join(ROOT, "examples", "task"), dir, { recursive: true });
  return dir;
}

export function write(dir, name, content) {
  writeFileSync(join(dir, name), content);
}

export function read(dir, ...parts) {
  return readFileSync(join(dir, ...parts), "utf8");
}

export function run(args) {
  return spawnSync(process.execPath, [join(ROOT, "scripts", "compile.mjs"), ...args], {
    encoding: "utf8",
  });
}

// 一份可通过校验的最小 dd.md，便于在测试中逐项变异。
export function baseDd() {
  return [
    "\\target{某测试公司（教学化名）}",
    "\\deal{股权投资}",
    "\\stance{投资方}",
    "\\scope{测试范围与假设：覆盖主体资格、股权结构、资产与知识产权、重大合同与劳动人事}",
    "",
    "\\item{D1}{主体资格}{事项一}{要点一}{材料一}{高}",
    "\\item{D2}{股权结构}{事项二}{要点二}{材料二}{高}",
    "\\item{D3}{资产与知识产权}{事项三}{要点三}{材料三}{中}",
    "\\item{D4}{重大合同}{事项四}{要点四}{材料四}{高}",
    "\\item{D5}{劳动人事}{事项五}{要点五}{材料五}{中}",
    "",
    "\\flag{F1}{已知红旗一}{待核验：依据待核}{建议一}",
    "\\gap{G1}{资料缺口一}{追问对象一}",
    "\\note{局限与声明：本清单为学习辅助，不构成法律意见}",
    "",
  ].join("\n");
}
