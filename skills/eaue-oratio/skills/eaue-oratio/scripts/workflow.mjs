import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateRequest } from "./stage.mjs";

const read = (file) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/u, ""));

function choose(requestFile, topicsFile) {
  validateRequest(read(requestFile));
  const topics = read(topicsFile);
  if (!Array.isArray(topics)) throw new Error("topics.json 须为字符串数组");
  const unique = [...new Set(topics.map((topic) => String(topic).trim()).filter(Boolean))];
  if (unique.length < 3) throw new Error("至少准备 3 个互异题目");
  const picked = unique[randomInt(unique.length)];
  console.log(picked);
  const others = unique.filter((topic) => topic !== picked).slice(0, 3);
  if (others.length) console.error("备选：" + others.join("｜"));
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "") && cmd !== undefined) {
    if (cmd === "request" && args.length === 1) validateRequest(read(args[0]));
    else if (cmd === "choose" && args.length === 2) choose(args[0], args[1]);
    else throw new Error("用法：workflow.mjs request request.json｜choose request.json topics.json");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}