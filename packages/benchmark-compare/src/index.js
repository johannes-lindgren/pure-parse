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
  return Object.fromEntries(
    [...samples].map(([label, xs]) => [label, median(xs)]),
  )
}

const formatOps = (ops) => {
  if (ops === undefined) return 'n/a'
  if (ops >= 1e6) return `${(ops / 1e6).toFixed(2)}M`
  if (ops >= 1e3) return `${(ops / 1e3).toFixed(1)}k`
  return ops.toFixed(0)
}

const formatChange = (base, head) => {
  if (base === undefined || head === undefined) return 'n/a'
  const change = head / base - 1
  const percent = `${change > 0 ? '+' : ''}${(change * 100).toFixed(0)}%`
  if (change > threshold) return `🟢 ${percent}`
  if (change < -threshold) return `🔴 ${percent}`
  return `${percent}`
}

const rows = []
for (const testCase of cases) {
  const ops = measure(testCase)
  rows.push({ name: testCase.name, ...ops })
  console.error(
    `${testCase.name}: ${builds.map(({ label }) => `${label} ${formatOps(ops[label])}`).join(', ')}`,
  )
}

const comparing = builds.length === 2
const faster = rows.filter((r) => r.head / r.base - 1 > threshold).length
const slower = rows.filter((r) => r.head / r.base - 1 < -threshold).length

const cpu = os.cpus()[0]?.model.trim() ?? 'unknown CPU'
const lines = [
  '<!-- benchmark-compare -->',
  '### Benchmark',
  '',
  comparing
    ? `${slower ? `🔴 ${slower} slower` : 'Nothing slower'}, ${faster ? `🟢 ${faster} faster` : 'nothing faster'} than ${args['base-label']}. Changes within ±${threshold * 100}% are likely noise.`
    : `Operations per second for ${args['head-label']}.`,
  '',
  comparing
    ? `| Case | ${args['base-label']} | ${args['head-label']} | Change |`
    : `| Case | ${args['head-label']} |`,
  comparing ? '|---|--:|--:|--:|' : '|---|--:|',
  ...rows.map((r) =>
    comparing
      ? `| ${r.name} | ${formatOps(r.base)} | ${formatOps(r.head)} | ${formatChange(r.base, r.head)} |`
      : `| ${r.name} | ${formatOps(r.head)} |`,
  ),
  '',
  `<sub>Operations per second, median of ${rounds} rounds. Node ${process.versions.node}, ${cpu}.</sub>`,
  '',
]
const markdown = lines.join('\n')

console.log(markdown)
if (args.markdown) writeFileSync(args.markdown, markdown)
