/**
 * Like {@link lazy}, but for recursive validators of one argument: when anything inside the call throws, the outermost call returns `onError()` instead.
 * This happens when the data is deeper than the stack allows, or circular, or when a validator throws.
 * It catches every error, not just stack overflows, because there is no portable way to tell them apart: V8 and JavaScriptCore throw a `RangeError`, SpiderMonkey an `InternalError`, and the messages differ between engines.
 *
 * Only the outermost call is wrapped in `try`. Nested calls—the recursion—only pay for one branch.
 * @param constructFn constructs the validator on the first call.
 * @param onError the result to return when the call throws.
 */
export const lazyRecursive = <R>(
  constructFn: () => (data: unknown) => R,
  onError: () => R,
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
    } catch {
      return onError()
    } finally {
      active = false
    }
  }
}
