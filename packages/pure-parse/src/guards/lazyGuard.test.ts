import { describe, expect, it, test, vi } from 'vitest'
import { lazyGuard } from './lazyGuard'
import { Guard } from './Guard'
import { objectGuard } from './object'
import { optionalGuard } from './optional'
import { arrayGuard } from './arrays'
import { isNumber, isString } from './primitives'
import { Equals } from '../internals'

type Node = { v: number; next?: Node }

const isNode: Guard<Node> = lazyGuard(() =>
  objectGuard({ v: isNumber, next: optionalGuard(isNode) }),
)

const deepNode = (depth: number): Node => {
  let node: Node = { v: 0 }
  for (let i = 1; i < depth; i++) {
    node = { v: i, next: node }
  }
  return node
}

describe('lazyGuard', () => {
  test('type inference', () => {
    const guard = lazyGuard(() => isString)
    const t1: Equals<typeof guard, Guard<string>> = true
  })
  it('constructs the guard once', () => {
    const construct = vi.fn(() => isString)
    const guard = lazyGuard(construct)
    guard('a')
    guard('b')
    expect(construct).toHaveBeenCalledTimes(1)
  })
  it('validates recursive data', () => {
    expect(isNode({ v: 1 })).toBe(true)
    expect(isNode({ v: 1, next: { v: 2 } })).toBe(true)
    expect(isNode(deepNode(100))).toBe(true)
    expect(isNode({ v: 1, next: { v: 'a' } })).toBe(false)
  })
  it('validates shared references that are not circular', () => {
    const shared = { v: 1 }
    const isTwo = objectGuard({ a: isNode, b: isNode })
    expect(isTwo({ a: shared, b: shared })).toBe(true)
  })
  describe('circular data', () => {
    it('returns false when an object refers to itself', () => {
      const node: Record<string, unknown> = { v: 1 }
      node.next = node
      expect(isNode(node)).toBe(false)
    })
    it('returns false when the cycle is longer', () => {
      const a: Record<string, unknown> = { v: 1 }
      const b: Record<string, unknown> = { v: 2, next: a }
      a.next = { v: 3, next: b }
      expect(isNode(a)).toBe(false)
    })
    it('returns false with indirect recursion', () => {
      type Person = { family?: Family }
      type Family = { members: Person[] }
      const isPerson: Guard<Person> = lazyGuard(() =>
        objectGuard({ family: optionalGuard(isFamily) }),
      )
      const isFamily: Guard<Family> = lazyGuard(() =>
        objectGuard({ members: arrayGuard(isPerson) }),
      )
      const person: Record<string, unknown> = {}
      person.family = { members: [person] }
      expect(isPerson(person)).toBe(false)
    })
  })
  describe('deep data', () => {
    it('returns false instead of throwing', () => {
      expect(isNode(deepNode(100_001))).toBe(false)
    })
    it('returns false instead of throwing, inside other guards', () => {
      expect(arrayGuard(isNode)([deepNode(100_001)])).toBe(false)
    })
    it('still works after the stack overflowed', () => {
      isNode(deepNode(100_001))
      expect(isNode({ v: 1, next: { v: 2 } })).toBe(true)
    })
  })
  describe('other errors', () => {
    it('returns false when a guard throws', () => {
      const error = new Error('custom')
      let shouldThrow = true
      const guard: Guard<Node> = lazyGuard(() =>
        objectGuard({
          v: (data): data is number => {
            if (shouldThrow) {
              throw error
            }
            return isNumber(data)
          },
          next: optionalGuard(guard),
        }),
      )
      expect(guard({ v: 1, next: { v: 2 } })).toBe(false)
      // Recovers: the next call is again the outermost call
      shouldThrow = false
      expect(guard({ v: 1 })).toBe(true)
    })
    it('returns false when a guard throws deep in the recursion', () => {
      const guard: Guard<Node> = lazyGuard(() =>
        objectGuard({
          v: (data): data is number => {
            if (data === 3) {
              throw new Error('custom')
            }
            return isNumber(data)
          },
          next: optionalGuard(guard),
        }),
      )
      expect(guard({ v: 1, next: { v: 2, next: { v: 3 } } })).toBe(false)
    })
    it('returns false when a getter in the data throws', () => {
      const data = {
        v: 1,
        get next(): unknown {
          throw new TypeError('getter')
        },
      }
      expect(isNode(data)).toBe(false)
    })
  })
})
