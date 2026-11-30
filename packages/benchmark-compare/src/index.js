// Compares the speed of two builds of pure-parse, loaded side by side in the
// same process, and prints the result as a Markdown table.
//
//   node src/index.js --base <dist/index.js> [--head <dist/index.js>] [--markdown <file>]
//
// Without --base, it only measures the head build.
import { writeFileSync } from 'node:fs'
import os from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { Bench } from 'tinybench'
import { cases } from './cases.js'

const { values: args } = parseArgs({
  options: {
    base: { type: 'string' },
    head: {
      type: 'string',
      default: new URL('../../pure-parse/dist/index.js', import.meta.url)
        .pathname,
    },
    'base-label': { type: 'string', default: 'base' },
    'head-label': { type: 'string', default: 'head' },
    markdown: { type: 'string' },
    rounds: { type: 'string', default: '5' },
    time: { type: 'string', default: '200' },
  },
})

// Changes smaller than this are within the noise of a shared CI runner
const threshold = 0.1
const rounds = Number(args.rounds)

const load = (path) => import(pathToFileURL(resolve(path)).href)

const builds = [
  ...(args.base ? [{ label: 'base', lib: await load(args.base) }] : []),
  { label: 'head', lib: await load(args.head) },
]

const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const measure = (testCase) => {
  const fns = new Map()
  for (const { label, lib } of builds) {
    try {
      fns.set(label, testCase.setup(lib))
    } catch {
      // The build lacks something this case uses
    }
  }
  const samples = new Map([...fns.keys()].map((label) => [label, []]))
  for (let round = 0; round < rounds; round++) {
    const bench = new Bench({ time: Number(args.time), warmupTime: 50 })
    // Alternate the order, so neither build always runs on a warmer CPU
    const labels = [...fns.keys()]
    if (round % 2) labels.reverse()
    for (const label of labels) bench.add(label, fns.get(label))
    bench.runSync()
    for (const task of bench.tasks) {
      if (task.result.state !== 'completed') {
        throw new Error(`${testCase.name} (${task.name}) failed`)
      }
      samples.get(task.name).push(task.result.throughput.mean)
    }
  }
  const base = samples.get('base')
  const head = samples.get('head')
  return {
    base: base && median(base),
    head: head && median(head),
    change:
      base && head
        ? changeInterval(head.map((h, i) => h / base[i]))
        : undefined,
  }
}

// Two-sided 95% Student's t quantiles, by degrees of freedom
const t95 = [
  NaN,
  12.706,
  4.303,
  3.182,
  2.776,
  2.571,
  2.447,
  2.365,
  2.306,
  2.262,
]

/**
 * The geometric mean of the per-round ratios (head / base), with its 95%
 * confidence interval, as relative changes
 */
const changeInterval = (ratios) => {
  const logs = ratios.map(Math.log)
  const n = logs.length
  const mean = logs.reduce((a, b) => a + b, 0) / n
  const sd = Math.sqrt(logs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1))
  const moe = (t95[n - 1] ?? 1.96) * (sd / Math.sqrt(n))
  return {
    value: Math.exp(mean) - 1,
    low: Math.exp(mean - moe) - 1,
    high: Math.exp(mean + moe) - 1,
  }
}

const status = (change) => {
  if (!change) return ''
  const large = Math.abs(change.value) > threshold
  const certain = change.low > 0 || change.high < 0
  if (large && certain) return change.value > 0 ? '🟢' : '🔴'
  if (large) return '🟡'
  return '⚪'
}

const formatOps = (ops) => {
  if (ops === undefined) return 'n/a'
  if (ops >= 1e6) return `${(ops / 1e6).toFixed(2)}M`
  if (ops >= 1e3) return `${(ops / 1e3).toFixed(1)}k`
  return ops.toFixed(0)
}

const formatPercent = (x) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(0)}%`

const formatChange = (change) => {
  if (!change) return 'n/a'
  const margin = ((change.high - change.low) / 2) * 100
  return `${formatPercent(change.value)} ± ${margin.toFixed(0)}%`
}

const rows = []
for (const testCase of cases) {
  const result = measure(testCase)
  rows.push({ name: testCase.name, ...result })
  console.error(
    `${testCase.name}: ${builds.map(({ label }) => `${label} ${formatOps(result[label])}`).join(', ')}`,
  )
}

const comparing = builds.length === 2
const count = (icon) => rows.filter((r) => status(r.change) === icon).length
const summary = [
  ['🔴', 'slower'],
  ['🟢', 'faster'],
  ['🟡', 'unclear'],
]
  .filter(([icon]) => count(icon) > 0)
  .map(([icon, word]) => `${icon} ${count(icon)} ${word}`)

const cpu = os.cpus()[0]?.model.trim() ?? 'unknown CPU'
const base = args['base-label']
const head = args['head-label']
const lines = [
  '<!-- benchmark-compare -->',
  '### Benchmark',
  '',
  comparing
    ? summary.length
      ? `${summary.join(', ')} compared with ${base}.`
      : `⚪ No change compared with ${base}.`
    : `Operations per second for ${head}.`,
  '',
  comparing ? `| | Case | ${base} | ${head} | Change |` : `| Case | ${head} |`,
  comparing ? '|---|---|--:|--:|--:|' : '|---|--:|',
  ...rows.map((r) =>
    comparing
      ? `| ${status(r.change)} | ${r.name} | ${formatOps(r.base)} | ${formatOps(r.head)} | ${formatChange(r.change)} |`
      : `| ${r.name} | ${formatOps(r.head)} |`,
  ),
  '',
  ...(comparing
    ? [
        '<details>',
        '<summary>How to read this</summary>',
        '',
        `Each case runs ${rounds} rounds. In each round, both builds run back to back in the same process, in alternating order. The columns for ${base} and ${head} show the median operations per second.`,
        '',
        `**Change** is the geometric mean of the per-round ratios (${head} / ${base}). **±** is its 95% confidence interval: the true change on this machine most likely lies within this margin.`,
        '',
        `- 🟢 / 🔴 **faster / slower**: changed by more than ${threshold * 100}%, and the interval doesn't include 0%.`,
        `- 🟡 **unclear**: changed by more than ${threshold * 100}%, but the interval includes 0%. The measurement was too noisy; rerun the job.`,
        `- ⚪ **no change**: within ±${threshold * 100}%, even if the interval doesn't include 0%. Smaller changes are within the usual noise of shared CI runners.`,
        '',
        'Only the change is comparable between runs: each run can use a different machine.',
        '',
        '</details>',
        '',
      ]
    : []),
  `<sub>Node ${process.versions.node}, ${cpu}.</sub>`,
  '',
]
const markdown = lines.join('\n')

console.log(markdown)
if (args.markdown) writeFileSync(args.markdown, markdown)
