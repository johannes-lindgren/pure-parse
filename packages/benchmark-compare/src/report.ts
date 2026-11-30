// Turns the results of one or more runs into a Markdown comment
import { changeInterval, mean, median, type Change } from './stats.ts'

/** The result of one run of the benchmark, on one machine */
export type RunResult = {
  node: string
  cpu: string
  rounds: number
  roundTime: number
  warmupTime: number
  cases: CaseResult[]
}

export type CaseResult = {
  group: string
  fn: string
  input: string
  /** Median operations per second, if the build has this case */
  base?: number
  head?: number
  /** Calls per build, over all rounds */
  calls: number
  /** log(head / base) per round, when comparing */
  logRatios?: number[]
}

export type Labels = { base: string; head: string }

// Changes smaller than this are within the noise of a shared CI runner
const threshold = 0.1

type Row = {
  group: string
  fn: string
  input: string
  base?: number
  head?: number
  calls: number
  change?: Change
}

/**
 * Combines the runs: with several runs, the confidence interval is computed
 * across the runs, from each run's mean change. With one run, it's computed
 * across the rounds.
 */
const combine = (runs: RunResult[]): Row[] =>
  runs[0]!.cases.map((first, i) => {
    const results = runs.map((run) => run.cases[i]!)
    const ops = (key: 'base' | 'head') => {
      const values = results.map((r) => r[key])
      return values.every((v) => v !== undefined)
        ? median(values as number[])
        : undefined
    }
    const logRatios = results.map((r) => r.logRatios)
    const change = logRatios.every((l) => l?.length)
      ? changeInterval(
          runs.length > 1 ? (logRatios as number[][]).map(mean) : logRatios[0]!,
        )
      : undefined
    return {
      group: first.group,
      fn: first.fn,
      input: first.input,
      base: ops('base'),
      head: ops('head'),
      calls: results.reduce((a, r) => a + r.calls, 0),
      change,
    }
  })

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
  return `${formatPercent(change.value)} ± ${Number.isFinite(margin) ? margin.toFixed(0) : '∞'}%`
}

const formatCount = (n: number) =>
  n >= 1e6
    ? `${(n / 1e6).toFixed(1)} million`
    : `${Math.round(n / 1e3).toLocaleString('en-US')},000`

export const report = (runs: RunResult[], labels: Labels): string => {
  const rows = combine(runs)
  const { rounds, roundTime, warmupTime } = runs[0]!
  const machines = runs.length
  const comparing = rows.some((r) => r.change)
  const { base, head } = labels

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

  const n = machines * rounds
  const fewestCalls = Math.min(...rows.map((r) => r.calls))
  const mostCalls = Math.max(...rows.map((r) => r.calls))
  const cpus = [...new Set(runs.map((r) => r.cpu))].join(', ')
  const nodes = [...new Set(runs.map((r) => r.node))].join(', ')
  const where =
    machines > 1 ? `${machines} runners (separate machines)` : 'one machine'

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
    `**Sample size.** The benchmark ran on ${where}, with ${rounds} rounds per case on each, so n = ${n} measurements per build and case. In each round, ${comparing ? 'both builds run back to back, in alternating order, and each' : 'the build'} is called repeatedly for ${roundTime} ms. Every case is warmed up for ${warmupTime} ms before the first measurement, and each build runs in its own worker thread, so the builds can't affect each other's JIT optimizations. In total, each build was called ${formatCount(fewestCalls)} to ${formatCount(mostCalls)} times per case, depending on how fast the case is.`,
    '',
    `The operations per second are the median over the rounds${machines > 1 ? ', and then over the runners' : ''}. They depend on the machine, so only the change is comparable between runs.`,
    ...(comparing
      ? [
          '',
          machines > 1
            ? `**Change** is the geometric mean of the per-round ratios (${head} / ${base}), first on each runner, then over the ${machines} runners. **±** is its 95% confidence interval, computed from how much the ${machines} runners disagree (Student's t, ${machines - 1} degrees of freedom). That includes differences between machines and worker threads, not just noise from round to round.`
            : `**Change** is the geometric mean of the per-round ratios (${head} / ${base}). **±** is its 95% confidence interval, computed across the ${rounds} rounds. It only covers noise from round to round on this machine, not differences between machines or worker threads.`,
          '',
          `- 🟢 / 🔴 **faster / slower**: changed by more than ${threshold * 100}%, and the interval doesn't include 0%.`,
          `- 🟡 **unclear**: changed by more than ${threshold * 100}%, but the interval includes 0%. The measurement was too noisy; rerun the job.`,
          `- ⚪ **no change**: within ±${threshold * 100}%, even if the interval doesn't include 0%. Smaller changes are within the usual noise of shared CI runners.`,
        ]
      : []),
    '',
    '</details>',
    '',
    `<sub>n = ${machines > 1 ? `${machines} runners × ` : ''}${rounds} rounds of ${roundTime} ms per build and case. Node ${nodes}, ${cpus}.</sub>`,
    '',
  ]
  return lines.join('\n')
}
