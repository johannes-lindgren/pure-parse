// Turns the results of one or more runs into a Markdown comment
import { changeInterval, median, type Change } from './stats.ts'

/** The result of one run of the benchmark, on one machine */
export type RunResult = {
  node: string
  cpu: string
  /** Fresh pairs of workers, one after the other */
  pairs: number
  /** Rounds per case and pair */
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
  /** Calls per build, over all pairs and rounds */
  calls: number
  /** Per pair of workers, the mean log(head / base) over its rounds */
  changes?: number[]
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
 * Combines the runs. The confidence interval is computed across the pairs of
 * workers of all runs: rounds within a pair aren't independent, since they
 * share the JIT state of the same two workers.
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
    const change = results.every((r) => r.changes?.length)
      ? changeInterval(results.flatMap((r) => r.changes!))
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

const formatPercent = (x: number) => {
  // Rounded first, so that small negative changes don't show as "-0%"
  const percent = Math.round(x * 100)
  return `${percent > 0 ? '+' : ''}${percent === 0 ? 0 : percent}%`
}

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
  const { pairs, rounds, roundTime, warmupTime } = runs[0]!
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
      ? `| | Function | Input | ${base} (ops/s) | ${head} (ops/s) | Change |`
      : `| Function | Input | ${head} (ops/s) |`,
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

  const samples = machines * pairs
  const n = samples * rounds
  const fewestCalls = Math.min(...rows.map((r) => r.calls))
  const mostCalls = Math.max(...rows.map((r) => r.calls))
  const cpus = [...new Set(runs.map((r) => r.cpu))].join(', ')
  const nodes = [...new Set(runs.map((r) => r.node))].join(', ')
  const where =
    machines > 1 ? `${machines} runners (separate machines)` : 'one machine'
  const pairWord = pairs === 1 ? 'pair' : 'pairs'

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
    `**Sample size.** The benchmark ran on ${where}. ${machines > 1 ? 'Each runner' : 'It'} started ${pairs} fresh ${pairWord} of workers, one after the other, and measured ${rounds} rounds per case with each pair, so n = ${n} measurements per build and case. ${comparing ? "Each pair has one worker thread per build, so the builds can't affect each other's JIT optimizations. In each round, both builds run back to back, in alternating order, and each" : 'In each round, the build'} is called repeatedly for ${roundTime} ms. Every case is warmed up for ${warmupTime} ms before the first measurement. In total, each build was called ${formatCount(fewestCalls)} to ${formatCount(mostCalls)} times per case, depending on how fast the case is.`,
    '',
    `**Operations per second** (M = million, k = thousand) are the median over all rounds${machines > 1 ? ', and then over the runners' : ''}. They depend on the machine, so only the change is comparable between runs.${comparing ? ' The change is computed from paired rounds instead, so it can differ slightly from the ratio of the two medians.' : ''}`,
    ...(comparing
      ? [
          '',
          `**Change** is the geometric mean of the per-round ratios (${head} / ${base}), first within each pair of workers, then over all ${samples} pairs. **±** is its 95% confidence interval, computed from how much the ${samples} pairs disagree (Student's t, ${samples - 1} degrees of freedom). A worker's JIT sometimes settles into a state that is much faster or slower than usual for a case, and stays there; each pair settles independently${machines > 1 ? ', on different machines' : ''}, so the interval covers that too, not just noise from round to round.`,
          '',
          `- 🟢 / 🔴 **faster / slower**: changed by more than ${threshold * 100}%, and the interval doesn't include 0%.`,
          `- 🟡 **unclear**: changed by more than ${threshold * 100}%, but the interval includes 0%. The measurement was too noisy; rerun the job.`,
          `- ⚪ **no change**: within ±${threshold * 100}%, even if the interval doesn't include 0%. Smaller changes are within the usual noise of shared CI runners.`,
        ]
      : []),
    '',
    '</details>',
    '',
    `<sub>n = ${machines > 1 ? `${machines} runners × ` : ''}${pairs} worker ${pairWord} × ${rounds} rounds of ${roundTime} ms per build and case. Node ${nodes}, ${cpus}.</sub>`,
    '',
  ]
  return lines.join('\n')
}
