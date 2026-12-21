# Lex Search 法律检索

面向法科生的法律检索技能：把一个具体法律问题或案件争议拆解为检索线索，留下检索日志与来源台账，核验法条、案例与学理文献后生成可追溯的类案检索报告。

## 能做什么

- 按「主体—行为—过错—责任—依据」拆解争议焦点，展开同义词、上下位概念并构造布尔检索式。
- 记录每次检索运行：平台、检索式、日期、命中概况、筛选结论，形成可复查的检索日志。
- 维护统一来源台账：法条、司法解释、案例、论文、网页分类型登记，标注 `verified / unverified / not_found` 核验状态。
- 按法律关系、主体地位、被诉行为、过错认定、必要措施、裁判结果、程序审级比对类案，写出相似点与区别点。
- 编译生成 `交付/类案检索报告.md` 与 `search.json`，未核验来源在报告中汇总提示，检索局限单独成节。

## 不适用什么

- 不替代律师出具法律意见，不做胜诉预测；结论需结合官方原文复核。
- 不自动联网检索全部商业数据库；没有可用搜索工具时，交付检索式与待查清单，并如实标注未实际检索。
- 不适合单纯的条文背诵、案例速览或论文写作（分别对应 `lex-statute`、`lex-case`、`lex-read`、`lex-topic`）。

## 安装

技能目录独立可拷贝，复制到对应 Agent 的技能目录即可使用。

通用 `.agents/skills/` 目录：

```sh
cp -R skills/eaue-search .agents/skills/
```

Claude Code：

```sh
cp -R skills/eaue-search ~/.claude/skills/
```

OpenAI Codex：

```sh
cp -R skills/eaue-search ~/.codex/skills/
```

仓库根目录提供 `scripts/install-skills.mjs`，可一键安装到多个 Agent 目录：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-search
```

运行脚本需要 Node.js 22；技能本身无第三方依赖，只用 `node:` 内置模块。

## 示例对话

**用户**：电商平台上卖家销售假冒注册商标商品，平台要在什么情况下承担帮助侵权责任？帮我做一份类案检索报告。

**技能**：先拆争议焦点（通知是否合格、平台是否明知应知、必要措施是否及时适当），登记法条与待查案例，按渠道清单检索并逐条记入 `log.md`；编译后交付类案检索报告，列明相似点、区别点、效力层级与检索局限。

**用户**：先不用联网，把检索式和待查案例清单给我，我自己去裁判文书网查。

**技能**：按焦点给出检索式模板与渠道清单，台账中标注「未实际联网检索」；用户回填检索结果后，再继续核验与成文。

## 工作流与脚本命令

1. **准入校验**：核对检索问题；缺问题只问一次，仍缺则停止。
2. **建档**：在任务目录写 `log.md`、`sources.md`、`report.md` 草稿。
3. **起草**：按 `references/format.md` 的标记语法写正文，引注只用 `[S1@定位]`。
4. **编译校验**：

```sh
node scripts/compile.mjs <任务目录>
```

校验通过生成 `交付/类案检索报告.md` 与 `search.json`；校验不通过非零退出，不写交付文件。

查看用法：

```sh
node scripts/compile.mjs --help
```

退出码：`0` 成功；`1` 校验不通过（不落盘）；`2` 用法或路径错误。

## 目录结构

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环与硬要求 |
| `README.md` | 本文件 |
| `agents/openai.yaml` | Agent 界面元数据 |
| `plugin.json` | 插件清单 |
| `references/format.md` | 标记语法与字段定义 |
| `references/search-strategy.md` | 争点拆解、检索式模板、渠道清单、类案相似性要素 |
| `references/sources.md` | 台账格式、核验口径与引注规则 |
| `scripts/compile.mjs` | 编译入口 CLI |
| `scripts/core.mjs` | 解析、校验与报告生成逻辑 |
| `examples/task/` | 教学示例任务（含匿名化案例与未核验来源） |
| `tests/` | `node --test` 测试用例 |

## 测试

```sh
npm test
```

测试覆盖示例端到端编译、硬门槛失败且不落盘、两次编译产物字节一致、域逻辑解析与校验规则。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。
