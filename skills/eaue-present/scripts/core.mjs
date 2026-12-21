// eaue-present 课堂汇报与答辩展示：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

const SCENES = new Set(["课堂展示", "开题答辩", "模拟法庭陈词", "律所分享"]);
const KINDS = new Set([
  "statute",
  "judicial_interpretation",
  "case",
  "book",
  "journal",
  "web",
  "report",
  "other",
]);
const STATUSES = new Set(["verified", "unverified", "not_found"]);
const LEDGER_COLUMNS = [
  "id",
  "kind",
  "title",
  "creator",
  "date",
  "container",
  "locator",
  "url",
  "status",
  "note",
];

const QA_MIN = 3;
const REHEARSAL_MIN = 3;
const SLIDE_TOLERANCE = 0.1; // 幻灯片分钟之和相对目标时长 ±10%
const SPEECH_TOLERANCE = 0.3; // 中速估算时长相对幻灯片分钟之和 ±30%
const RATE_SLOW = 220; // 字/分钟（慢速，估算上限）
const RATE_FAST = 260; // 字/分钟（快速，估算下限）
const RATE_MID = 240; // 字/分钟（中速，估算中点）

const ARG_RE = /\{([^{}]*)\}/g;
const REF_RE = /\[S(\d+)(?:@([^\]]*))?\]/g;
function argsOf(line) {
  const out = [];
  let m;
  ARG_RE.lastIndex = 0;
  while ((m = ARG_RE.exec(line)) !== null) out.push(m[1].trim());
  return out;
}

export function refsOf(text) {
  const refs = [];
  let m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text)) !== null) {
    refs.push({ id: `S${m[1]}`, locator: (m[2] ?? "").trim() });
  }
  return refs;
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// ---------- 台账解析 ----------

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((s) => s.trim());
}

export function parseLedger(text) {
  const rows = [];
  const errors = [];
  const lines = (text ?? "").split(/\r?\n/);
  const tableLines = lines.filter((l) => l.trim().startsWith("|"));

  if (tableLines.length === 0) {
    errors.push("sources.md 缺少台账表格");
    return { sources: new Map(), errors };
  }

  const header = splitRow(tableLines[0]);
  if (header.length !== LEDGER_COLUMNS.length || header.some((h, i) => h !== LEDGER_COLUMNS[i])) {
    errors.push(`台账表头必须为：${LEDGER_COLUMNS.join(" | ")}`);
  }

  for (const line of tableLines.slice(2)) {
    const cells = splitRow(line);
    if (cells.length !== LEDGER_COLUMNS.length) {
      errors.push(`台账行列数不为 ${LEDGER_COLUMNS.length}：${line.trim()}`);
      continue;
    }
    const [id, kind, title, creator, date, container, locator, url, status, note] = cells;
    if (!/^S\d+$/.test(id)) errors.push(`台账编号非法：${id || "（空）"}`);
    if (!KINDS.has(kind)) errors.push(`来源类型非法：${id} ${kind}`);
    if (!STATUSES.has(status)) errors.push(`核验状态非法：${id} ${status}`);
    if (!title) errors.push(`来源标题为空：${id}`);
    rows.push({ id, kind, title, creator, date, container, locator, url, status, note });
  }

  const sources = new Map(rows.map((r) => [r.id, r]));
  return { sources, errors };
}

// ---------- talk.md 解析 ----------

export function parseTalk(text) {
  const out = {
    title: "",
    scene: "",
    minutes: null,
    audience: "",
    core: "",
    slides: [],
    scripts: new Map(),
    qas: [],
    timecheck: [],
    rehearsal: [],
    unknown: [],
  };
  let section = null;

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) continue;
    const cmd = cmdMatch[1];
    const args = argsOf(line);

    if (cmd === "outline") {
      section = "outline";
      continue;
    }
    if (cmd === "script" && args.length <= 1) {
      section = "script";
      continue;
    }
    if (cmd === "qa" && args.length <= 1) {
      section = "qa";
      continue;
    }

    switch (cmd) {
      case "title":
        out.title = args[0] ?? "";
        break;
      case "scene":
        out.scene = args[0] ?? "";
        break;
      case "minutes":
        out.minutes = toNumber(args[0] ?? "");
        break;
      case "audience":
        out.audience = args[0] ?? "";
        break;
      case "core":
        out.core = args[0] ?? "";
        break;
      case "slide": {
        const [id, title, points, visual, minutes] = args;
        out.slides.push({
          id: id ?? "",
          title: title ?? "",
          points: (points ?? "")
            .split(/[；;]/)
            .map((p) => p.trim())
            .filter(Boolean),
          visual: visual ?? "",
          minutes: toNumber(minutes ?? ""),
          refs: refsOf(line),
        });
        break;
      }
      case "script": {
        const [id, body] = args;
        if (id) out.scripts.set(id ?? "", { body: body ?? "", refs: refsOf(line) });
        break;
      }
      case "qa": {
        const [id, question, response] = args;
        out.qas.push({
          id: id ?? "",
          question: question ?? "",
          response: response ?? "",
          refs: refsOf(line),
        });
        break;
      }
      case "timecheck":
        out.timecheck = args.map((a) => toNumber(a));
        break;
      case "rehearsal": {
        const [id, item] = args;
        out.rehearsal.push({ id: id ?? "", item: item ?? "" });
        break;
      }
      default:
        out.unknown.push(`未识别命令 \\${cmd}`);
    }
  }
  return out;
}

