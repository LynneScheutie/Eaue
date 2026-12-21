#!/usr/bin/env node
// eaue-deadline 总入口：读取 deadline.md 与 sources.md，校验硬门槛，调用 calc.mjs
// 计算到期日，渲染 期限日历.md、期限日历.ics 与 deadline.json。
// 用法：node scripts/compile.mjs <任务目录> [--today YYYY-MM-DD] [--help]

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CalcError,
  PERIOD_TYPES,
  EXTEND_OPTIONS,
  computeDue,
  daysBetween,
  isValidDate,
  parseDate,
} from "./calc.mjs";

class ValidationError extends Error {}

const HELP = [
  "用法：node scripts/compile.mjs <任务目录> [--today YYYY-MM-DD]",
  "",
  "读取任务目录下的 deadline.md（可选 holidays.txt），确定性计算各期限事件到期日：",
  "  交付/期限日历.md   倒计时总表、逐项说明、逾期与顺延提示、依据核验汇总",
  "  交付/期限日历.ics  全天日历事件，可被日历软件导入",
  "  deadline.json      结构化期限数据",
  "",
  "参数：",
  "  --today YYYY-MM-DD  基准日期，优先于 deadline.md 中的 \\today{}",
  "  --help              打印本用法并退出",
  "",
  "退出码：0 成功；1 校验不通过（清空交付目录、不落盘）；2 用法或路径错误。",
].join("\n");

const KIND_ENUM = ["statute", "judicial_interpretation", "case", "book", "journal", "web", "report", "other"];
const STATUS_ENUM = ["verified", "unverified", "not_found"];
const REF_RE = /\[S(\d+)@([^\]]+)\]/gu;

// ---------- 命令行参数 ----------

