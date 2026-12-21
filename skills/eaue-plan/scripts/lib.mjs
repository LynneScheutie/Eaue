// eaue-plan 领域逻辑：计划解析、三轮排程、进度统计。
// 只用 node: 内置模块；不联网；所有日期来自 plan.md 或命令行参数，不读取系统当前时间。
// 日期运算一律基于 Date.UTC 纯数字，避免时区偏差。

const DAY_MS = 86400000;

// 难度 1–5 对应的单任务估算分钟数。
export const MINUTES_BY_DIFFICULTY = [25, 40, 55, 70, 90];
export const REVIEW_INTERVALS = [1, 3, 7];
export const STATUSES = ["done", "partial", "missed"];

export class PlanError extends Error {
  constructor(message) {
    super(message);
    this.name = "PlanError";
  }
}

// ---------- 日期工具 ----------

export function parseDateKey(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
  if (!m) throw new PlanError(`日期格式应为 YYYY-MM-DD：${s}`);
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const t = Date.UTC(y, mo, d);
  const back = new Date(t);
  if (
    back.getUTCFullYear() !== y ||
    back.getUTCMonth() !== mo ||
    back.getUTCDate() !== d
  ) {
    throw new PlanError(`日期不存在：${s}`);
  }
  return t;
}

export function dateKey(t) {
  const d = new Date(t);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(key, n) {
  return dateKey(parseDateKey(key) + n * DAY_MS);
}

export function diffDays(fromKey, toKey) {
  return Math.round((parseDateKey(toKey) - parseDateKey(fromKey)) / DAY_MS);
}

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function weekdayKey(key) {
  return WEEKDAYS[new Date(parseDateKey(key)).getUTCDay()];
}

export function minutesFor(difficulty) {
  return MINUTES_BY_DIFFICULTY[difficulty - 1];
}

// ---------- plan.md 解析 ----------

function collectAll(re, text) {
  const out = [];
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(text)) !== null) out.push(m.slice(1));
  return out;
}

export function parsePlan(text, todayOverride) {
  if (typeof text !== "string" || text.trim() === "") {
    throw new PlanError("plan.md 为空，无法读取计划登记");
  }

  const examRaw = collectAll(/\\exam\{([^}]+)\}\{([^}]+)\}/g, text);
  const todayMatch = /\\today\{([^}]+)\}/.exec(text);
  const dailyMatch = /\\daily\{([^}]+)\}/.exec(text);
  const topicRaw = collectAll(
    /\\topic\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  );

  if (examRaw.length === 0) {
    throw new PlanError("缺少 \\exam{科目}{YYYY-MM-DD}，无法确定考试日期");
  }
  const exams = examRaw.map(([subject, date]) => {
    const trimmedDate = date.trim();
    parseDateKey(trimmedDate); // 校验合法性
    return { subject: subject.trim(), date: trimmedDate };
  });
  exams.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  let today = todayOverride ? todayOverride.trim() : todayMatch?.[1]?.trim();
  if (!today) throw new PlanError("缺少考试当日基准日期：请传 --today YYYY-MM-DD 或在 plan.md 写 \\today{...}");
  parseDateKey(today);

  if (!dailyMatch) throw new PlanError("缺少 \\daily{每天可用分钟}");
  const daily = Number(dailyMatch[1].trim());
  if (!Number.isInteger(daily) || daily <= 0) {
    throw new PlanError("\\daily 必须是正整数（每天可用分钟）");
  }

  if (topicRaw.length === 0) {
    throw new PlanError("缺少 \\topic{科目}{章节}{难度1-5}{自评1-5} 章节清单");
  }

  const topics = [];
  const seen = new Set();
  for (const [subject, chapter, difficulty, selfRating] of topicRaw) {
    const subj = subject.trim();
    const chap = chapter.trim();
    const diff = Number(difficulty.trim());
    const self = Number(selfRating.trim());
    if (!Number.isInteger(diff) || diff < 1 || diff > 5) {
      throw new PlanError(`章节「${chap}」难度须为 1–5，实际为 ${difficulty.trim()}`);
    }
    if (!Number.isInteger(self) || self < 1 || self > 5) {
      throw new PlanError(`章节「${chap}」自评须为 1–5，实际为 ${selfRating.trim()}`);
    }
    const key = `${subj}/${chap}`;
    if (seen.has(key)) throw new PlanError(`章节重复登记：${key}`);
    seen.add(key);
    topics.push({
      key,
      subject: subj,
      chapter: chap,
      difficulty: diff,
      selfRating: self,
      minutes: minutesFor(diff),
    });
  }

  const examDate = exams[0].date;
  if (diffDays(today, examDate) < 0) {
    throw new PlanError(`--today ${today} 晚于最早考试日期 ${examDate}，无法排程`);
  }

  return { today, exams, examDate, daily, topics };
}

