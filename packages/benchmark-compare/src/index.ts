// Compares the speed of two builds of pure-parse, loaded side by side in the
// same process, and prints the result as a Markdown comment.
//
//   node src/index.ts --base <dist/index.js> [--head <dist/index.js>] [--markdown <file>]
//
// Without --base, it only measures the head build.
import { writeFileSync } from 'node:fs'
import os from 'node:os'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'
import { cases, type Case } from './cases.ts'
import type { Request, Response } from './worker.ts'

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
    // Only cases whose function name includes this
    filter: { type: 'string' },
    rounds: { type: 'string', default: '200' },
    time: { type: 'string', default: '10' },
  },
})

// Changes smaller than this are within the noise of a shared CI runner
const threshold = 0.1
const rounds = Number(args.rounds)
const roundTime = Number(args.time)
const warmupTime = 200

type Label = 'base' | 'head'

/** A build of pure-parse, running in its own worker thread */
const startWorker = (path: string) => {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), {
    workerData: { path: resolve(path), warmupTime },
  })
  worker.unref()
  return (request: Request) =>
    new Promise<Response>((resolve, reject) => {
      worker.once('message', resolve)
      worker.once('error', reject)
      worker.postMessage(request)
    })
}

const builds: { label: Label; run: ReturnType<typeof startWorker> }[] = [
  ...(args.base
    ? [{ label: 'base' as const, run: startWorker(args.base) }]
    : []),
  { label: 'head' as const, run: startWorker(args.head) },
]

const median = (xs: number[]) => {
  const sorted = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2
}

type Change = { value: number; low: number; high: number }

/**
 * The two-sided 95% quantile of Student's t distribution (Cornish-Fisher
 * expansion; accurate to 0.01 from 10 degrees of freedom)
 */
const t95 = (df: number) => {
  const z = 1.959964
  return (
    z +
    (z ** 3 + z) / (4 * df) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2)
  )
}

/**
 * The geometric mean of the per-round ratios (head / base), with its 95%
 * confidence interval, as relative changes
 */
const changeInterval = (ratios: number[]): Change => {
  const logs = ratios.map(Math.log)
  const n = logs.length
  const mean = logs.reduce((a, b) => a + b, 0) / n
  const sd = Math.sqrt(logs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1))
  const moe = t95(n - 1) * (sd / Math.sqrt(n))
  return {
    value: Math.exp(mean) - 1,
    low: Math.exp(mean - moe) - 1,
    high: Math.exp(mean + moe) - 1,
  }
}

const measure = async (caseIndex: number) => {
  const ops = new Map<Label, number[]>(builds.map(({ label }) => [label, []]))
  let calls = 0
  for (let round = 0; round < rounds; round++) {
    // Alternate the order, so neither build always runs on a warmer CPU
    const order = round % 2 ? [...builds].reverse() : builds
    for (const { label, run } of order) {
      const result = await run({ caseIndex, ms: roundTime })
      if (!result.ok) {
        // The build lacks something this case uses
        ops.delete(label)
        continue
      }
      ops.get(label)?.push(result.calls / (result.elapsed / 1000))
      calls += result.calls
    }
  }
  const base = ops.get('base')
  const head = ops.get('head')
  return {
    // Per build
    calls: calls / Math.max(ops.size, 1),
    base: base && median(base),
    head: head && median(head),
    change:
      base && head
        ? changeInterval(head.map((h, i) => h / base[i]!))
        : undefined,
  }
}

const status = (change: Change | undefined) => {
  if (!change) return ''
  const large = Math.abs(change.value) > threshold
  const certain = change.low > 0 || change.high < 0
  if (large && certain) return change.value > 0 ? '🟢' : '🔴'
  if (large) return '🟡'
  return '⚪'
}

const formatOps = (ops: number | undefined) => {
  if (ops === undefined) return 'n/a'
  if (ops >= 1e6) return `${(ops / 1e6).toFixed(2)}M`
  if (ops >= 1e3) return `${(ops / 1e3).toFixed(1)}k`
  return ops.toFixed(0)
}

const formatPercent = (x: number) =>
  `${x > 0 ? '+' : ''}${(x * 100).toFixed(0)}%`

const formatChange = (change: Change | undefined) => {
  if (!change) return 'n/a'
  const margin = ((change.high - change.low) / 2) * 100
  return `${formatPercent(change.value)} ± ${margin.toFixed(0)}%`
}

