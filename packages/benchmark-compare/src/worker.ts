// Runs the cases against one build of pure-parse. Each build gets its own
// worker, and so its own V8 isolate: the builds can't influence each other's
// JIT optimizations or object layouts.
import { parentPort, workerData } from 'node:worker_threads'
import { pathToFileURL } from 'node:url'
import { cases, type Lib } from './cases.ts'

export type Request = { caseIndex: number; ms: number }
export type Response =
  { ok: true; calls: number; elapsed: number } | { ok: false }

type Runner = (ms: number) => { calls: number; elapsed: number }

/**
 * Creates a function that calls `fn` repeatedly for `ms` milliseconds, and
 * returns the number of calls and the elapsed time.
 *
 * Each runner is compiled separately, so the JIT optimizes each call site
 * for one function only.
 */
const createRunner = (fn: () => unknown): Runner =>
  new Function(
    'fn',
    'now',
    `
    let sink
    return (ms) => {
      // Batches keep the clock out of the measurement
      let batch = 1
      let calls = 0
      const start = now()
      let elapsed = 0
      while (elapsed < ms) {
        for (let i = 0; i < batch; i++) sink = fn()
        calls += batch
        elapsed = now() - start
        if (elapsed < ms / 100) batch *= 2
      }
      // Keeps the results alive, so the JIT can't remove the calls
      if (sink === now) calls++
      return { calls, elapsed }
    }
    `,
  )(fn, performance.now.bind(performance))

const { path, warmupTime } = workerData as { path: string; warmupTime: number }
const lib: Lib = await import(pathToFileURL(path).href)

const runners = new Map<number, Runner | undefined>()

const getRunner = (caseIndex: number) => {
  if (!runners.has(caseIndex)) {
    let runner: Runner | undefined
    try {
      runner = createRunner(cases[caseIndex]!.setup(lib))
      runner(warmupTime)
    } catch {
      // The build lacks something this case uses
    }
    runners.set(caseIndex, runner)
  }
  return runners.get(caseIndex)
}

parentPort!.on('message', ({ caseIndex, ms }: Request) => {
  const runner = getRunner(caseIndex)
  const response: Response = runner
    ? { ok: true, ...runner(ms) }
    : { ok: false }
  parentPort!.postMessage(response)
})