// ---------- 排程 ----------

// 基础轮优先级：自评低优先（更不熟），难度高优先（更吃力）。
export function priorityScore(topic) {
  return (6 - topic.selfRating) * 10 + topic.difficulty;
}

function splitRounds(scheduled) {
  const n = scheduled.length;
  if (n === 0) return { base: [], strengthen: [], sprint: [] };
  let baseLen;
  let sprintLen;
  if (n >= 10) {
    baseLen = Math.ceil(0.5 * n);
    sprintLen = Math.min(7, Math.max(3, Math.round(0.25 * n)));
  } else if (n >= 6) {
    baseLen = Math.ceil(0.5 * n);
    sprintLen = 3;
  } else {
    baseLen = Math.max(1, n - 3);
    sprintLen = Math.min(3, n);
  }
  if (baseLen + sprintLen > n) baseLen = n - sprintLen;
  const base = scheduled.slice(0, baseLen);
  const sprint = scheduled.slice(n - sprintLen);
  const strengthen = scheduled.slice(baseLen, n - sprintLen);
  return { base, strengthen, sprint };
}

function makeTask(topic, type, note) {
  return { topic: topic.key, chapter: topic.chapter, subject: topic.subject, type, minutes: topic.minutes, note };
}

// 在指定日内按贪心放入任务；剩余放不下的任务留在队列末尾。
function fillDay(day, queue, daily) {
  let remaining = daily - day.tasks.reduce((s, t) => s + t.minutes, 0);
  const rest = [];
  for (const task of queue) {
    if (task.minutes <= remaining) {
      day.tasks.push(task);
      remaining -= task.minutes;
    } else {
      rest.push(task);
    }
  }
  return rest;
}

