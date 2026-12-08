import assert from "node:assert/strict";
import test from "node:test";
import { parseArticle, parseSources, segments, countText } from "../scripts/core.mjs";

const SAMPLE = `@title 把复杂讲简单
@subtitle 副题
@genre 演讲稿
@author 林知远
@minutes 4

// 注释行不进入正文
# 开场｜先讲一次失败
第一段 [S1@第 12 页] 后半句。

> 引文一句 [S2@00:12:30]

- 列表一
- 列表二

# 收束
最后一段。
`;

test("解析头部、小节、眉题与块类型", () => {
  const { meta, sections } = parseArticle(SAMPLE);
  assert.equal(meta.title, "把复杂讲简单");
  assert.equal(meta.genre, "演讲稿");
  assert.equal(sections.length, 2);
  assert.equal(sections[0].heading, "开场");
  assert.equal(sections[0].kicker, "先讲一次失败");
  assert.deepEqual(sections[0].blocks.map((block) => block.type), ["p", "quote", "list"]);
  assert.deepEqual(sections[0].blocks[2].items, ["列表一", "列表二"]);
  assert.equal(sections[1].heading, "收束");
});

test("英文换行处补空格，中文换行不补", () => {
  const { sections } = parseArticle("@title T\n# 节\npublic speaking is\nan editing problem\n中文第一行\n中文第二行");
  assert.equal(sections[0].blocks[0].text, "public speaking is an editing problem中文第一行中文第二行");
});

test("引用标记拆成文本与定位", () => {
  const parts = segments("前文 [S1@第 12 页] 后文 [S2]");
  assert.deepEqual(parts, [
    { text: "前文 " },
    { cite: { id: "S1", locator: "第 12 页" } },
    { text: " 后文 " },
    { cite: { id: "S2", locator: "" } },
  ]);
});

test("字数按汉字、数字与英文词计", () => {
  assert.equal(countText("二零二六"), 4);
  assert.equal(countText("2026 年"), 5);
  assert.equal(countText("AI 与 机器学习"), 1 + 5);
  assert.equal(countText("，。！"), 0);
});

test("缺标题、缺正文、台账格式错误时报错", () => {
  assert.throws(() => parseArticle("# 只有小节\n正文。", "x.txt"), /缺少 @title/u);
  assert.throws(() => parseArticle("@title 题目\n# 空节\n\n# 有节\n正文。"), /没有正文段落/u);
  assert.throws(() => parseSources("## S1\n随便一行"), /台账行写成/u);
});

test("台账解析出编号与字段", () => {
  const sources = parseSources("## S1\n- 题名：测试\n- 核验：pass 2026-12-07\n\n## S2（更正 S1）\n- 题名：改\n- 核验：pending\n");
  assert.equal(sources.size, 2);
  assert.equal(sources.get("S1").fields["题名"], "测试");
  assert.match(sources.get("S1").fields["核验"], /^pass/u);
});