// ---------- 编号连续性 ----------

function continuousIds(ids, prefix) {
  const nums = ids.map((id) => {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    return m ? Number(m[1]) : NaN;
  });
  if (nums.some(Number.isNaN)) return { ok: false, reason: "编号格式非法" };
  for (let i = 0; i < nums.length; i += 1) {
    if (nums[i] !== i + 1) return { ok: false, reason: `${prefix} 编号未从 1 连续排列` };
  }
  return { ok: true };
}

// ---------- 字数与时长估算 ----------

const PUNCT_RE =
  /[，。、；：？！“”‘’（）《》〈〉【】〔〕—…·,.;:!?()[\]{}"'`~@#$%^&*\-_+=|\\/<>]/g;

export function countChars(text) {
  const stripped = (text ?? "").replace(/\[S\d+@[^\]]*\]/g, "").replace(/\s/g, "");
  return stripped.replace(PUNCT_RE, "").length;
}

export function estimateSpeechMinutes(count) {
  return {
    low: count / RATE_FAST,
    mid: count / RATE_MID,
    high: count / RATE_SLOW,
  };
}

// ---------- 校验 ----------

export function validate(parsed, ledger) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;

  if (parsed.unknown.length) errors.push(...parsed.unknown);

  if (!parsed.title) errors.push("缺少 \\title{} 标题");
  if (!SCENES.has(parsed.scene)) {
    errors.push(`\\scene{} 必须为 课堂展示 / 开题答辩 / 模拟法庭陈词 / 律所分享，当前为：${parsed.scene || "（空）"}`);
  }
  if (parsed.minutes === null || parsed.minutes <= 0) {
    errors.push("\\minutes{} 必须为大于 0 的目标时长分钟数");
  }
  if (!parsed.audience) errors.push("缺少 \\audience{} 听众");
  if (!parsed.core) errors.push("缺少 \\core{} 一句话核心信息");

  // 幻灯片
  if (parsed.slides.length === 0) errors.push("\\outline{} 下至少需要一条 \\slide{}");
  const slideCheck = continuousIds(parsed.slides.map((s) => s.id), "S");
  if (!slideCheck.ok) errors.push(`幻灯片编号：${slideCheck.reason}`);
  const slideIds = new Set();
  for (const slide of parsed.slides) {
    slideIds.add(slide.id);
    if (!slide.title) errors.push(`${slide.id || "（空）"} 幻灯片标题为空`);
    if (slide.points.length === 0) errors.push(`${slide.id} 幻灯片要点为空（至少一条，分号分隔）`);
    if (!slide.visual) errors.push(`${slide.id} 幻灯片视觉建议为空`);
    if (slide.minutes === null || slide.minutes <= 0) errors.push(`${slide.id} 幻灯片时长必须为大于 0 的分钟数`);
  }

  // 讲稿与幻灯片一一对应
  for (const [id, script] of parsed.scripts) {
    if (!slideIds.has(id)) {
      errors.push(`\\script 引用的幻灯片 ${id} 不存在`);
    } else if (!script.body) {
      errors.push(`${id} 讲稿正文为空`);
    }
  }
  for (const slide of parsed.slides) {
    if (!parsed.scripts.has(slide.id)) {
      errors.push(`幻灯片 ${slide.id} 缺少对应的 \\script 讲稿`);
    }
  }

  // 幻灯片时长合计
  const slideSum = parsed.slides.reduce((acc, s) => acc + (s.minutes ?? 0), 0);
  if (parsed.minutes !== null && parsed.minutes > 0) {
    const lower = parsed.minutes * (1 - SLIDE_TOLERANCE);
    const upper = parsed.minutes * (1 + SLIDE_TOLERANCE);
    if (slideSum < lower - 1e-9 || slideSum > upper + 1e-9) {
      errors.push(
        `幻灯片分钟之和 ${slideSum} 不在目标时长 ${parsed.minutes} 的 ±10% 内（${lower}–${upper}）`
      );
    }
  }

  // 时间分配
  if (parsed.timecheck.length !== 4 || parsed.timecheck.some((v) => v === null || v < 0)) {
    errors.push("\\timecheck{开场}{主体}{收尾}{问答} 四项均不能为空且为非负数");
  } else if (parsed.minutes !== null) {
    const checkSum = parsed.timecheck.reduce((a, b) => a + b, 0);
    if (Math.abs(checkSum - parsed.minutes) > 1e-9) {
      errors.push(`\\timecheck 合计 ${checkSum} 不等于目标时长 ${parsed.minutes}`);
    }
  }

  // 问答
  if (parsed.qas.length < QA_MIN) {
    errors.push(`\\qa{} 至少 ${QA_MIN} 条，当前 ${parsed.qas.length} 条`);
  }
  const qaCheck = continuousIds(parsed.qas.map((q) => q.id), "Q");
  if (!qaCheck.ok) errors.push(`问答编号：${qaCheck.reason}`);
  for (const qa of parsed.qas) {
    if (!qa.question) errors.push(`${qa.id || "（空）"} 预判提问为空`);
    if (!qa.response) errors.push(`${qa.id} 回应要点为空`);
    if (qa.response && qa.refs.length === 0 && !qa.response.includes("待核验")) {
      errors.push(`${qa.id} 回应要点缺少依据标记 [S#@] 或「待核验」标注`);
    }
  }

  // 彩排清单
  if (parsed.rehearsal.length < REHEARSAL_MIN) {
    errors.push(`\\rehearsal{} 至少 ${REHEARSAL_MIN} 条，当前 ${parsed.rehearsal.length} 条`);
  }
  const reCheck = continuousIds(parsed.rehearsal.map((r) => r.id), "R");
  if (!reCheck.ok) errors.push(`彩排编号：${reCheck.reason}`);
  for (const item of parsed.rehearsal) {
    if (!item.item) errors.push(`${item.id || "（空）"} 彩排检查项为空`);
  }

  // 口播字数匹配
  const totalChars = [...parsed.scripts.values()].reduce((acc, s) => acc + countChars(s.body), 0);
  const speech = estimateSpeechMinutes(totalChars);
  if (parsed.slides.length > 0 && parsed.slides.every((s) => s.minutes !== null) && slideSum > 0) {
    const deviation = Math.abs(speech.mid - slideSum) / slideSum;
    if (deviation > SPEECH_TOLERANCE + 1e-9) {
      errors.push(
        `讲稿口播估算中速 ${speech.mid.toFixed(2)} 分钟，与幻灯片分钟之和 ${slideSum} 偏差超过 ${SPEECH_TOLERANCE * 100}%；` +
          `当前计字 ${totalChars}，估算区间 ${speech.low.toFixed(2)}–${speech.high.toFixed(2)} 分钟，建议按目标时长删改讲稿`
      );
    }
  }

  // 来源引用校验
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  for (const slide of parsed.slides) {
    collectRefs(slide.title);
    collectRefs(slide.points.join("；"));
    for (const ref of slide.refs) referenced.add(ref.id);
  }
  for (const script of parsed.scripts.values()) {
    collectRefs(script.body);
    for (const ref of script.refs) referenced.add(ref.id);
  }
  for (const qa of parsed.qas) {
    collectRefs(qa.response);
    for (const ref of qa.refs) referenced.add(ref.id);
  }

  for (const id of referenced) {
    const source = sources.get(id);
    if (!source) {
      errors.push(`正文引用的来源 ${id} 不在 sources.md 台账中`);
    } else if (source.status === "not_found") {
      errors.push(`来源 ${id} 状态为 not_found，不得在正文中作为依据使用`);
    } else if (source.status === "unverified") {
      warnings.push(`来源 ${id}（${source.title}）尚未核验，引用内容待查原文`);
    }
  }

  return { errors, warnings, slideSum, totalChars, speech };
}

