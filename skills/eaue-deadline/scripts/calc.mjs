#!/usr/bin/env node
// eaue-deadline 纯日期计算：全部使用 Date.UTC 数字运算，不读取系统时钟。
// 本模块只做确定性计算与期间解析，供 compile.mjs 与测试直接调用。

export class CalcError extends Error {}

export const PERIOD_TYPES = ["自然日", "工作日", "月", "年"];
export const EXTEND_OPTIONS = ["是", "否"];

const DAY_MS = 86400000;

// 解析 YYYY-MM-DD 为 UTC 日序号；格式或日历日非法返回 null。
export function parseDate(str) {
  if (typeof str !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(str.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  // 钳位校验：如 2026-02-31 会被 UTC 进位到 3 月，此处排除。
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    return null;
  }
  return ms;
}

export function isValidDate(str) {
  return parseDate(str) !== null;
}

// 把 UTC 日序号格式化为 YYYY-MM-DD。
export function toDateStr(ms) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${day}`;
}

// 0=周日 … 6=周六。
export function weekday(ms) {
  return new Date(ms).getUTCDay();
}

export function isWeekend(ms) {
  const w = weekday(ms);
  return w === 0 || w === 6;
}

// holidaySet：Set<YYYY-MM-DD>；工作日 = 非周末且不在节假日表内。
export function isWorkday(ms, holidaySet) {
  if (isWeekend(ms)) return false;
  if (holidaySet && holidaySet.has(toDateStr(ms))) return false;
  return true;
}

export function addDays(ms, n) {
  return ms + n * DAY_MS;
}

export function lastDayOfMonth(y, mZeroBased) {
  return new Date(Date.UTC(y, mZeroBased + 1, 0)).getUTCDate();
}

// 按日历加 N 个月；目标月没有对应日时取该月最后一日（月末钳位）。
export function addMonths(ms, n) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const target = m + n;
  const ty = y + Math.floor(target / 12);
  const tm = ((target % 12) + 12) % 12;
  const last = lastDayOfMonth(ty, tm);
  return Date.UTC(ty, tm, Math.min(day, last));
}

// 按日历加 N 年；2 月 29 日在平年钳位到 2 月 28 日。
export function addYears(ms, n) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const last = lastDayOfMonth(y + n, m);
  return Date.UTC(y + n, m, Math.min(day, last));
}

// 期间解析：返回 { value, unit }；非法输入抛 CalcError。
// 自然日/工作日：N日；月：N个月；年：N年。
export function parsePeriod(periodStr, type) {
  if (typeof periodStr !== "string" || periodStr.trim() === "") {
    throw new CalcError("期间为空");
  }
  const raw = periodStr.trim();
  if (/^-\d/u.test(raw)) throw new CalcError(`期间为负数：${raw}`);

  const dayMatch = /^(\d+)日$/u.exec(raw);
  const monthMatch = /^(\d+)个月$/u.exec(raw);
  const yearMatch = /^(\d+)年$/u.exec(raw);

  let unit;
  let value;
  if (dayMatch) {
    unit = "day";
    value = Number(dayMatch[1]);
  } else if (monthMatch) {
    unit = "month";
    value = Number(monthMatch[1]);
  } else if (yearMatch) {
    unit = "year";
    value = Number(yearMatch[1]);
  } else {
    throw new CalcError(`期间写法非法：${raw}（应为 N日、N个月 或 N年）`);
  }
  if (value === 0) throw new CalcError(`期间为 0：${raw}`);
  if (!Number.isInteger(value) || value < 0) throw new CalcError(`期间非正整数：${raw}`);

  if (type === "自然日" || type === "工作日") {
    if (unit !== "day") {
      throw new CalcError(`类型为「${type}」时期间必须写 N日：${raw}`);
    }
  } else if (type === "月") {
    if (unit !== "month") throw new CalcError(`类型为「月」时期间必须写 N个月：${raw}`);
  } else if (type === "年") {
    if (unit !== "year") throw new CalcError(`类型为「年」时期间必须写 N年：${raw}`);
  }
  return { value, unit };
}

// 从起算日次日起数 N 个工作日，跳过周末与节假日表。
function countWorkdays(startMs, n, holidaySet) {
  let cursor = addDays(startMs, 1);
  let counted = 0;
  for (let guard = 0; guard < 4000; guard += 1) {
    if (isWorkday(cursor, holidaySet)) {
      counted += 1;
      if (counted === n) return cursor;
    }
    cursor = addDays(cursor, 1);
  }
  throw new CalcError("工作日计算超出合理范围");
}

// 顺延到下一个工作日（含当日判断）。
function nextWorkday(ms, holidaySet) {
  let cursor = ms;
  for (let guard = 0; guard < 4000; guard += 1) {
    if (isWorkday(cursor, holidaySet)) return cursor;
    cursor = addDays(cursor, 1);
  }
  throw new CalcError("顺延计算超出合理范围");
}

// 计算单个事件的到期日。
// 参数：{ startDate: YYYY-MM-DD, period: 字符串, type, extend: 是|否, holidaySet }
export function computeDue({ startDate, period, type, extend, holidaySet }) {
  const startMs = parseDate(startDate);
  if (startMs === null) throw new CalcError(`起算日非法：${startDate}`);
  if (!PERIOD_TYPES.includes(type)) throw new CalcError(`期间类型非法：${type}`);
  if (!EXTEND_OPTIONS.includes(extend)) throw new CalcError(`顺延选项非法：${extend}`);
  const { value, unit } = parsePeriod(period, type);

  let rawMs;
  if (type === "自然日") {
    rawMs = addDays(startMs, value);
  } else if (type === "工作日") {
    rawMs = countWorkdays(startMs, value, holidaySet);
  } else if (type === "月") {
    rawMs = addMonths(startMs, value);
  } else {
    rawMs = addYears(startMs, value);
  }

  const rawStr = toDateStr(rawMs);
  const nonWorkday = !isWorkday(rawMs, holidaySet);
  let dueMs = rawMs;
  let extendedFrom = null;
  if (extend === "是" && nonWorkday) {
    dueMs = nextWorkday(rawMs, holidaySet);
    extendedFrom = rawStr;
  }

  return {
    rawDue: rawStr,
    due: toDateStr(dueMs),
    nonWorkday,
    extended: dueMs !== rawMs,
    extendedFrom,
    weekday: weekday(dueMs),
    startDate: toDateStr(startMs),
    periodUnit: unit,
    periodValue: value,
  };
}

// 两个日期之间相差的整天数（b - a）。
export function daysBetween(aStr, bStr) {
  const a = parseDate(aStr);
  const b = parseDate(bStr);
  if (a === null || b === null) throw new CalcError("日期非法，无法计算相差天数");
  return Math.round((b - a) / DAY_MS);
}