const formatCount = (n: number) =>
  n >= 1e6
    ? `${(n / 1e6).toFixed(1)} million`
    : `${Math.round(n / 1e3).toLocaleString('en-US')},000`

type Row = Case & Awaited<ReturnType<typeof measure>>

const rows: Row[] = []
const selected = [...cases.entries()].filter(
  ([, c]) => !args.filter || c.fn.includes(args.filter),
)

// Warm up both workers on every case before measuring anything, so the first
// cases don't run while the JIT and the OS scheduler are still settling
for (const [caseIndex] of selected) {
  for (const { run } of builds) await run({ caseIndex, ms: 0 })
}

for (const [caseIndex, testCase] of selected) {
  const result = await measure(caseIndex)
  rows.push({ ...testCase, ...result })
  console.error(
    `${testCase.fn} (${testCase.input}): ${builds.map(({ label }) => `${label} ${formatOps(result[label])}`).join(', ')}`,
  )
}

const comparing = builds.length === 2
const base = args['base-label']
const head = args['head-label']
const count = (icon: string) =>
  rows.filter((r) => status(r.change) === icon).length
const summary = [
  ['🔴', 'slower'],
  ['🟢', 'faster'],
  ['🟡', 'unclear'],
]
  .filter(([icon]) => count(icon!) > 0)
  .map(([icon, word]) => `${icon} ${count(icon!)} ${word}`)

const groups = [...new Set(rows.map((r) => r.group))]
const table = (group: string) => [
  `**${group}**`,
  '',
  comparing
    ? `| | Function | Input | ${base} | ${head} | Change |`
    : `| Function | Input | ${head} |`,
  comparing ? '|---|---|---|--:|--:|--:|' : '|---|---|--:|',
  ...rows
    .filter((r) => r.group === group)
    .map((r) =>
      comparing
        ? `| ${status(r.change)} | \`${r.fn}\` | ${r.input} | ${formatOps(r.base)} | ${formatOps(r.head)} | ${formatChange(r.change)} |`
        : `| \`${r.fn}\` | ${r.input} | ${formatOps(r.head)} |`,
    ),
  '',
]

const fewestCalls = Math.min(...rows.map((r) => r.calls))
const mostCalls = Math.max(...rows.map((r) => r.calls))
const cpu = os.cpus()[0]?.model.trim() ?? 'unknown CPU'

const lines = [
  '<!-- benchmark-compare -->',
  '### Benchmark',
  '',
  comparing
    ? summary.length
      ? `${summary.join(', ')} out of ${rows.length} cases, compared with ${base}.`
      : `⚪ No change in ${rows.length} cases, compared with ${base}.`
    : `Operations per second for ${head}.`,
  '',
  ...groups.flatMap(table),
  '<details>',
  '<summary>How to read this</summary>',
  '',
  `**Sample size.** Each case runs ${rounds} rounds, so there are n = ${rounds} measurements per build and case. In each round, ${comparing ? 'both builds run back to back, in alternating order, and each' : 'the build'} is called repeatedly for ${roundTime} ms, after a ${warmupTime} ms warm-up of every case before the first measurement. Each build runs in its own worker thread, so the builds can't affect each other's JIT optimizations. Over all rounds, each build was called ${formatCount(fewestCalls)} to ${formatCount(mostCalls)} times per case, depending on how fast the case is.`,
  '',
  `The operations per second are the median over the ${rounds} rounds.`,
  ...(comparing
    ? [
        '',
        `**Change** is the geometric mean of the per-round ratios (${head} / ${base}). **±** is its 95% confidence interval: the true change on this machine most likely lies within this margin.`,
        '',
        `- 🟢 / 🔴 **faster / slower**: changed by more than ${threshold * 100}%, and the interval doesn't include 0%.`,
        `- 🟡 **unclear**: changed by more than ${threshold * 100}%, but the interval includes 0%. The measurement was too noisy; rerun the job.`,
        `- ⚪ **no change**: within ±${threshold * 100}%, even if the interval doesn't include 0%. Smaller changes are within the usual noise of shared CI runners.`,
        '',
        'Only the change is comparable between runs: each run can use a different machine.',
      ]
    : []),
  '',
  '</details>',
  '',
  `<sub>n = ${rounds} rounds of ${roundTime} ms per build and case. Node ${process.versions.node}, ${cpu}.</sub>`,
  '',
]
const markdown = lines.join('\n')

console.log(markdown)
if (args.markdown) writeFileSync(args.markdown, markdown)