// ---------- 时间标记 ----------

export function formatClock(seconds) {
  const sec = Math.max(0, Math.round(seconds));
  if (sec < 3600) {
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }
  const hh = String(Math.floor(sec / 3600)).padStart(2, "0");
  const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
  const ss = String(sec % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function slideMarkers(parsed) {
  const markers = [];
  let acc = 0;
  for (const slide of parsed.slides) {
    const startSec = acc * 60;
    const endSec = (acc + (slide.minutes ?? 0)) * 60;
    markers.push({ id: slide.id, start: formatClock(startSec), end: formatClock(endSec) });
    acc += slide.minutes ?? 0;
  }
  return markers;
}

// ---------- 交付物渲染 ----------

const TIMECHECK_LABELS = ["开场", "主体", "收尾", "问答"];
const TIMECHECK_DEFS = [
  "问候、背景引入与核心观点亮出",
  "问题界定、论证、案例与法律依据展开",
  "结论回扣、意义与展望",
  "现场预留的问答 / 回应时段",
];

function sourceLine(source) {
  const loc = source.locator ? `｜定位：${source.locator}` : "";
  return `- ${source.id}｜${source.kind}｜${source.title}${loc}｜核验状态：${source.status}`;
}

export function render(parsed, ledger, audit) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");
  const markers = slideMarkers(parsed);
  const markerById = new Map(markers.map((m) => [m.id, m]));

  // 大纲
  const md = [];
  md.push(`# ${parsed.title}`);
  md.push("");
  md.push(`> 场景：${parsed.scene}｜目标时长：${parsed.minutes} 分钟｜听众：${parsed.audience}`);
  md.push("");
  md.push("## 一、汇报概览");
  md.push("");
  md.push(`**核心信息**：${parsed.core}`);
  md.push("");
  md.push(`- 幻灯片 ${parsed.slides.length} 页｜讲稿约 ${audit.totalChars} 字｜中速估算 ${audit.speech.mid.toFixed(2)} 分钟（区间 ${audit.speech.low.toFixed(2)}–${audit.speech.high.toFixed(2)} 分钟）`);
  md.push("");

  md.push("## 二、逐页幻灯片大纲");
  md.push("");
  md.push("| 页码 | 标题 | 要点 | 视觉建议 | 时长（分钟） |");
  md.push("|---|---|---|---|---|");
  for (const slide of parsed.slides) {
    const points = slide.points.join("；");
    md.push(`| ${slide.id} | ${slide.title} | ${points} | ${slide.visual} | ${slide.minutes} |`);
  }
  md.push("");

  md.push("## 三、时间分配");
  md.push("");
  md.push("| 阶段 | 分钟 | 定义 |");
  md.push("|---|---|---|");
  parsed.timecheck.forEach((value, i) => {
    md.push(`| ${TIMECHECK_LABELS[i]} | ${value} | ${TIMECHECK_DEFS[i]} |`);
  });
  md.push(`| 合计 | ${parsed.timecheck.reduce((a, b) => a + b, 0)} | 等于目标时长 |`);
  md.push("");

  md.push("## 四、预判问答");
  md.push("");
  for (const qa of parsed.qas) {
    const basis = qa.refs.length ? qa.refs.map((r) => `[${r.id}@${r.locator || "定位"}]`).join(" ") : "待核验";
    md.push(`### ${qa.id}｜${qa.question}`);
    md.push("");
    md.push(`- 回应要点：${qa.response}`);
    md.push(`- 依据：${basis}`);
    md.push("");
  }

  md.push("## 五、彩排清单");
  md.push("");
  for (const item of parsed.rehearsal) {
    md.push(`- ${item.id}：${item.item}`);
  }
  md.push("");

  md.push("## 来源与核验状态");
  md.push("");
  for (const source of sourceList) md.push(sourceLine(source));
  if (unverified.length) {
    md.push("");
    md.push(`未核验来源 ${unverified.length} 条：${unverified.map((s) => s.id).join("、")}；引用内容须回到官方原文复核后再使用。`);
  }
  if (notFound.length) {
    md.push("");
    md.push(`未找到原文的来源 ${notFound.length} 条：${notFound.map((s) => s.id).join("、")}；未作为依据引用。`);
  }
  md.push("");

  // 讲稿
  const scriptMd = [];
  scriptMd.push(`# ${parsed.title}｜讲稿`);
  scriptMd.push("");
  scriptMd.push(`> 场景：${parsed.scene}｜目标时长：${parsed.minutes} 分钟｜听众：${parsed.audience}`);
  scriptMd.push("");
  scriptMd.push(`**核心信息**：${parsed.core}`);
  scriptMd.push("");
  for (const slide of parsed.slides) {
    const marker = markerById.get(slide.id);
    scriptMd.push(`### [${marker.id} ${marker.start}–${marker.end}] ${slide.title}`);
    scriptMd.push("");
    scriptMd.push(parsed.scripts.get(slide.id)?.body ?? "");
    scriptMd.push("");
  }
  scriptMd.push("## 预判问答要点");
  scriptMd.push("");
  for (const qa of parsed.qas) {
    scriptMd.push(`- ${qa.id}｜${qa.question}：${qa.response}`);
  }
  scriptMd.push("");

  const json = {
    title: parsed.title,
    scene: parsed.scene,
    minutes: parsed.minutes,
    audience: parsed.audience,
    core: parsed.core,
    slides: parsed.slides,
    scripts: [...parsed.scripts.entries()].map(([id, s]) => ({ id, body: s.body, refs: s.refs })),
    qas: parsed.qas,
    timecheck: parsed.timecheck,
    rehearsal: parsed.rehearsal,
    markers,
    wordCount: audit.totalChars,
    speech: audit.speech,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), scriptMd: scriptMd.join("\n"), json };
}
