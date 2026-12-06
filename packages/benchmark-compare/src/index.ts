// Compares the speed of two builds of pure-parse on this machine.
//
//   node src/index.ts --base <dist/index.js> [--head <dist/index.js>]
//     [--pairs <n>] [--rounds <n>] [--json <file>] [--markdown <file>]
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
import { mean, median } from './stats.ts'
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
    // Fresh pairs of workers, one after the other
    pairs: { type: 'string', default: '20' },
    // Rounds per case and pair
    rounds: { type: 'string', default: '10' },
    time: { type: 'string', default: '10' },
  },
})

const pairs = Number(args.pairs)
const rounds = Number(args.rounds)
const roundTime = Number(args.time)
// Enough for V8 to optimize even the slowest case
const warmupTime = 50

type Label = 'base' | 'head'
type Build = { label: Label; path: string }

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

const builds: Build[] = [
  ...(args.base ? [{ label: 'base' as const, path: args.base }] : []),
  { label: 'head' as const, path: args.head },
]

const selected = [...cases.entries()].filter(
  ([, c]) => !args.filter || c.fn.includes(args.filter),
)

/** What one pair of workers measured for one case */
type PairResult = {
  /** Operations per second, per round */
  ops: Map<Label, number[]>
  calls: number
}

/**
 * Starts a fresh worker per build and measures every case.
 *
 * A worker's JIT sometimes settles into a state that is much faster or slower
 * than usual for a case, and stays there. Fresh workers settle independently,
 * so several pairs of them show how much that varies.
 */
const measurePair = async (): Promise<PairResult[]> => {
  // Random start order, so neither build always gets the same position
  const shuffled = Math.random() < 0.5 ? builds : [...builds].reverse()
  const workers = shuffled.map((build) => ({
    ...build,
    ...startWorker(build.path),
  }))

  // Warm up both workers on every case before measuring anything, so the
  // first cases don't run while the JIT and the OS scheduler are still
  // settling
  for (const [caseIndex] of selected) {
    for (const { run } of workers) await run({ caseIndex, ms: 0 })
  }

  const results: PairResult[] = []
  for (const [caseIndex] of selected) {
    const ops = new Map<Label, number[]>(
      workers.map(({ label }) => [label, []]),
    )
    let calls = 0
    for (let round = 0; round < rounds; round++) {
      // Alternate the order, so neither build always runs on a warmer CPU
      const order = round % 2 ? [...workers].reverse() : workers
      for (const { label, run } of order) {
        if (!ops.has(label)) continue
        const result = await run({ caseIndex, ms: roundTime })
        if (!result.ok) {
          // The build lacks something this case uses
          ops.delete(label)
          continue
        }
        ops.get(label)!.push(result.calls / (result.elapsed / 1000))
        calls += result.calls
      }
    }
    results.push({ ops, calls: calls / Math.max(ops.size, 1) })
  }

  // The workers keep the process alive until they're stopped
  await Promise.all(workers.map(({ stop }) => stop()))
  return results
}

const measured: PairResult[][] = []
for (let pair = 0; pair < pairs; pair++) {
  measured.push(await measurePair())
  console.error(`Worker pair ${pair + 1} of ${pairs} done`)
}

const results: CaseResult[] = selected.map(([, { group, fn, input }], i) => {
  const perPair = measured.map((pair) => pair[i]!)
  const ops = (label: Label) =>
    perPair.every((p) => p.ops.has(label))
      ? median(perPair.flatMap((p) => p.ops.get(label)!))
      : undefined
  const comparing = perPair.every((p) => p.ops.has('base') && p.ops.has('head'))
  return {
    group,
    fn,
    input,
    base: ops('base'),
    head: ops('head'),
    calls: perPair.reduce((a, p) => a + p.calls, 0),
    changes: comparing
      ? perPair.map((p) => {
          const base = p.ops.get('base')!
          return mean(p.ops.get('head')!.map((h, j) => Math.log(h / base[j]!)))
        })
      : undefined,
  }
})

const run: RunResult = {
  node: process.versions.node,
  cpu: os.cpus()[0]?.model.trim() ?? 'unknown CPU',
  pairs,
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
