/**
 * Creates a lazy-loaded function that initializes the function only when it is called for the first time.
 * Useful to lazily initialize just-in-time compiled parsers and guards.
 *
 * With `lazy`, you can also create recursive parsers without running into circular dependencies.
 * However, `lazy` throws a `RangeError` when the data is circular or too deeply nested for the call stack.
 * @example
 * Create recursive parsers with `lazy`.
 * Note that you must use explicit type annotations:
 * ```ts
 * import { lazy, type Parser, object, parseString, optional } from 'pure-parse'
 *
 * type Person = {
 *   name: string
 *   father?: Person
 *   mother?: Person
 * }
 * const parsePerson: Parser<Person> = lazy(() =>
 *   object({
 *     name: parseString,
 *     father: optional(parsePerson),
 *     mother: optional(parsePerson),
 *   }),
 * )
 * ```
 * @deprecated Use {@link lazyParser} for parsers and {@link lazyGuard} for guards. They also defer construction, and return a failure instead of throwing when the data is circular or too deeply nested.
 * @param constructFn
 */
export const lazy = <T extends (...args: never[]) => unknown>(
  constructFn: () => T,
): T => {
  let fn: T | undefined
  return ((...args) => {
    if (fn === undefined) {
      fn = constructFn()
    }
    return fn(...args)
  }) as T
}
