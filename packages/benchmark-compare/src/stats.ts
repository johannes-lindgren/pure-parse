export const median = (xs: number[]) => {
  const sorted = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2
}

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

// Two-sided 95% quantiles of Student's t distribution, by degrees of freedom
// prettier-ignore
const tTable = [
  NaN, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08,
  2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
]

/** The two-sided 95% quantile of Student's t distribution */
const t95 = (df: number) => {
  if (df < tTable.length) return tTable[df]!
  // Cornish-Fisher expansion; accurate to 0.001 above 30 degrees of freedom
  const z = 1.959964
  return (
    z +
    (z ** 3 + z) / (4 * df) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2)
  )
}

/** A relative change, with its 95% confidence interval */
export type Change = { value: number; low: number; high: number }

/**
 * Turns log ratios (log(head / base)) into their geometric mean, as a relative
 * change, with a 95% confidence interval
 */
export const changeInterval = (logRatios: number[]): Change => {
  const n = logRatios.length
  const m = mean(logRatios)
  if (n < 2) return { value: Math.exp(m) - 1, low: -Infinity, high: Infinity }
  const sd = Math.sqrt(
    logRatios.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1),
  )
  const moe = t95(n - 1) * (sd / Math.sqrt(n))
  return {
    value: Math.exp(m) - 1,
    low: Math.exp(m - moe) - 1,
    high: Math.exp(m + moe) - 1,
  }
}
