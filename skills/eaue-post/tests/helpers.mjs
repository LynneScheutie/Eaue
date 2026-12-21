import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const temp = () => mkdtempSync(join(tmpdir(), "eaue-post-"));

// 复制示例任务到临时目录，不修改 examples/ 原件。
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

// 最小合法台账（测试用合成数据）。
export const BASE_LEDGER = `## 来源

| id | kind | title | creator | date | container | locator | url | status | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | statute | 中华人民共和国著作权法 第三条 | 全国人民代表大会常务委员会 | 2020-11-11 | 全国人大法律法规数据库 | 第三条 | https://flk.npc.gov.cn/ | verified | 作品定义与受保护客体 |
| S2 | statute | 中华人民共和国著作权法 第十条 | 全国人民代表大会常务委员会 | 2020-11-11 | 全国人大法律法规数据库 | 第十条 | https://flk.npc.gov.cn/ | verified | 著作权权能列举 |
| S3 | journal | 教学示例学理观点（化名） | 教学化名作者 | 2023 | 教学刊名 | 观点部分 |  | unverified | 仅见二手转述，待查原文 |
`;

// 生成一份可编译的 post.md；fields 可覆盖对应命令参数。
export function makePost(fields = {}) {
  const f = {
    title: "AI 生成图片有没有著作权？",
    alts: ["用 AI 画图，版权归谁？", "一张 AI 图背后的著作权问题"],
    platform: "微信公众号",
    audience: "社会公众",
    words: "1200",
    hook: "点开社交平台，越来越多插画、海报、头像来自人工智能生成工具。有人直接把 AI 生成的图当作自己的作品发布，也有人在商用时才发现：这张图到底归谁、能不能用，法律上并没有想当然的答案。本文围绕 AI 生成图片的著作权问题，梳理读者最关心的三个争点。",
    background: "随着生成式人工智能工具普及，用户输入文字提示词、选择参数后即可获得图片。围绕这些图片，实践中出现几类常见疑问：AI 生成图是否受著作权法保护；模型训练中使用他人作品是否落入合理使用；生成内容在使用者、工具提供者与平台之间如何分配权利与责任。本文基于公开规范整理，不针对任何在审案件作有罪或败诉预判，个案结论以生效裁判为准。",
    issues: [
      { id: "P1", issue: "AI 生成图是否构成著作权法意义上的作品？", rule: "根据《中华人民共和国著作权法》第三条，作品是指文学、艺术和科学领域内具有独创性并能以一定形式表现的智力成果。受保护的前提是存在人的独创性表达：需要有选择、安排、判断等智力投入，而非机械、自动产出。", cite: "[S1@第三条]", apply: "回到 AI 生成图片场景，判断重点不在于工具名称，而在于使用者在提示词设计、参数调整、画面筛选与后期修改中是否留下了独创性贡献。如果只是输入一句简单指令、直接采用机器给出的第一张图，主张作品保护的空间通常较小；如果使用者反复打磨构图、色彩与细节，并进行了实质性后期创作，其成果更可能被认定为智力成果。具体认定仍由司法机关结合证据判断，本文不替代个案结论。" },
      { id: "P2", issue: "训练数据使用是否构成合理使用？", rule: "模型训练阶段会接触大量既有文字、图片作品。合理使用的边界需要结合使用目的、被使用作品性质、使用部分比例及对作品市场影响等因素判断；相关规则在学理与实务中仍有讨论，本条依据待核验，不作定论。", cite: "待核验", apply: "一种学理观点认为，训练过程中的数据提取与最终生成内容并不完全对应，未必构成对原作品的复制使用；另一种观点则担心大规模抓取会压缩原作者的许可空间。[S3@观点部分] 对普通使用者而言，稳妥做法是保留来源与授权记录，避免在不清楚训练数据授权情况时，把生成内容直接用于商业竞品或敏感场景。具体规则以现行法律与生效裁判为准。" },
      { id: "P3", issue: "生成内容的权利归属与平台责任如何分配？", rule: "《中华人民共和国著作权法》第十条列举了著作权人的署名权、复制权、发行权、信息网络传播权等权利。权利归属通常先看工具服务条款与使用者约定；网络平台对用户上传内容负有与其过错相适应的注意义务，接到合格通知后应及时采取必要措施。", cite: "[S2@第十条]", apply: "实践中，使用者能否对外授权 AI 生成图，取决于其对成果是否享有可主张的权利，以及工具协议如何约定。平台并不当然为所有生成内容兜底，但明知侵权仍不处理、重复侵权未采取措施的，可能承担相应责任。个人发布前应核对来源、授权与他人肖像、商标等要素，避免把未经授权的素材混入生成内容。" },
    ],
    takeaway: "第一，AI 生成图是否受保护，看人的独创性投入，不看工具本身。第二，训练数据与合理使用的边界仍在发展，商用前留存授权记录更稳妥。第三，权利归属先看服务条款与约定，平台责任与其过错相适应。第四，遇到具体纠纷，应结合证据咨询执业律师，不以本文结论替代法律意见。",
    risk: "常见误区包括：以为只要是自己亲手操作生成的图就当然享有完整著作权；以为在平台发布即可免责；以为 AI 生成内容不存在肖像、商标等在先权利风险。实际上，提示词中带入的他人形象、品牌标识，以及训练数据授权情况，都可能带来争议。发现被侵权或被投诉时，先固定证据、核对授权链条，再决定协商、投诉或诉讼。",
    limits: "本文基于公开规范与教学资料整理，未检索全部数据库；涉及在审案件的事实以官方公开信息与生效裁判为准。文中学理观点尚未核验原文，引用前须回到期刊或纸质版本复核；各地裁判口径可能存在差异，个案处理请咨询专业律师。",
    disclaimer: "本文为法律科普与学习辅助材料，不构成法律意见，也不针对任何具体案件出具诉讼策略。法条、案号、文献以官方文本为准。",
    hashtags: ["著作权", "AI", "法律科普", "知识产权"],
    note: "",
    ...fields,
  };

  const lines = [];
  lines.push(`\\title{${f.title}}`);
  for (const alt of f.alts) lines.push(`\\alt{${alt}}`);
  lines.push(`\\platform{${f.platform}}`);
  lines.push(`\\audience{${f.audience}}`);
  lines.push(`\\words{${f.words}}`);
  lines.push(`\\hook{${f.hook}}`);
  lines.push(`\\background{${f.background}}`);
  for (const p of f.issues) {
    lines.push(`\\issue{${p.id}}{${p.issue}}`);
    lines.push(`\\rule{${p.id}}{${p.rule}}{${p.cite}}`);
    lines.push(`\\apply{${p.id}}{${p.apply}}`);
  }
  lines.push(`\\takeaway{${f.takeaway}}`);
  lines.push(`\\risk{${f.risk}}`);
  lines.push(`\\limits{${f.limits}}`);
  lines.push(`\\disclaimer{${f.disclaimer}}`);
  f.hashtags.forEach((tag, i) => lines.push(`\\hashtag{T${i + 1}}{${tag}}`));
  if (f.note) lines.push(`\\note{${f.note}}`);
  return lines.join("\n") + "\n";
}

// 在临时目录写 post.md / sources.md 并跑 CLI；返回 spawnSync 结果。
export function compilePost(postText, ledgerText = BASE_LEDGER) {
  const dir = temp();
  write(dir, "post.md", postText);
  write(dir, "sources.md", ledgerText);
  const result = run([dir]);
  return { dir, result };
}