export function buildSchedule(plan) {
  const { today, examDate, daily, topics } = plan;
  const buffer = addDays(examDate, -1);

  const calendar = [];
  let cur = addDays(today, 1);
  while (cur < examDate) {
    calendar.push({ date: cur, buffer: cur === buffer, tasks: [] });
    cur = addDays(cur, 1);
  }
  const scheduled = calendar.filter((d) => !d.buffer);
  const rounds = splitRounds(scheduled);
  for (const day of rounds.base) day.round = "基础轮";
  for (const day of rounds.strengthen) day.round = "强化轮";
  for (const day of rounds.sprint) day.round = "冲刺轮";
  for (const day of calendar) if (!day.round) day.round = "机动日";

  const dayByDate = new Map(calendar.map((d) => [d.date, d]));
  const ordered = [...topics].sort((a, b) => {
    const s = priorityScore(b) - priorityScore(a);
    return s !== 0 ? s : a.key.localeCompare(b.key, "zh-Hans-CN");
  });

  // 基础轮：首次学习；装不下的任务作为溢出队列顺延到后续日程。
  let queue = ordered.map((t) => makeTask(t, "learn", "首次通读与框架梳理"));
  for (const day of rounds.base) {
    queue = fillDay(day, queue, daily);
  }
  const spill = queue;

  const learnDate = new Map();
  for (const day of calendar) {
    for (const task of day.tasks) {
      if (task.type === "learn") learnDate.set(task.topic, day.date);
    }
  }

  // 回访点：首次学习后 +1/+3/+7 天，落在考试之前且避开机动日。
  const reviewPoints = [];
  const overflowReviews = [];
  for (const topic of ordered) {
    const start = learnDate.get(topic.key);
    if (!start) continue;
    for (const interval of REVIEW_INTERVALS) {
      const date = addDays(start, interval);
      if (date >= examDate || date === buffer) continue;
      reviewPoints.push({ topic: topic.key, chapter: topic.chapter, date, interval });
      const reviewTask = {
        topic: topic.key,
        chapter: topic.chapter,
        subject: topic.subject,
        date,
        type: "review",
        minutes: Math.min(topic.minutes, 15),
        note: `间隔 ${interval} 天回访：主动回忆自测`,
      };
      const target = dayByDate.get(date);
      const used = target.tasks.reduce((s, t) => s + t.minutes, 0);
      if (target && !target.buffer && used + reviewTask.minutes <= daily) {
        target.tasks.push(reviewTask);
      } else {
        overflowReviews.push(reviewTask);
      }
    }
  }
  overflowReviews.sort((a, b) => a.date.localeCompare(b.date) || a.topic.localeCompare(b.topic));

  // 强化轮：刷题/案例 + 法条背诵（仅难度 5 的最薄弱章节追加）。
  const strengthenQueue = [];
  for (const topic of ordered) {
    strengthenQueue.push(makeTask(topic, "drill", "刷题与案例分析"));
    if (topic.difficulty === 5) {
      strengthenQueue.push(makeTask(topic, "recite", "法条要点背诵"));
    }
  }

  // 冲刺轮：默写与错题回顾；时长按章节估算折半，按 5 分钟取整。
  const sprintQueue = ordered.map((t) => ({
    ...makeTask(t, "memorize", "要点默写与错题回顾"),
    minutes: Math.max(15, Math.round(t.minutes / 2 / 5) * 5),
  }));

  // 强化轮：溢出基础任务 → 装不下的回访任务 → 刷题与背诵，逐日贪心装入。
  const pending = [...spill, ...overflowReviews, ...strengthenQueue];
  for (const day of scheduled) {
    if (day.round === "基础轮" || day.round === "冲刺轮") continue;
    pending.splice(0, pending.length, ...fillDay(day, pending, daily));
  }
  // 冲刺轮：先保证默写任务，再装入强化轮溢出任务。
  for (const day of scheduled) {
    if (day.round !== "冲刺轮") continue;
    const restSprint = fillDay(day, sprintQueue, daily);
    sprintQueue.splice(0, sprintQueue.length, ...restSprint);
    const rest = fillDay(day, pending, daily);
    pending.splice(0, pending.length, ...rest);
  }
  const unplaced = [...pending, ...sprintQueue];

  const totalMinutes = calendar.reduce(
    (sum, d) => sum + d.tasks.reduce((s, t) => s + t.minutes, 0),
    0,
  );
  const reviewCount = reviewPoints.length;

  const stats = {
    totalTopics: topics.length,
    scheduledDays: scheduled.length,
    bufferDay: buffer,
    totalMinutes,
    reviewCount,
    unplacedCount: unplaced.length,
    rounds: {
      base: rounds.base.map((d) => d.date),
      strengthen: rounds.strengthen.map((d) => d.date),
      sprint: rounds.sprint.map((d) => d.date),
    },
  };

  return {
    meta: { today, examDate, exams: plan.exams, daily },
    topics,
    days: calendar,
    reviewPoints,
    unplaced,
    stats,
  };
}

// ---------- 报告渲染 ----------

const TYPE_LABELS = {
  learn: "首次学习",
  review: "回访自测",
  drill: "刷题案例",
  recite: "法条背诵",
  memorize: "默写错题",
};

// 回访任务带上是第几个间隔（+1/+3/+7 天），避免同日多项回访看起来像重复条目。
function taskLabel(task) {
  if (task.type === "review") {
    const interval = /间隔\s*(\d+)\s*天/u.exec(task.note ?? "")?.[1];
    return interval ? `${TYPE_LABELS.review}+${interval}天` : TYPE_LABELS.review;
  }
  return TYPE_LABELS[task.type];
}

