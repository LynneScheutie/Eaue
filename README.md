# Essay Automatic Writer Eisice

EAUE 是面向简体中文课程论文的 Agent Skill。给出主题和目标字数，它会拟定合适的题目，从中选出范围清楚的一题，再整理资料、撰写和校对。默认交付一份带脚注的 Word 定稿，资料不足之处会在文中标明。

## 安装

在 Codex 项目目录中运行以下命令。

```sh
git clone https://github.com/LynneScheutie/eaue.git .agents/skills/eaue
```

运行环境需要 Node.js。Word 导出所需组件已随仓库提供。[Codex 技能安装说明](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

## 使用

在 Codex 中调用 `$eaue`，并给出主题和字数。

```text
$eaue 主题：城市公共图书馆，字数：1800 字
```

如果有指定课程、写作重点或引注格式，可以一并说明。没有特别要求时，在询问后回复「按默认」即可。
