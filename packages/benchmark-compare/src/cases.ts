// Each case receives a build of pure-parse and returns the function to time.
// Parsers are created outside the returned function, so only parsing is timed.
import type * as PureParse from 'pure-parse'

export type Lib = typeof PureParse

export type Case = {
  group: string
  /** The function being measured */
  fn: string
  /** What it is called with */
  input: string
  setup: (lib: Lib) => () => unknown
}

const user = (i: number) => ({
  id: i,
  name: `User ${i}`,
  email: `user${i}@example.com`,
  active: i % 2 === 0,
  tags: ['a', 'b', 'c'],
  address: { street: 'Main St', city: 'Town', zip: '12345' },
  score: i * 1.5,
})

const users = Array.from({ length: 100 }, (_, i) => user(i))
const validUser = users[0]!
const invalidUser = { ...validUser, address: { ...validUser.address, zip: 1 } }
const apiResponse = { data: users.slice(0, 20), total: 20, next: null }
const numbers = Array.from({ length: 100 }, (_, i) => i)
const scores = Object.fromEntries(
  Array.from({ length: 50 }, (_, i) => [`key${i}`, i]),
)

type Tree = { value: number; children: Tree[] }
const tree = (depth: number): Tree =>
  depth === 0
    ? { value: depth, children: [] }
    : { value: depth, children: [tree(depth - 1), tree(depth - 1)] }

type Shape =
  | { tag: 'circle'; radius: number }
  | { tag: 'square'; side: number; label: string }
const shapes: Shape[] = Array.from({ length: 50 }, (_, i) =>
  i % 2 === 0
    ? { tag: 'circle', radius: i }
    : { tag: 'square', side: i, label: `Square ${i}` },
)

const userParser = (pp: Lib, object: Lib['object'] = pp.object) =>
  object({
    id: pp.parseNumber,
    name: pp.parseString,
    email: pp.parseString,
    active: pp.parseBoolean,
    tags: pp.array(pp.parseString),
    address: object({
      street: pp.parseString,
      city: pp.parseString,
      zip: pp.parseString,
    }),
    score: pp.parseNumber,
    nickname: pp.optional(pp.parseString),
  })

const userGuard = (pp: Lib, objectGuard: Lib['objectGuard'] = pp.objectGuard) =>
  objectGuard({
    id: pp.isNumber,
    name: pp.isString,
    email: pp.isString,
    active: pp.isBoolean,
    tags: pp.arrayGuard(pp.isString),
    address: objectGuard({
      street: pp.isString,
      city: pp.isString,
      zip: pp.isString,
    }),
    score: pp.isNumber,
    nickname: pp.optionalGuard(pp.isString),
  })

/** A case that calls `fn(input)` directly */
const call = (
  group: string,
  fn: keyof Lib,
  input: string,
  data: unknown,
): Case => ({
  group,
  fn,
  input,
  setup: (pp) => {
    const f = pp[fn] as (data: unknown) => unknown
    return () => f(data)
  },
})

/** A case that builds a validator once and then calls it with `data` */
const build = (
  group: string,
  fn: string,
  input: string,
  create: (pp: Lib) => (data: unknown) => unknown,
  data: unknown,
): Case => ({
  group,
  fn,
  input,
  setup: (pp) => {
    const validate = create(pp)
    return () => validate(data)
  },
})

const P = 'Primitive parsers'
const G = 'Primitive guards'
const O = 'Objects'
const C = 'Arrays, tuples and dictionaries'
const U = 'Unions and modifiers'
const T = 'Transformations and recursion'
const M = 'Memoization'
const J = 'JSON'

