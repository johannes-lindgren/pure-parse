// Compares the speed of two builds of pure-parse on this machine.
//
//   node src/index.ts --base <dist/index.js> [--head <dist/index.js>]
//     [--json <file>] [--markdown <file>]
//
// Without --base, it only measures the head build. --json writes the raw
// result, which aggregate.ts can combine with the results of other machines.
import { writeFileSync } from 'node:fs'
import os from 'node:os'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'
import { cases } from './cases.ts'
import { report, type CaseResult, type RunResult } from './report.ts'
import { median } from './stats.ts'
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
    json: { type: 'string' },
    markdown: { type: 'string' },
    // Only cases whose function name includes this
    filter: { type: 'string' },
    rounds: { type: 'string', default: '200' },
    time: { type: 'string', default: '10' },
  },
})

const rounds = Number(args.rounds)
const roundTime = Number(args.time)
const warmupTime = 200

type Label = 'base' | 'head'

/** A build of pure-parse, running in its own worker thread */
const startWorker = (path: string) => {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), {
    workerData: { path: resolve(path), warmupTime },
  })
  // Requests are sent one at a time, so there is at most one pending
  let pending:
    { resolve: (r: Response) => void; reject: (e: unknown) => void } | undefined
  worker.on('message', (response: Response) => pending?.resolve(response))
  worker.on('error', (error) => pending?.reject(error))
  const run = (request: Request) =>
    new Promise<Response>((resolve, reject) => {
      pending = { resolve, reject }
      worker.postMessage(request)
    })
  return { run, stop: () => worker.terminate() }
}

const builds: ({ label: Label } & ReturnType<typeof startWorker>)[] = [
  ...(args.base ? [{ label: 'base' as const, ...startWorker(args.base) }] : []),
  { label: 'head' as const, ...startWorker(args.head) },
]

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
    calls: calls / Math.max(ops.size, 1),
    base: base && median(base),
    head: head && median(head),
    logRatios: base && head && head.map((h, i) => Math.log(h / base[i]!)),
  }
}

const selected = [...cases.entries()].filter(
  ([, c]) => !args.filter || c.fn.includes(args.filter),
)

// Warm up both workers on every case before measuring anything, so the first
// cases don't run while the JIT and the OS scheduler are still settling
for (const [caseIndex] of selected) {
  for (const { run } of builds) await run({ caseIndex, ms: 0 })
}

const results: CaseResult[] = []
for (const [caseIndex, { group, fn, input }] of selected) {
  const result = await measure(caseIndex)
  results.push({ group, fn, input, ...result })
  console.error(`${fn} (${input}): base ${result.base}, head ${result.head}`)
}
// The workers keep the process alive until they're stopped
await Promise.all(builds.map(({ stop }) => stop()))

const run: RunResult = {
  node: process.versions.node,
  cpu: os.cpus()[0]?.model.trim() ?? 'unknown CPU',
  rounds,
  roundTime,
  warmupTime,
  cases: results,
}

if (args.json) writeFileSync(args.json, JSON.stringify(run))
const markdown = report([run], {
  base: args['base-label'],
  head: args['head-label'],
})
if (args.markdown) writeFileSync(args.markdown, markdown)
if (!args.json) console.log(markdown)
