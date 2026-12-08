# Eaue Episteme

以出处为起点写作简体中文论文的技能：纯文本写正文与台账，脚本编译后出两版带页下脚注的 Word，并留一份可复核的构建记录。

## 能写什么

题目加目标字数就能成稿，也能接着已有稿件改；大学论文、课程报告、法学引注风格的论述都在范围内。正文控制在目标字数 ±3%，章节数由字数决定，结语固定收在最后。

## 能核什么

按《法学引注手册》第二版核对身份、版本、原文位置与论点支持关系。原著署原作者，译本查原作者、译者全员、发行版次及同版页码；公开社媒新闻要求有确定结果与独立原始资料。构建时按 DOI、URL 验证来源身份，落盘后可用 `check-drift` 复核成果有没有被改动。

## 工作方式

正文 `paper.tex`、来源 `sources.md`、核验 `audit.md` 三份纯文本，一行一条。正文只留 `\src{S3@第32页}` 位置标记，引注全文由脚本从台账展开，模型不参与排版。

```sh
node scripts/compile.mjs 任务目录        # 三份文本 → research.json
node scripts/build-paper.mjs research.json 输出目录 --east-asian-font 宋体
node scripts/check-drift.mjs 输出目录    # 构建后复核
```

两版 Word 的差别：研究版带 `[S1]` 内部编号、核对链接、字数行与研究局限；提交版参考文献表用 `【1】` 起连续编号，省略研究局限。

## 安装

本仓库是按技能分目录的合集，装进 `.agents/skills/eaue` 时只取 `skills/eaue` 这一层：

```sh
git clone https://github.com/LynneScheutie/Eaue.git /tmp/eaue-src
mkdir -p .agents/skills
cp -R /tmp/eaue-src/skills/eaue .agents/skills/
```

运行需要 Node.js 22；Word 生成库已随包附带，见 [vendor/LICENSES.txt](vendor/LICENSES.txt)。

## 目录

- `SKILL.md` — 写作、核验与交付要求
- `references/` — 版面标记、台账、来源、检索、数据与引注规则
- `examples/` — 可直接编译的示例任务与输入样例
- `scripts/` — 编译、两版 Word 渲染、来源核验、成果复核
- `tests/` — 回归测试

## 测试

```sh
npm test
```

## 设计参考

[ペーパーワーク](https://github.com/jingzhe060905/paperwork) · [オープンドラフト](https://github.com/federicodeponte/opendraft) · [学術論文執筆スキル](https://github.com/xcl2005/academic-paper-writing-skill)
