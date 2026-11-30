// Each case receives a build of pure-parse and returns the function to time.
// Parsers are created outside the returned function, so only parsing is timed.

const user = (i) => ({
  id: i,
  name: `User ${i}`,
  email: `user${i}@example.com`,
  active: i % 2 === 0,
  tags: ['a', 'b', 'c'],
  address: { street: 'Main St', city: 'Town', zip: '12345' },
  score: i * 1.5,
})

const users = Array.from({ length: 100 }, (_, i) => user(i))
const invalidUser = { ...user(1), address: { ...user(1).address, zip: 12345 } }
const apiResponse = { data: users.slice(0, 20), total: 20, next: null }

const tree = (depth) =>
  depth === 0
    ? { value: depth, children: [] }
    : { value: depth, children: [tree(depth - 1), tree(depth - 1)] }

const shapes = Array.from({ length: 50 }, (_, i) =>
  i % 2 === 0
    ? { tag: 'circle', radius: i }
    : { tag: 'square', side: i, label: `Square ${i}` },
)

const scores = Object.fromEntries(
  Array.from({ length: 50 }, (_, i) => [`key${i}`, i]),
)

const userParser = (pp, object = pp.object) =>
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

const userGuard = (pp, objectGuard = pp.objectGuard) =>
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

export const cases = [
  {
    name: 'parseString',
    setup: (pp) => () => pp.parseString('hello'),
  },
  {
    name: 'object: valid user',
    setup: (pp) => {
      const parse = userParser(pp)
      return () => parse(users[0])
    },
  },
  {
    name: 'object: invalid user',
    setup: (pp) => {
      const parse = userParser(pp)
      return () => parse(invalidUser)
    },
  },
  {
    name: 'objectCompiled: valid user',
    setup: (pp) => {
      const parse = userParser(pp, pp.objectCompiled)
      return () => parse(users[0])
    },
  },
  {
    name: 'array of 100 users',
    setup: (pp) => {
      const parse = pp.array(userParser(pp))
      return () => parse(users)
    },
  },
  {
    name: 'objectGuard: valid user',
    setup: (pp) => {
      const guard = userGuard(pp)
      return () => guard(users[0])
    },
  },
  {
    name: 'objectGuardCompiled: valid user',
    setup: (pp) => {
      const guard = userGuard(pp, pp.objectGuardCompiled)
      return () => guard(users[0])
    },
  },
  {
    name: 'dictionary: 50 entries',
    setup: (pp) => {
      const parse = pp.dictionary(pp.parseString, pp.parseNumber)
      return () => parse(scores)
    },
  },
  {
    name: 'oneOf: 50 tagged shapes',
    setup: (pp) => {
      const parse = pp.array(
        pp.oneOf(
          pp.object({ tag: pp.equals('circle'), radius: pp.parseNumber }),
          pp.object({
            tag: pp.equals('square'),
            side: pp.parseNumber,
            label: pp.parseString,
          }),
        ),
      )
      return () => parse(shapes)
    },
  },
  {
    name: 'lazy: recursive tree (63 nodes)',
    setup: (pp) => {
      const data = tree(5)
      const parseNode = pp.lazy(() =>
        pp.object({ value: pp.parseNumber, children: pp.array(parseNode) }),
      )
      return () => parseNode(data)
    },
  },
  {
    name: 'objectMemo: same input twice',
    setup: (pp) => {
      const parse = userParser(pp, pp.objectMemo)
      return () => parse(users[0])
    },
  },
  {
    name: 'isJsonValue: API response',
    setup: (pp) => () => pp.isJsonValue(apiResponse),
  },
]
