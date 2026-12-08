import { readFileSync, writeFileSync } from 'node:fs';

const baselineName = 'GPT-6 Astra';
const mainlandMultiplier = 0.75;
const snapshotDate = '2026-12-03';

const configurationLabels = {
  high: '高',
  max: '最大',
  ultra: 'ウルトラ',
  'max effort': '最大',
  'high thinking': '推論量：高',
  'thinking on': '推論モード：オン',
};

// Use the highest reasoning setting with a published ToneBench score for each model.
// Each row lists model, tested setting, score, and whether the mainland multiplier applies.
const models = [
  ['GPT-6 Astra', 'max', 80.85, false],
  ['GPT-6.2 Astra', 'max', 83.32, false],
  ['GPT-6.2 Sol', 'max', 82.98, false],
  ['GPT-6.1 Sol', 'max', 81.29, false],
  ['GPT-6 Sol', 'max', 82.63, false],
  ['GPT-6 Luna', 'max', 80.01, false],
  ['GPT-6.1 Terra', 'max', 81.99, false],
  ['GPT-5.6 Sol', 'ultra', 81.53, false],
  ['Claude Fable 5.2', 'max effort', 84.78, false],
  ['Claude Opus 5.5', 'max effort', 84.34, false],
  ['Claude Sonnet 5.5', 'max effort', 83.82, false],
  ['Claude Haiku 5.5', 'max effort', 81.71, false],
  ['Gemini 4 Carbon', 'high thinking', 79.91, false],
  ['Gemini 4 Neon', 'high thinking', 78.45, false],
  ['Gemini 4 Hydrogen', 'high thinking', 80.71, false],
  ['Gemini 4 Argon', 'high thinking', 77.05, false],
  ['Grok 4.7', 'high', 76.49, false],
  ['Muse Wonder', 'max', 78.39, false],
  ['Mistral Large 4', 'high', 79.68, false],
  ['Kimi K3.1 Pro', 'max', 82.74, true],
  ['Qwen4 Max', 'thinking on', 82.60, true],
  ['GLM-5.3', 'max', 80.36, true],
  ['DeepSeek V4 Pro 0813', 'max', 79.65, true],
  ['DeepSeek V4.1 Flash', 'max', 80.77, true],
];

const baseline = models.find(([name]) => name === baselineName);
if (!baseline || baseline[2] <= 0 || baseline[3]) {
  throw new Error('The baseline must have a positive score and no adjustment.');
}

const rows = models.map(([name, configuration, rawScore, applyMultiplier]) => {
  const multiplier = applyMultiplier ? mainlandMultiplier : 1;
  const normalized = rawScore / baseline[2] * 100;
  return { name, configuration, rawScore, normalized, index: normalized * multiplier };
});
rows.sort((left, right) => right.index - left.index || left.name.localeCompare(right.name));

const labels = rows.map(({ name, index }) => JSON.stringify(`${name} · ${index.toFixed(1)}`));
const barValues = rows.map(({ index }) => index.toFixed(1));
const axisMaximum = Math.ceil(rows[0].index / 10) * 10;

const chart = [
  '```mermaid',
  '---',
  'config:',
  '  theme: base',
  '  fontFamily: "system-ui, sans-serif"',
  '  xyChart:',
  '    width: 880',
  `    height: ${110 + 31 * rows.length}`,
  '    titlePadding: 15',
  '    xAxis:',
  '      labelPadding: 11',
  '      showTick: false',
  '      showAxisLine: false',
  '    yAxis:',
  '      labelPadding: 9',
  '      showAxisLine: false',
  '  themeCSS: |',
  '    .chart-title, .plot, .left-axis, .top-axis { transform-box: view-box; transform-origin: center; transform: scale(0.93); }',
  '    .background { rx: 16px; }',
  '    .plot rect { rx: 5px; }',
  '  themeVariables:',
  '    xyChart:',
  '      backgroundColor: "#101511"',
  '      titleColor: "#f0f6f1"',
  '      xAxisLabelColor: "#dce7df"',
  '      xAxisLineColor: "#87968c"',
  '      xAxisTickColor: "#87968c"',
  '      yAxisLabelColor: "#dce7df"',
  '      yAxisTitleColor: "#dce7df"',
  '      yAxisLineColor: "#87968c"',
  '      yAxisTickColor: "#87968c"',
  '      plotColorPalette: "#39d678"',
  '---',
  'xychart-beta horizontal',
  `  title ${JSON.stringify(`調整後指数（${baselineName} = 100）`)}`,
  `  x-axis [${labels.join(', ')}]`,
  `  y-axis 0 --> ${axisMaximum}`,
  `  bar [${barValues.join(', ')}]`,
  '```',
];

const table = [
  '| モデル | 測定時の設定 | 原スコア | 換算指数 | 調整後指数 |',
  '| --- | --- | ---: | ---: | ---: |',
  ...rows.map(({ name, configuration, rawScore, normalized, index }) =>
    `| ${name} | ${configurationLabels[configuration] ?? configuration} | ${rawScore.toFixed(2)} | ${normalized.toFixed(1)} | **${index.toFixed(1)}** |`),
];

const readmePath = new URL('../skills/eaue-lite/README.md', import.meta.url);
const readme = readFileSync(readmePath, 'utf8');
const start = '<!-- writing-comparison:start -->';
const end = '<!-- writing-comparison:end -->';
const startIndex = readme.indexOf(start);
const endIndex = readme.indexOf(end);
if (startIndex === -1 || endIndex <= startIndex) {
  throw new Error('Could not find the writing comparison section in README.md.');
}

const reference = `${snapshotDate} 時点のデータを使用しています。原スコアを基準値の ${baseline[2].toFixed(2)} で割り、100 を掛けて換算指数を求めます。この換算指数に、メンテナー自身の使用感に基づく倍率を掛けた値が調整後指数です。`;
const comparison = [...chart, '', '<br>', '', '### スコア明細', '', reference, '', ...table].join('\n');
const updatedReadme = `${readme.slice(0, startIndex + start.length)}\n\n${comparison}\n\n${readme.slice(endIndex)}`;
if (updatedReadme !== readme) {
  writeFileSync(readmePath, updatedReadme);
}