function parseFlags(argv) {
  const flags = { today: null };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help") {
      flags.help = true;
    } else if (arg.startsWith("--today=")) {
      flags.today = arg.slice("--today=".length);
    } else if (arg === "--today") {
      flags.today = argv[++i];
    } else if (arg.startsWith("--")) {
      throw new ValidationError(`未知参数：${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

// ---------- 解析 deadline.md ----------

function splitCells(line) {
  return line.split("|").map((c) => c.trim());
}

function parseDeadline(text) {
  const doc = {
    caseName: "",
    today: null,
    events: [],
    done: [],
    notes: [],
  };

  const eventRe = /^\\event\{(E\d+)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}$/u;
  const doneRe = /^\\done\{(E\d+)\}\{([^{}]*)\}\{([^{}]*)\}$/u;

  for (const rawLine of text.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line) continue;

    let m = /^\\case\{([^{}]*)\}$/u.exec(line);
    if (m) {
      doc.caseName = m[1].trim();
      continue;
    }
    m = /^\\today\{([^{}]*)\}$/u.exec(line);
    if (m) {
      doc.today = m[1].trim();
      continue;
    }
    m = /^\\note\{([^{}]*)\}$/u.exec(line);
    if (m) {
      doc.notes.push(m[1].trim());
      continue;
    }
    m = eventRe.exec(line);
    if (m) {
      const [, id, name, startDate, period, type, extend, stage, owner, basis] = m;
      doc.events.push({
        id,
        name: name.trim(),
        startDate: startDate.trim(),
        period: period.trim(),
        type: type.trim(),
        extend: extend.trim(),
        stage: stage.trim(),
        owner: owner.trim(),
        basis: basis.trim(),
      });
      continue;
    }
    m = doneRe.exec(line);
    if (m) {
      const [, id, doneDate, note] = m;
      doc.done.push({ id, doneDate: doneDate.trim(), note: note.trim() });
    }
  }
  return doc;
}

// ---------- 解析 sources.md ----------

function parseSources(text) {
  const rows = [];
  const lines = text.split(/\r?\n/u);
  let headerSeen = false;
  for (const line of lines) {
    const cells = splitCells(line);
    if (cells.length === 1 || cells[0] !== "") continue;
    const header = cells.slice(1, -1);
    if (header[0] === "id" && header.length === 10) {
      headerSeen = true;
      continue;
    }
    if (!headerSeen) continue;
    if (/^---/u.test(header[0] || "")) continue;
    const data = cells.slice(1, -1);
    if (data.length === 0) continue;
    rows.push(data);
  }
  if (!headerSeen) throw new ValidationError("sources.md 缺少十列台账表头");

  const map = new Map();
  for (const data of rows) {
    if (data.length !== 10) {
      throw new ValidationError(`sources.md 台账行应为十列，实际 ${data.length} 列：${data.join(" | ")}`);
    }
    const [id, kind, title, creator, date, container, locator, url, status, note] = data;
    if (!id) throw new ValidationError("sources.md 存在 id 为空的台账行");
    if (map.has(id)) throw new ValidationError(`sources.md 来源编号重复：${id}`);
    if (!KIND_ENUM.includes(kind)) throw new ValidationError(`sources.md 「${id}」kind 非法：${kind}`);
    if (!STATUS_ENUM.includes(status)) throw new ValidationError(`sources.md 「${id}」status 非法：${status}`);
    map.set(id, { id, kind, title, creator, date, container, locator, url, status, note });
  }
  return map;
}

function parseHolidays(text) {
  const set = new Set();
  for (const rawLine of text.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (!isValidDate(line)) throw new ValidationError(`holidays.txt 非法日期：${line}`);
    set.add(line);
  }
  return set;
}

// ---------- 依据校验 ----------

function validateBasis(event, sourceMap) {
  const refs = [];
  let match;
  REF_RE.lastIndex = 0;
  while ((match = REF_RE.exec(event.basis)) !== null) {
    const [, sid, locator] = match;
    const refId = `S${sid}`;
    const source = sourceMap.get(refId);
    if (!source) throw new ValidationError(`${event.id} 依据引用了不存在的来源：${refId}`);
    if (source.status === "not_found") {
      throw new ValidationError(`${event.id} 依据使用了 not_found 来源：${refId}`);
    }
    if (!locator.trim()) throw new ValidationError(`${event.id} 依据 ${refId} 定位为空`);
    refs.push({ id: refId, status: source.status, locator: locator.trim() });
  }
  const hasTag = refs.length > 0;
  const hasPending = /待核验/u.test(event.basis);
  if (!hasTag && !hasPending) {
    throw new ValidationError(`${event.id} 依据不合规：须含 [S#@定位] 或写「待核验」`);
  }
  return { refs, hasPending };
}

// ---------- 渲染 ----------

function escapeIcsText(text) {
  return String(text)
    .replace(/\\/gu, "\\\\")
    .replace(/;/gu, "\\;")
    .replace(/,/gu, "\\,")
    .replace(/\r?\n/gu, "\\n");
}

function periodLabel(period, type) {
  if (type === "月") return `${period}（按月）`;
  if (type === "年") return `${period}（按年）`;
  return `${period}（${type}）`;
}

function statusLabel(basisInfo, sourceMap) {
  if (basisInfo.hasPending && basisInfo.refs.length === 0) return "待核验";
  const statuses = basisInfo.refs.map((r) => r.status);
  if (statuses.every((s) => s === "verified")) return "verified";
  if (statuses.some((s) => s === "unverified")) return "unverified";
  return statuses[0] ?? "待核验";
}

function renderMarkdown(doc, today, events, holidayNote, sourceMap) {
  const lines = [];
  lines.push(`# 期限日历：${doc.caseName}`);
  lines.push("");
  lines.push(`- 基准日：${today}`);
  lines.push(`- 节假日表：${holidayNote}`);
  if (doc.notes.length) {
    lines.push(`- 说明：${doc.notes.join("；")}`);
  }
  lines.push("");

  lines.push("## 倒计时总表");
  lines.push("");
  lines.push("| 编号 | 事件 | 起算日 | 期间 | 到期日 | 剩余天数 | 依据核验状态 | 负责人 |");
  lines.push("|---|---|---|---|---|---|---|---|");
  for (const ev of events) {
    const remaining = ev.remainingDays;
    const remainText = ev.overdue ? `【已逾期】已逾期 ${Math.abs(remaining)} 天` : remaining === 0 ? "今日到期" : `剩余 ${remaining} 天`;
    const status = statusLabel(ev.basisInfo, sourceMap);
    lines.push(`| ${ev.id} | ${ev.name} | ${ev.startDate} | ${periodLabel(ev.period, ev.type)} | ${ev.due} | ${remainText} | ${status} | ${ev.owner} |`);
  }
  lines.push("");

  lines.push("## 逐项说明");
  lines.push("");
  for (const ev of events) {
    lines.push(`### ${ev.id} ${ev.name}`);
    lines.push("");
    lines.push(`- 起算日：${ev.startDate}`);
    lines.push(`- 期间：${periodLabel(ev.period, ev.type)}`);
    lines.push(`- 原始到期日：${ev.rawDue}`);
    lines.push(`- 到期日：${ev.due}`);
    if (ev.extended) lines.push(`- 顺延：是（原始到期日 ${ev.extendedFrom} 为非工作日，已顺延至 ${ev.due}）`);
    else if (ev.extend === "是") lines.push("- 顺延：是（到期日为工作日，未触发顺延）");
    else lines.push("- 顺延：否");
    if (ev.nonWorkday && ev.extend === "否") {
      lines.push(`- 提示：到期日 ${ev.rawDue} 为非工作日，且未设置顺延，请提前安排。`);
    }
    lines.push(`- 程序阶段：${ev.stage}`);
    lines.push(`- 负责人：${ev.owner}`);
    const basisShown = ev.basisInfo.hasPending && ev.basisInfo.refs.length === 0 ? "待核验" : ev.basis;
    lines.push(`- 依据：${basisShown}`);
    if (ev.done) {
      lines.push(`- 状态：已完成（完成日 ${ev.done.doneDate}${ev.done.note ? `，备注：${ev.done.note}` : ""}）`);
    } else if (ev.overdue) {
      lines.push(`- 状态：【已逾期】到期日 ${ev.due} 早于基准日，尚未完成。`);
    } else {
      lines.push(`- 状态：待办（${ev.remainingDays === 0 ? "今日到期" : `剩余 ${ev.remainingDays} 天`}）`);
    }
    lines.push("");
  }

  lines.push("## 逾期与顺延提示");
  lines.push("");
  const overdue = events.filter((e) => e.overdue);
  const extended = events.filter((e) => e.extended);
  const nonWorkday = events.filter((e) => e.nonWorkday && e.extend === "否");
  if (!overdue.length && !extended.length && !nonWorkday.length) {
    lines.push("- 无逾期、顺延或非工作日事项。");
  } else {
    for (const ev of overdue) {
      lines.push(`- 【已逾期】${ev.id} ${ev.name}：到期日 ${ev.due} 早于基准日 ${today}，尚未完成。`);
    }
    for (const ev of extended) {
      lines.push(`- 顺延：${ev.id} ${ev.name} 原始到期日 ${ev.extendedFrom} 为非工作日，已顺延至 ${ev.due}。`);
    }
    for (const ev of nonWorkday) {
      lines.push(`- 非工作日：${ev.id} ${ev.name} 到期日 ${ev.rawDue} 为非工作日（未顺延），请提前安排。`);
    }
  }
  lines.push("");

  lines.push("## 依据核验汇总");
  lines.push("");
  lines.push("| 编号 | 依据 | 核验状态 | 提示 |");
  lines.push("|---|---|---|---|");
  for (const ev of events) {
    const status = statusLabel(ev.basisInfo, sourceMap);
    let tip = "已与原文核对";
    if (status === "unverified") tip = "未取得原文，结论待核对，不得直接当作确定规则使用";
    else if (status === "待核验") tip = "依据尚未登记，需补充法条或案例";
    lines.push(`| ${ev.id} | ${ev.basis} | ${status} | ${tip} |`);
  }
  lines.push("");

  return lines.join("\n");
}

function renderIcs(events) {
  const out = [];
  out.push("BEGIN:VCALENDAR");
  out.push("VERSION:2.0");
  out.push("PRODID:-//eaue-deadline//Lex Deadline//CN");
  for (const ev of events) {
    const compact = ev.due.replace(/-/gu, "");
    const summary = escapeIcsText(`${ev.id} ${ev.name}`);
    const desc = escapeIcsText(
      `期间：${periodLabel(ev.period, ev.type)}；起算日：${ev.startDate}；依据：${ev.basis}；状态：${ev.overdue ? `已逾期 ${Math.abs(ev.remainingDays)} 天` : `剩余 ${ev.remainingDays} 天`}`,
    );
    out.push("BEGIN:VEVENT");
    out.push(`UID:${ev.id}@eaue-deadline`);
    out.push(`DTSTART;VALUE=DATE:${compact}`);
    out.push(`SUMMARY:${summary}`);
    out.push(`DESCRIPTION:${desc}`);
    out.push("END:VEVENT");
  }
  out.push("END:VCALENDAR");
  return out.join("\r\n") + "\r\n";
}

// ---------- 主流程 ----------

function run(taskDir, flags) {
  const deadlinePath = join(taskDir, "deadline.md");
  if (!existsSync(deadlinePath)) throw new ValidationError(`任务目录下找不到 deadline.md：${taskDir}`);
  const text = readFileSync(deadlinePath, "utf8");
  const doc = parseDeadline(text);

  const sourcesPath = join(taskDir, "sources.md");
  if (!existsSync(sourcesPath)) throw new ValidationError("任务目录下找不到 sources.md");
  const sourceMap = parseSources(readFileSync(sourcesPath, "utf8"));

  let holidaySet = new Set();
  let holidayNote = "未提供节假日表，仅按周末计算";
  const holidaysPath = join(taskDir, "holidays.txt");
  if (existsSync(holidaysPath)) {
    holidaySet = parseHolidays(readFileSync(holidaysPath, "utf8"));
    holidayNote = `已加载 holidays.txt（${holidaySet.size} 天节假日）`;
  }

  // 基准日：--today 优先于 \today。
  let today = flags.today ?? doc.today;
  if (!today) throw new ValidationError("缺少基准日：请在 deadline.md 写 \\today{} 或使用 --today 参数");
  if (!isValidDate(today)) throw new ValidationError(`基准日非法：${today}`);

  // 准入校验：事项名称、事件清单。
  if (!doc.caseName) throw new ValidationError("缺少事项名称：请在 deadline.md 写 \\case{}");
  if (doc.events.length === 0) throw new ValidationError("至少需要一个期限事件 \\event{}");

  // 事件编号连续：E1、E2 … 不跳号、不重复。
  const ids = doc.events.map((e) => Number(/^E(\d+)$/u.exec(e.id)?.[1]));
  if (ids.some((n) => !Number.isInteger(n))) throw new ValidationError("事件编号格式非法，应为 E1、E2 …");
  const sortedIds = [...ids].sort((a, b) => a - b);
  for (let i = 0; i < sortedIds.length; i += 1) {
    if (sortedIds[i] !== i + 1) {
      throw new ValidationError(`事件编号不连续：期望 E${i + 1}，实际出现 E${sortedIds[i]}`);
    }
  }
  if (new Set(ids).size !== ids.length) throw new ValidationError("事件编号重复登记");

  const doneMap = new Map(doc.done.map((d) => [d.id, d]));
  const events = [];
  const warnings = [];

  for (const ev of doc.events) {
    // 字段非空与枚举校验。
    if (!ev.name) throw new ValidationError(`${ev.id} 事件名为空`);
    if (!ev.startDate) throw new ValidationError(`${ev.id} 起算日为空`);
    if (!isValidDate(ev.startDate)) throw new ValidationError(`${ev.id} 起算日非法：${ev.startDate}`);
    if (!ev.period) throw new ValidationError(`${ev.id} 期间为空`);
    if (!PERIOD_TYPES.includes(ev.type)) throw new ValidationError(`${ev.id} 类型非法：${ev.type}`);
    if (!EXTEND_OPTIONS.includes(ev.extend)) throw new ValidationError(`${ev.id} 顺延选项非法：${ev.extend}`);
    if (!ev.stage) throw new ValidationError(`${ev.id} 程序阶段为空`);
    if (!ev.owner) throw new ValidationError(`${ev.id} 负责人为空`);
    if (!ev.basis) throw new ValidationError(`${ev.id} 依据为空`);

    const basisInfo = validateBasis(ev, sourceMap);

    let due;
    try {
      due = computeDue({
        startDate: ev.startDate,
        period: ev.period,
        type: ev.type,
        extend: ev.extend,
        holidaySet,
      });
    } catch (err) {
      if (err instanceof CalcError) throw new ValidationError(`${ev.id} ${err.message}`);
      throw err;
    }

    const done = doneMap.get(ev.id) ?? null;
    if (done) {
      if (!isValidDate(done.doneDate)) throw new ValidationError(`${ev.id} 完成日非法：${done.doneDate}`);
      if (parseDate(done.doneDate) < parseDate(ev.startDate)) {
        warnings.push(`${ev.id} 完成日 ${done.doneDate} 早于起算日 ${ev.startDate}，请核对。`);
      }
      if (parseDate(done.doneDate) > parseDate(due.due)) {
        warnings.push(`${ev.id} 完成日 ${done.doneDate} 晚于到期日 ${due.due}，请核对。`);
      }
    }

    const remainingDays = daysBetween(today, due.due);
    const overdue = !done && remainingDays < 0;

    events.push({
      id: ev.id,
      name: ev.name,
      startDate: ev.startDate,
      period: ev.period,
      type: ev.type,
      extend: ev.extend,
      stage: ev.stage,
      owner: ev.owner,
      basis: ev.basis,
      basisInfo,
      done,
      due: due.due,
      rawDue: due.rawDue,
      nonWorkday: due.nonWorkday,
      extended: due.extended,
      extendedFrom: due.extendedFrom,
      remainingDays,
      overdue,
    });
  }

  // 输出按到期日升序，同日期按编号排序。
  events.sort((a, b) => (a.due === b.due ? a.id.localeCompare(b.id, "zh-CN") : a.due.localeCompare(b.due)));

  // 校验全部通过后才落盘；先清空旧交付残留（含 .ics）。
  const deliverDir = join(taskDir, "交付");
  rmSync(deliverDir, { recursive: true, force: true });
  mkdirSync(deliverDir, { recursive: true });

  const markdown = renderMarkdown(doc, today, events, holidayNote, sourceMap);
  const ics = renderIcs(events);
  const payload = {
    meta: {
      case: doc.caseName,
      today,
      holidaysProvided: existsSync(holidaysPath),
      holidayCount: holidaySet.size,
      holidayNote,
    },
    events: events.map((ev) => ({
      id: ev.id,
      name: ev.name,
      startDate: ev.startDate,
      period: ev.period,
      type: ev.type,
      extend: ev.extend,
      stage: ev.stage,
      owner: ev.owner,
      basis: ev.basis,
      basisRefs: ev.basisInfo.refs,
      due: ev.due,
      rawDue: ev.rawDue,
      nonWorkday: ev.nonWorkday,
      extended: ev.extended,
      extendedFrom: ev.extendedFrom,
      remainingDays: ev.remainingDays,
      overdue: ev.overdue,
      done: ev.done,
    })),
    warnings,
  };

  writeFileSync(join(deliverDir, "期限日历.md"), markdown, "utf8");
  writeFileSync(join(deliverDir, "期限日历.ics"), ics, "utf8");
  writeFileSync(join(taskDir, "deadline.json"), `${JSON.stringify(payload, null, 2)}\n`, "utf8");

  return { events, warnings, holidayNote };
}

export async function main(argv) {
  let parsed;
  try {
    parsed = parseFlags(argv);
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    return 2;
  }
  const { flags, positional } = parsed;
  if (flags.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (positional.length !== 1) {
    process.stderr.write(`${HELP}\n`);
    return 2;
  }
  const taskDir = resolve(process.cwd(), positional[0]);
  if (!existsSync(taskDir)) {
    process.stderr.write(`任务目录不存在：${positional[0]}\n`);
    return 2;
  }

  try {
    const { events, warnings } = run(taskDir, flags);
    process.stdout.write(`已生成期限日历：${events.length} 个期限事件。\n`);
    for (const ev of events) {
      const remain = ev.overdue
        ? `已逾期 ${Math.abs(ev.remainingDays)} 天`
        : ev.remainingDays === 0
          ? "今日到期"
          : `剩余 ${ev.remainingDays} 天`;
      process.stdout.write(`${ev.id} ${ev.name}：${ev.due}（${remain}）\n`);
    }
    for (const w of warnings) process.stdout.write(`提示：${w}\n`);
    return 0;
  } catch (err) {
    // 校验失败：清空可能残留的交付目录与 JSON 后退出 1。
    const deliverDir = join(taskDir, "交付");
    rmSync(deliverDir, { recursive: true, force: true });
    rmSync(join(taskDir, "deadline.json"), { force: true });
    if (err instanceof ValidationError || err instanceof CalcError) {
      process.stderr.write(`${err.message}\n`);
      return 1;
    }
    process.stderr.write(`${err.message}\n`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await main(process.argv.slice(2));
  process.exit(code);
}
