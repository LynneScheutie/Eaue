import { readFileSync, writeFileSync } from 'node:fs';

const baselineName = 'GPT-6 Astra';
const mainlandMultiplier = 0.75;
const snapshotDate = '2026-12-03';

// ToneBench rows list model, configuration, score, and whether the mainland multiplier applies.
const models = [
  ['GPT-6 Astra', 'max', 80.85, false],
  ['GPT-6.2 Astra', 'medium', 83.24, false],
  ['GPT-6.2 Sol', 'low', 83.51, false],
  ['GPT-6.1 Sol', 'low', 81.27, false],
  ['GPT-6 Sol', 'max', 82.63, false],
  ['GPT-6 Luna', 'high', 79.93, false],
  ['GPT-6.1 Terra', 'high', 81.92, false],
  ['GPT-5.6 Sol', 'low', 82.54, false],
  ['Claude Fable 5.2', 'max effort', 84.78, false],
  ['Claude Opus 5.5', 'max effort', 84.34, false],
  ['Claude Sonnet 5.5', 'max effort', 83.82, false],
  ['Claude Haiku 5.5', 'max effort', 81.71, false],
  ['Gemini 4 Carbon', 'high thinking', 79.91, false],
  ['Gemini 4 Neon', 'low thinking', 79.81, false],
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
  return { name, configuration, rawScore, multiplier, normalized, index: normalized * multiplier };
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
  '  xyChart:',
  '    width: 820',
  `    height: ${100 + 25 * rows.length}`,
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
  `  title ${JSON.stringify(`Writing index · ${baselineName} = 100`)}`,
  `  x-axis [${labels.join(', ')}]`,
  `  y-axis "Adjusted index" 0 --> ${axisMaximum}`,
  `  bar [${barValues.join(', ')}]`,
  '```',
];

const table = [
  '| Model | Tested configuration | Writing Score | Normalized | Multiplier | Adjusted index |',
  '| --- | --- | ---: | ---: | ---: | ---: |',
  ...rows.map(({ name, configuration, rawScore, normalized, multiplier, index }) =>
    `| ${name} | ${configuration} | ${rawScore.toFixed(2)} | ${normalized.toFixed(1)} | ${multiplier.toFixed(2)} | **${index.toFixed(1)}** |`),
];

const readmePath = new URL('../README.md', import.meta.url);
const readme = readFileSync(readmePath, 'utf8');
const start = '<!-- writing-comparison:start -->';
const end = '<!-- writing-comparison:end -->';
const startIndex = readme.indexOf(start);
const endIndex = readme.indexOf(end);
if (startIndex === -1 || endIndex <= startIndex) {
  throw new Error('Could not find the writing comparison section in README.md.');
}

const reference = `ToneBench snapshot ${snapshotDate}. The index is the Writing Score divided by ${baseline[2].toFixed(2)}, multiplied by 100 and then by the listed multiplier.`;
const comparison = [reference, '', ...chart, '', ...table].join('\n');
const updatedReadme = `${readme.slice(0, startIndex + start.length)}\n\n${comparison}\n\n${readme.slice(endIndex)}`;
if (updatedReadme !== readme) {
  writeFileSync(readmePath, updatedReadme);
}
