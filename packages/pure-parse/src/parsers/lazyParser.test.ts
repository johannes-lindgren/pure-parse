import { describe, expect, it, test, vi } from 'vitest'
import { lazyParser } from './lazyParser'
import { Parser } from './Parser'
import { object } from './object'
import { optional } from './optional'
import { array } from './arrays'
import { parseNumber, parseString } from './primitives'
import { failure, success } from './ParseResult'
import { Equals } from '../internals'

type Node = { v: number; next?: Node }

const parseNode: Parser<Node> = lazyParser(() =>
  object({ v: parseNumber, next: optional(parseNode) }),
)

const deepNode = (depth: number): Node => {
  let node: Node = { v: 0 }
  for (let i = 1; i < depth; i++) {
    node = { v: i, next: node }
  }
  return node
}

const stopped = failure(
  'Validation stopped: the data is too deeply nested or circular, or a validator threw an error',
)

describe('lazyParser', () => {
  test('type inference', () => {
    const parse = lazyParser(() => parseString)
    const t1: Equals<typeof parse, Parser<string>> = true
  })
  it('constructs the parser once', () => {
    const construct = vi.fn(() => parseString)
    const parse = lazyParser(construct)
    parse('a')
    parse('b')
    expect(construct).toHaveBeenCalledTimes(1)
  })
  it('parses recursive data', () => {
    expect(parseNode({ v: 1 })).toEqual(success({ v: 1 }))
    expect(parseNode({ v: 1, next: { v: 2 } })).toEqual(
      success({ v: 1, next: { v: 2 } }),
    )
    expect(parseNode(deepNode(100))).toEqual(success(deepNode(100)))
  })
  it('reports where nested failures occur', () => {
    expect(parseNode({ v: 1, next: { v: 'a' } })).toEqual(
      expect.objectContaining({
        tag: 'failure',
        error: expect.objectContaining({
          path: expect.arrayContaining([{ tag: 'object', key: 'next' }]),
        }),
      }),
    )
  })
  it('parses shared references that are not circular', () => {
    const shared = { v: 1 }
    const parseTwo = object({ a: parseNode, b: parseNode })
    expect(parseTwo({ a: shared, b: shared })).toEqual(
      success({ a: shared, b: shared }),
    )
  })
  describe('circular data', () => {
    it('fails when an object refers to itself', () => {
      const node: Record<string, unknown> = { v: 1 }
      node.next = node
      expect(parseNode(node)).toEqual(stopped)
    })
    it('fails when the cycle is longer', () => {
      const a: Record<string, unknown> = { v: 1 }
      const b: Record<string, unknown> = { v: 2, next: a }
      a.next = { v: 3, next: b }
      expect(parseNode(a)).toEqual(stopped)
    })
    it('fails with indirect recursion', () => {
      type Person = { family?: Family }
      type Family = { members: Person[] }
      const parsePerson: Parser<Person> = lazyParser(() =>
        object({ family: optional(parseFamily) }),
      )
      const parseFamily: Parser<Family> = lazyParser(() =>
        object({ members: array(parsePerson) }),
      )
      const person: Record<string, unknown> = {}
      person.family = { members: [person] }
      expect(parsePerson(person)).toEqual(
        expect.objectContaining({ tag: 'failure' }),
      )
    })
    it('reports the path to where the recursion started', () => {
      const node: Record<string, unknown> = { v: 1 }
      node.next = node
      expect(object({ root: parseNode })({ root: node })).toEqual(
        expect.objectContaining({
          tag: 'failure',
          error: expect.objectContaining({
            path: [{ tag: 'object', key: 'root' }],
          }),
        }),
      )
    })
  })
  describe('deep data', () => {
    it('fails instead of throwing', () => {
      expect(parseNode(deepNode(100_001))).toEqual(stopped)
    })
    it('fails instead of throwing, inside other parsers', () => {
      expect(array(parseNode)([deepNode(100_001)])).toEqual(
        expect.objectContaining({ tag: 'failure' }),
      )
    })
    it('still works after the stack overflowed', () => {
      parseNode(deepNode(100_001))
      expect(parseNode({ v: 1, next: { v: 2 } })).toEqual(
        success({ v: 1, next: { v: 2 } }),
      )
    })
  })
  describe('other errors', () => {
    it('fails when a parser throws', () => {
      const error = new Error('custom')
      let shouldThrow = true
      const parse: Parser<Node> = lazyParser(() =>
        object({
          v: (data) => {
            if (shouldThrow) {
              throw error
            }
            return parseNumber(data)
          },
          next: optional(parse),
        }),
      )
      expect(parse({ v: 1, next: { v: 2 } })).toEqual(stopped)
      // Recovers: the next call is again the outermost call
      shouldThrow = false
      expect(parse({ v: 1 })).toEqual(success({ v: 1 }))
    })
    it('fails when a parser throws deep in the recursion', () => {
      const parse: Parser<Node> = lazyParser(() =>
        object({
          v: (data) => {
            if (data === 3) {
              throw new Error('custom')
            }
            return parseNumber(data)
          },
          next: optional(parse),
        }),
      )
      expect(parse({ v: 1, next: { v: 2, next: { v: 3 } } })).toEqual(stopped)
    })
    it('fails when a getter in the data throws', () => {
      const data = {
        v: 1,
        get next(): unknown {
          throw new TypeError('getter')
        },
      }
      expect(parseNode(data)).toEqual(stopped)
    })
  })
})
