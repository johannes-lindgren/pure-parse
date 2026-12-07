/**
 * Engines report stack overflows differently: V8 and JavaScriptCore throw a `RangeError`, SpiderMonkey an `InternalError`.
 * @param error
 */
const isStackOverflow = (error: unknown): boolean =>
  error instanceof RangeError ||
  (error instanceof Error && error.name === 'InternalError')

/**
 * Like {@link lazy}, but for recursive validators of one argument: when the call stack overflows, the outermost call returns `onOverflow()` instead of throwing.
 * This happens when the data is deeper than the stack allows, or circular.
 *
 * Only the outermost call is wrapped in `try`. Nested calls—the recursion—only pay for one branch.
 * @param constructFn constructs the validator on the first call.
 * @param onOverflow the result to return when the stack overflows.
 */
export const lazyRecursive = <R>(
  constructFn: () => (data: unknown) => R,
  onOverflow: () => R,
): ((data: unknown) => R) => {
  let fn: ((data: unknown) => R) | undefined
  // True while a call is in progress further up the stack
  let active = false
  return (data) => {
    if (active) {
      return fn!(data)
    }
    if (fn === undefined) {
      fn = constructFn()
    }
    active = true
    try {
      return fn(data)
    } catch (error) {
      if (isStackOverflow(error)) {
        return onOverflow()
      }
      throw error
    } finally {
      active = false
    }
  }
}
