import { Guard } from './Guard'
import { lazyRecursive } from '../internals/recursive'

const onError = () => false

/**
 * Creates a recursive guard. Like {@link lazy}, it constructs the guard on the first call, so the guard can refer to itself.
 * Unlike {@link lazy}, it never throws: if the data is too deep for the call stack, or circular, the guard returns `false`.
 *
 * It returns `false` for any error thrown inside the recursion, including one thrown by a custom guard.
 * @example
 * Note that you must use explicit type annotations:
 * ```ts
 * import { lazyGuard, type Guard, objectGuard, isString, optionalGuard } from 'pure-parse'
 *
 * type Person = {
 *   name: string
 *   father?: Person
 *   mother?: Person
 * }
 * const isPerson: Guard<Person> = lazyGuard(() =>
 *   objectGuard({
 *     name: isString,
 *     father: optionalGuard(isPerson),
 *     mother: optionalGuard(isPerson),
 *   }),
 * )
 *
 * const person: Record<string, unknown> = { name: 'Alice' }
 * person.mother = person
 * isPerson(person) // -> false
 * ```
 * @see {@link lazyParser} for parsers.
 * @param constructFn returns the guard. It is called once, on the first call.
 */
export const lazyGuard = <T>(constructFn: () => Guard<T>): Guard<T> =>
  lazyRecursive(constructFn, onError) as Guard<T>
