# Eaue Nihongo

以现代简体中文为底，只在汉字字形层面优先采用日本汉字（新字体）的写法技能。语法、语序、词汇和语义保持中文不变，不引入假名或日语语法，也不为了日式外观替换词语。

## 规则要点

- 有对应日本汉字字形就换字形（如 权→権、图→図、经→経）。
- 一对多按上下文区分（如「发」在「发展」写作「発」，在「头发」写作「髪」）。
- 没有明确对应字形时保留简体中文。
- 代码、URL、文件路径和要求原样引用的内容不改。
- 直接输出转换后的文本，不解释转换过程。

完整规则与字形映射表见 [SKILL.md](SKILL.md)。

## 安装

```sh
git clone https://github.com/LynneScheutie/Eaue.git /tmp/eaue-src
mkdir -p .agents/skills
cp -R /tmp/eaue-src/skills/eaue-nihongo .agents/skills/
```

也可以直接使用仓库安装器：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-nihongo
```