export const cases: Case[] = [
  call(P, 'parseString', '`"hello"`', 'hello'),
  call(P, 'parseString', '`1` (invalid)', 1),
  call(P, 'parseNumber', '`1`', 1),
  call(P, 'parseBoolean', '`true`', true),
  call(P, 'parseBigInt', '`1n`', 1n),
  call(P, 'parseNull', '`null`', null),
  call(P, 'parseUndefined', '`undefined`', undefined),
  call(P, 'parseNumberFromString', '`"1.5"`', '1.5'),

  call(G, 'isString', '`"hello"`', 'hello'),
  call(G, 'isNumber', '`1`', 1),
  call(G, 'isBoolean', '`true`', true),
  call(G, 'isBigInt', '`1n`', 1n),
  call(G, 'isNull', '`null`', null),
  call(G, 'isUndefined', '`undefined`', undefined),
  call(G, 'isFunction', 'a function', () => 1),
  call(G, 'isObject', 'a user', validUser),
  call(G, 'isArray', '100 numbers', numbers),
  call(G, 'isNonEmptyArray', '100 numbers', numbers),

  build(O, 'object', 'a user', (pp) => userParser(pp), validUser),
  build(O, 'object', 'an invalid user', (pp) => userParser(pp), invalidUser),
  build(
    O,
    'objectCompiled',
    'a user',
    (pp) => userParser(pp, pp.objectCompiled),
    validUser,
  ),
  build(
    O,
    'objectStrict',
    'a user',
    (pp) => userParser(pp, pp.objectStrict),
    validUser,
  ),
  build(
    O,
    'objectStrictCompiled',
    'a user',
    (pp) => userParser(pp, pp.objectStrictCompiled),
    validUser,
  ),
  build(O, 'objectGuard', 'a user', (pp) => userGuard(pp), validUser),
  build(
    O,
    'objectGuardCompiled',
    'a user',
    (pp) => userGuard(pp, pp.objectGuardCompiled),
    validUser,
  ),

  build(C, 'array', '100 users', (pp) => pp.array(userParser(pp)), users),
  build(
    C,
    'nonEmptyArray',
    '100 numbers',
    (pp) => pp.nonEmptyArray(pp.parseNumber),
    numbers,
  ),
  build(
    C,
    'arrayGuard',
    '100 users',
    (pp) => pp.arrayGuard(userGuard(pp)),
    users,
  ),
  build(
    C,
    'nonEmptyArrayGuard',
    '100 numbers',
    (pp) => pp.nonEmptyArrayGuard(pp.isNumber),
    numbers,
  ),
  build(
    C,
    'tuple',
    '`[1, "a", true]`',
    (pp) => pp.tuple([pp.parseNumber, pp.parseString, pp.parseBoolean]),
    [1, 'a', true],
  ),
  build(
    C,
    'tupleGuard',
    '`[1, "a", true]`',
    (pp) => pp.tupleGuard([pp.isNumber, pp.isString, pp.isBoolean]),
    [1, 'a', true],
  ),
  build(
    C,
    'dictionary',
    '50 entries',
    (pp) => pp.dictionary(pp.parseString, pp.parseNumber),
    scores,
  ),
  build(
    C,
    'dictionaryGuard',
    '50 entries',
    (pp) => pp.dictionaryGuard(pp.isString, pp.isNumber),
    scores,
  ),

  build(
    U,
    'oneOf',
    '50 tagged shapes',
    (pp) =>
      pp.array(
        pp.oneOf(
          pp.object({ tag: pp.equals('circle'), radius: pp.parseNumber }),
          pp.object({
            tag: pp.equals('square'),
            side: pp.parseNumber,
            label: pp.parseString,
          }),
        ),
      ),
    shapes,
  ),
  build(
    U,
    'oneOfGuard',
    '50 tagged shapes',
    (pp) =>
      pp.arrayGuard(
        pp.oneOfGuard(
          pp.objectGuard({
            tag: pp.equalsGuard('circle'),
            radius: pp.isNumber,
          }),
          pp.objectGuard({
            tag: pp.equalsGuard('square'),
            side: pp.isNumber,
            label: pp.isString,
          }),
        ),
      ),
    shapes,
  ),
  build(U, 'equals', '`"circle"`', (pp) => pp.equals('circle'), 'circle'),
  build(
    U,
    'equalsGuard',
    '`"circle"`',
    (pp) => pp.equalsGuard('circle'),
    'circle',
  ),
  build(U, 'nullable', '`null`', (pp) => pp.nullable(pp.parseString), null),
  build(
    U,
    'nullableGuard',
    '`null`',
    (pp) => pp.nullableGuard(pp.isString),
    null,
  ),
  build(
    U,
    'withDefault',
    '`1` (falls back)',
    (pp) => pp.withDefault(pp.parseString, 'default'),
    1,
  ),
  build(U, 'instanceOf', 'a `Date`', (pp) => pp.instanceOf(Date), new Date(0)),
  build(
    U,
    'instanceOfGuard',
    'a `Date`',
    (pp) => pp.instanceOfGuard(Date),
    new Date(0),
  ),

  build(
    T,
    'map',
    '`"hello"`',
    (pp) => pp.map(pp.parseString, (s) => s.length),
    'hello',
  ),
  build(
    T,
    'chain',
    '`"1.5"`',
    (pp) => pp.chain(pp.parseString, pp.parseNumberFromString),
    '1.5',
  ),
  build(
    T,
    'recover',
    '`1` (recovers)',
    (pp) => pp.recover(pp.parseString, () => pp.success('fallback')),
    1,
  ),
  build(
    T,
    'parserFromGuard',
    '`"hello"`',
    (pp) => pp.parserFromGuard(pp.isString),
    'hello',
  ),
  build(
    T,
    'lazy',
    'a tree of 63 nodes',
    (pp) => {
      const parseNode: PureParse.Parser<Tree> = pp.lazy(() =>
        pp.object({ value: pp.parseNumber, children: pp.array(parseNode) }),
      )
      return parseNode
    },
    tree(5),
  ),
  build(
    T,
    'lazy',
    'a tree of 63 nodes (guard)',
    (pp) => {
      const isNode: PureParse.Guard<Tree> = pp.lazy(() =>
        pp.objectGuard({ value: pp.isNumber, children: pp.arrayGuard(isNode) }),
      )
      return isNode
    },
    tree(5),
  ),
  build(
    T,
    'lazy',
    'a user (deferred objectCompiled)',
    (pp) => pp.lazy(() => userParser(pp, pp.objectCompiled)),
    validUser,
  ),
  build(
    T,
    'lazy',
    'a user (deferred objectGuardCompiled)',
    (pp) => pp.lazy(() => userGuard(pp, pp.objectGuardCompiled)),
    validUser,
  ),
  build(
    T,
    'lazyParser',
    'a user (deferred objectCompiled)',
    (pp) => pp.lazyParser(() => userParser(pp, pp.objectCompiled)),
    validUser,
  ),
  build(
    T,
    'lazyGuard',
    'a user (deferred objectGuardCompiled)',
    (pp) => pp.lazyGuard(() => userGuard(pp, pp.objectGuardCompiled)),
    validUser,
  ),
  build(
    T,
    'lazyParser',
    'a tree of 63 nodes',
    (pp) => {
      const parseNode: PureParse.Parser<Tree> = pp.lazyParser(() =>
        pp.object({ value: pp.parseNumber, children: pp.array(parseNode) }),
      )
      return parseNode
    },
    tree(5),
  ),
  build(
    T,
    'lazyGuard',
    'a tree of 63 nodes',
    (pp) => {
      const isNode: PureParse.Guard<Tree> = pp.lazyGuard(() =>
        pp.objectGuard({ value: pp.isNumber, children: pp.arrayGuard(isNode) }),
      )
      return isNode
    },
    tree(5),
  ),

  build(
    M,
    'objectMemo',
    'the same user',
    (pp) => userParser(pp, pp.objectMemo),
    validUser,
  ),
  build(
    M,
    'objectGuardMemo',
    'the same user',
    (pp) => userGuard(pp, pp.objectGuardMemo),
    validUser,
  ),
  build(
    M,
    'arrayMemo',
    'the same 100 users',
    (pp) => pp.arrayMemo(userParser(pp)),
    users,
  ),

  call(J, 'isJsonValue', 'an API response (20 users)', apiResponse),
  call(J, 'parseJson', 'a JSON string (20 users)', JSON.stringify(apiResponse)),
]