export function renderPlanMarkdown(schedule) {
  const { meta, days, reviewPoints, stats, topics } = schedule;
  const lines = [];
  lines.push("# 复习计划");
  lines.push("");
  lines.push(`- 基准日期 today：${meta.today}`);
  lines.push(`- 最早考试日期：${meta.examDate}（距考试 ${diffDays(meta.today, meta.examDate)} 天）`);
  lines.push(`- 每日可用分钟：${meta.daily}`);
  lines.push("");
  lines.push("## 考试一览");
  lines.push("");
  lines.push("| 科目 | 日期 | 倒计时 |");
  lines.push("|---|---|---|");
  for (const exam of meta.exams) {
    lines.push(`| ${exam.subject} | ${exam.date} | ${diffDays(meta.today, exam.date)} 天 |`);
  }
  lines.push("");
  lines.push("## 三轮安排");
  lines.push("");
  const range = (dates) => (dates.length ? `${dates[0]} ~ ${dates[dates.length - 1]}` : "无");
  lines.push(`- 基础轮：${range(stats.rounds.base)}（自评低、难度高优先，首次通读后设 1/3/7 天回访点）`);
  lines.push(`- 强化轮：${range(stats.rounds.strengthen)}（刷题、案例分析、法条背诵）`);
  lines.push(`- 冲刺轮：${range(stats.rounds.sprint)}（要点默写与错题回顾）`);
  lines.push(`- 机动日：${stats.bufferDay}（不排固定任务，用于补齐落后任务）`);
  lines.push("");
  lines.push("## 周历表");
  lines.push("");
  lines.push("| 日期 | 星期 | 轮次 | 任务 | 当日分钟 |");
  lines.push("|---|---|---|---|---|");
  for (const day of days) {
    const tasks = day.tasks.map((t) => `${t.chapter}（${taskLabel(t)}，${t.minutes} 分钟）`).join("；");
    const minutes = day.tasks.reduce((s, t) => s + t.minutes, 0);
    lines.push(`| ${day.date} | ${weekdayKey(day.date)} | ${day.round} | ${tasks || "—"} | ${minutes} |`);
  }
  lines.push("");
  lines.push("## 回访点");
  lines.push("");
  lines.push("| 章节 | 间隔 | 日期 |");
  lines.push("|---|---|---|");
  for (const rp of reviewPoints) {
    lines.push(`| ${rp.chapter} | +${rp.interval} 天 | ${rp.date} |`);
  }
  lines.push("");
  if (schedule.unplaced.length > 0) {
    lines.push("## 未排入任务");
    lines.push("");
    lines.push("以下任务受每日可用分钟限制未能排入日程，建议在机动日补齐或收缩任务范围：");
    for (const t of schedule.unplaced) {
      lines.push(`- ${t.chapter}（${taskLabel(t)}，${t.minutes} 分钟）`);
    }
    lines.push("");
  }
  lines.push("## 章节清单");
  lines.push("");
  lines.push("| 科目 | 章节 | 难度 | 自评 | 估算分钟 |");
  lines.push("|---|---|---|---|---|");
  for (const t of topics) {
    lines.push(`| ${t.subject} | ${t.chapter} | ${t.difficulty} | ${t.selfRating} | ${t.minutes} |`);
  }
  lines.push("");
  lines.push("> 本计划由脚本按固定规则生成；日期、时长与排序均为确定性结果。");
  lines.push("");
  return lines.join("\n");
}

// ---------- 进度 ----------

export function parseProgress(text) {
  const records = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    records.push(JSON.parse(line));
  }
  records.sort((a, b) =>
    a.date.localeCompare(b.date) || a.topic.localeCompare(b.topic),
  );
  return records;
}

