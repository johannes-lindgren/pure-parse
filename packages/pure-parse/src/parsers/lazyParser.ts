import { Parser } from './Parser'
import { failure } from './ParseResult'
import { lazyRecursive } from '../internals/recursive'

const onError = () =>
  failure(
    'Validation stopped: the data is too deeply nested or circular, or a validator threw an error',
  )

/**
 * Creates a recursive parser. Like {@link lazy}, it constructs the parser on the first call, so the parser can refer to itself.
 * Unlike {@link lazy}, it never throws: if the data is too deep for the call stack, or circular, the parser returns a failure.
 *
 * It returns a failure for any error thrown inside the recursion, including one thrown by a custom parser.
 * @example
 * Note that you must use explicit type annotations:
 * ```ts
 * import { lazyParser, type Parser, object, parseString, optional } from 'pure-parse'
 *
 * type Person = {
 *   name: string
 *   father?: Person
 *   mother?: Person
 * }
 * const parsePerson: Parser<Person> = lazyParser(() =>
 *   object({
 *     name: parseString,
 *     father: optional(parsePerson),
 *     mother: optional(parsePerson),
 *   }),
 * )
 *
 * const person: Record<string, unknown> = { name: 'Alice' }
 * person.mother = person
 * parsePerson(person) // -> ParseFailure
 * ```
 * @see {@link lazyGuard} for guards.
 * @param constructFn returns the parser. It is called once, on the first call.
 */
export const lazyParser = <T>(constructFn: () => Parser<T>): Parser<T> =>
  lazyRecursive(constructFn, onError)
