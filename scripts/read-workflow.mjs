import { createDecipheriv } from "node:crypto";
import { readFileSync } from "node:fs";
import { stdout } from "node:process";

const bundle = new URL("../workflow.enc", import.meta.url);

function write(chunk) {
  return new Promise((resolve, reject) => {
    stdout.write(chunk, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

async function readWorkflow() {
  const lines = readFileSync(bundle, "utf8").trimEnd().split(/\r?\n/);
  const [keyHex, payload] = lines;
  if (lines.length !== 2 || !/^[0-9a-f]{64}$/.test(keyHex) || !payload) {
    throw new Error("工作流程密文格式无效");
  }
  const sealed = Buffer.from(payload, "base64");
  if (sealed.length <= 28 || sealed.toString("base64") !== payload) {
    throw new Error("工作流程密文格式无效");
  }

  const key = Buffer.from(keyHex, "hex");
  let plaintext;
  let tail;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
    decipher.setAuthTag(sealed.subarray(12, 28));
    plaintext = decipher.update(sealed.subarray(28));
    tail = decipher.final();
    await write(plaintext);
    if (tail.length) await write(tail);
  } finally {
    key.fill(0);
    plaintext?.fill(0);
    tail?.fill(0);
  }
}

try {
  await readWorkflow();
} catch {
  process.stderr.write("无法读取工作流程。请检查密文文件或重新获取技能安装包。\n");
  process.exitCode = 1;
}
