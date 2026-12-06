import { describe, it, expect } from 'vitest'
import { isJsonValue } from './json'

describe('isJsonValue', () => {
  it('validates null', () => {
    expect(isJsonValue(null)).toEqual(true)
  })
  it('validates boolean', () => {
    expect(isJsonValue(true)).toEqual(true)
    expect(isJsonValue(false)).toEqual(true)
  })
  it('validates number', () => {
    expect(isJsonValue(0)).toEqual(true)
    expect(isJsonValue(42)).toEqual(true)
    expect(isJsonValue(-42.5)).toEqual(true)
  })
  it('validates string', () => {
    expect(isJsonValue('')).toEqual(true)
    expect(isJsonValue('hello')).toEqual(true)
    expect(isJsonValue('123')).toEqual(true)
  })
  it('validates object', () => {
    expect(isJsonValue({})).toEqual(true)
    expect(isJsonValue({ key: 'value' })).toEqual(true)
    expect(isJsonValue({ key: 123, nested: { anotherKey: true } })).toEqual(
      true,
    )
  })
  it('validates array', () => {
    expect(isJsonValue([])).toEqual(true)
    expect(isJsonValue([1, 'two', true])).toEqual(true)
    expect(isJsonValue([null, { key: 'value' }, [1, 2, 3]])).toEqual(true)
  })
  it('invalidates non-JSON values', () => {
    expect(isJsonValue(undefined)).toEqual(false)
    expect(isJsonValue(() => {})).toEqual(false)
    expect(isJsonValue(Symbol('symbol'))).toEqual(false)
    expect(isJsonValue(new Date())).toEqual(false)
    expect(isJsonValue(new Map())).toEqual(false)
    expect(isJsonValue(new Set())).toEqual(false)
  })
  it('invalidates objects with non-plain prototype', () => {
    class TestClass {
      constructor(public prop: string) {}
    }

    expect(isJsonValue(new TestClass('test'))).toEqual(false)
  })
  it('invalidates class instances with toJSON', () => {
    class TestClass {
      constructor(public prop: string) {}
      toJSON() {
        return 'custom string representation'
      }
    }

    expect(isJsonValue(new TestClass('test'))).toEqual(false)
  })
  it('validates nested structures', () => {
    const complexJson = {
      key1: 'value1',
      key2: [1, 2, { key3: 'value3' }],
      key4: { key5: true, key6: null },
    }
    expect(isJsonValue(complexJson)).toEqual(true)
  })
  it('validates deeply nested data', () => {
    let nested: unknown = null
    for (let i = 0; i < 100_000; i++) {
      nested = i % 2 === 0 ? [nested] : { a: nested }
    }
    expect(isJsonValue(nested)).toEqual(true)
  })
  it('invalidates circular objects', () => {
    const obj: Record<string, unknown> = { a: 1 }
    obj.self = obj
    expect(isJsonValue(obj)).toEqual(false)
  })
  it('invalidates circular arrays', () => {
    const arr: unknown[] = [1]
    arr.push([arr])
    expect(isJsonValue(arr)).toEqual(false)
  })
  it('validates shared references', () => {
    const shared = { a: 1 }
    expect(isJsonValue({ x: shared, y: [shared, shared] })).toEqual(true)
  })
  it('invalidates indirectly circular data', () => {
    const a: Record<string, unknown> = {}
    const b: Record<string, unknown> = { a }
    a.b = b
    expect(isJsonValue(a)).toEqual(false)
    expect(isJsonValue({ wrapper: [a] })).toEqual(false)
  })
  it('invalidates circular data through arrays and objects', () => {
    const arr: unknown[] = [1]
    arr.push({ nested: [arr] })
    expect(isJsonValue(arr)).toEqual(false)
  })
  it('invalidates long cycles', () => {
    const head: Record<string, unknown> = {}
    let current = head
    for (let i = 0; i < 1000; i++) {
      const next: Record<string, unknown> = {}
      current.next = next
      current = next
    }
    current.next = head
    expect(isJsonValue(head)).toEqual(false)
  })
  // Around and past the depth where the recursive check hands over to the
  // iterative one
  describe.each([1, 99, 100, 101, 102, 1000])('at depth %i', (depth) => {
    const chain = (leaf: unknown) => {
      const root: Record<string, unknown> = {}
      let current = root
      for (let i = 1; i < depth; i++) {
        const next: Record<string, unknown> = {}
        current.next = i % 2 === 0 ? [next] : next
        current = next
      }
      current.next = leaf
      return root
    }
    it('validates JSON', () => {
      expect(isJsonValue(chain(null))).toEqual(true)
      expect(isJsonValue(chain({ a: [1, 'b'] }))).toEqual(true)
    })
    it('invalidates non-JSON values', () => {
      expect(isJsonValue(chain(new Date()))).toEqual(false)
      expect(isJsonValue(chain([undefined]))).toEqual(false)
    })
    it('validates shared references', () => {
      const shared = { a: 1 }
      expect(isJsonValue(chain({ x: shared, y: [shared, shared] }))).toEqual(
        true,
      )
    })
    it('invalidates cycles back to the root', () => {
      const root = chain(null)
      let current = root
      while (current.next !== null) {
        const next = current.next as Record<string, unknown> | unknown[]
        current = (Array.isArray(next) ? next[0] : next) as Record<
          string,
          unknown
        >
      }
      current.next = root
      expect(isJsonValue(root)).toEqual(false)
    })
  })
  it('validates sparse arrays', () => {
    expect(isJsonValue([, 1])).toEqual(true)
  })
  it('invalidates deeply nested non-JSON values', () => {
    expect(isJsonValue({ a: [{ b: [undefined] }] })).toEqual(false)
    expect(isJsonValue({ a: [{ b: new Date() }] })).toEqual(false)
    expect(isJsonValue({ a: [{ b: () => 1 }] })).toEqual(false)
    expect(isJsonValue({ a: [{ b: Symbol() }] })).toEqual(false)
  })
})
