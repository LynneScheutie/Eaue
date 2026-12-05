# 选题与提纲 · 第 1–4 步

1. 题目与字数缺一时暂停生成。创建独立任务目录。用户已提供文稿且明确请求处理时，登记现有题目与字数并转至第 13 步。
2. 在给定主题与材料范围内生成恰好 20 个互异、可获得证据的题目。写入 topics.json 字符串数组，执行 `node scripts/workflow.mjs choose 任务目录/request.json 任务目录/topics.json` 等概率抽一题。
3. 写 brief.json，包含 `title, question, thesis, terms, sections`。先按目标字数确定章节总数 `N = max(4, min(10, ceil(目标字数 / 1000)))`，摘要不计入 N。`sections` 必须恰好有 N 项，各项含 `heading, purpose, words`，总字数分配等于目标字数。最后一项固定为“结语”或“结论”，其后不得有任何章节；不要先按固定模板生成 8 或 10 章，再用压缩文字凑字数。可用 `terms` 数组选择本章需要的术语。每章说明要证明什么，分配正整数字数。记录最强对立解释，供第 10 步检查。
4. 展示正式题目，询问是否需要 PPT、HTML。已明确的选项沿用。将 `title, ppt, html` 与 request.json 的字段存进 job.json。后续用同一正式题目。