export function validateProgressRecord(plan, record, today) {
  if (!record || typeof record !== "object") throw new PlanError("进度记录格式非法");
  const { date, topic, status } = record;
  if (typeof date !== "string") throw new PlanError("进度记录缺少 date（YYYY-MM-DD）");
  parseDateKey(date);
  if (date < plan.today || date > plan.examDate) {
    throw new PlanError(`日期 ${date} 不在计划区间 ${plan.today} ~ ${plan.examDate} 内`);
  }
  if (typeof topic !== "string" || topic.trim() === "") throw new PlanError("进度记录缺少 topic 名称");
  const match = plan.topics.find((t) => t.chapter === topic || t.key === topic);
  if (!match) throw new PlanError(`计划中不存在章节：${topic}`);
  if (!STATUSES.includes(status)) throw new PlanError(`status 须为 ${STATUSES.join("|")}，实际为 ${status}`);
  if (record.minutes !== undefined) {
    if (!Number.isInteger(record.minutes) || record.minutes < 0) {
      throw new PlanError("minutes 须为非负整数");
    }
  }
  return { date, topic: match.key, status, minutes: record.minutes ?? 0 };
}

export function computeProgress(plan, records) {
  const counts = { done: 0, partial: 0, missed: 0 };
  for (const r of records) counts[r.status] += 1;
  const total = records.length;
  const completionRate = total === 0 ? 0 : Math.round((counts.done / total) * 1000) / 10;

  // 连续打卡天数：从最近一个有记录的日期向前回溯，连续有记录的天数。
  const activeDates = [...new Set(records.map((r) => r.date))].sort();
  let streak = 0;
  if (activeDates.length) {
    let cursor = activeDates[activeDates.length - 1];
    const set = new Set(activeDates);
    while (set.has(cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
  }

  const byTopic = new Map(plan.topics.map((t) => [t.key, { topic: t, records: [] }]));
  for (const r of records) byTopic.get(r.topic)?.records.push(r);

  const behind = [];
  for (const { topic, records: recs } of byTopic.values()) {
    const latest = recs[recs.length - 1];
    if (!latest || latest.status !== "done") {
      const nextDay = plan.days.find((d) => !d.buffer && d.date > plan.today);
      behind.push({
        key: topic.key,
        chapter: topic.chapter,
        latest: latest ? latest.status : "无记录",
        nextDate: nextDay ? nextDay.date : "计划区间内已无日程",
      });
    }
  }

  return { counts, total, completionRate, streak, activeDates, behind, byTopic };
}

export function renderProgressMarkdown(plan, report) {
  const lines = [];
  lines.push("# 进度追踪");
  lines.push("");
  lines.push(`- 基准日期 today：${plan.today}`);
  lines.push(`- 计划区间：${plan.today} ~ ${plan.examDate}`);
  lines.push(`- 记录总数：${report.total}`);
  lines.push(`- 完成（done）：${report.counts.done}；部分完成（partial）：${report.counts.partial}；未完成（missed）：${report.counts.missed}`);
  lines.push(`- 完成率：${report.completionRate}%`);
  lines.push(`- 连续打卡：${report.streak} 天`);
  lines.push("");
  lines.push("## 落后任务");
  lines.push("");
  if (report.behind.length === 0) {
    lines.push("暂无落后任务。");
  } else {
    lines.push("| 章节 | 最近状态 | 建议顺延日期 | 提示 |");
    lines.push("|---|---|---|---|");
    for (const b of report.behind) {
      const hint = b.latest === "无记录" ? "尚未开始，排入下一可用日程" : "按下一可用日程补齐，优先回访自测";
      lines.push(`| ${b.chapter} | ${b.latest} | ${b.nextDate} | ${hint} |`);
    }
  }
  lines.push("");
  lines.push("## 明细");
  lines.push("");
  lines.push("| 日期 | 章节 | 状态 | 分钟 |");
  lines.push("|---|---|---|---|");
  const all = [...report.byTopic.values()].flatMap((x) => x.records);
  all.sort((a, b) => a.date.localeCompare(b.date) || a.topic.localeCompare(b.topic));
  for (const r of all) {
    const chap = plan.topics.find((t) => t.key === r.topic)?.chapter ?? r.topic;
    lines.push(`| ${r.date} | ${chap} | ${r.status} | ${r.minutes} |`);
  }
  lines.push("");
  return lines.join("\n");
}
