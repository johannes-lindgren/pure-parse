import { Guard } from './Guard'
import { JsonValue } from '../common'

/**
 * Checks if the given data is a valid JSON value.
 * Only plain JSON values are allowed. For example, `Date`, `Map`, `Set`, and custom class instances are not valid JSON values.
 * @param data
 */
export const isJsonValue: Guard<JsonValue> = (data): data is JsonValue =>
  isJsonPrimitive(data) || isJsonComposite(data, 0)

/**
 * How deep the fast, recursive check goes before handing over to the
 * iterative one. Far deeper than real JSON data, and far below the call stack
 * limit (about 4,600 levels on Node).
 */
const maxRecursionDepth = 100

/**
 * Recursive, which is fast. Data deeper than `maxRecursionDepth`, which
 * includes circular data, is handed over to `isJsonCompositeIterative`.
 */
const isJsonComposite = (data: unknown, depth: number): boolean => {
  if (typeof data !== 'object' || data === null) {
    return false
  }
  if (depth === maxRecursionDepth) {
    return isJsonCompositeIterative(data)
  }
  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) {
      // Skip holes in sparse arrays
      if (!(i in data)) {
        continue
      }
      const child: unknown = data[i]
      if (!isJsonPrimitive(child) && !isJsonComposite(child, depth + 1)) {
        return false
      }
    }
    return true
  }
  if (Object.getPrototypeOf(data) !== Object.prototype) {
    return false
  }
  for (const key in data) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) {
      continue
    }
    const child: unknown = (data as Record<string, unknown>)[key]
    if (!isJsonPrimitive(child) && !isJsonComposite(child, depth + 1)) {
      return false
    }
  }
  return true
}

/**
 * Iterative, so that the depth of the data is not limited by the call stack.
 * Rejects circular data: any cycle in the data is reachable from here, so it
 * is found even if it passes through objects that the recursive check visited.
 */
const isJsonCompositeIterative = (data: object): boolean => {
  const stack: unknown[] = [data]
  // The objects on the path from `data` to the current value
  const ancestors = new Set<object>()
  while (stack.length > 0) {
    const value = stack.pop()
    if (value === leave) {
      ancestors.delete(stack.pop() as object)
      continue
    }
    if (typeof value !== 'object' || value === null) {
      return false
    }
    const isArray = Array.isArray(value)
    if (!isArray && Object.getPrototypeOf(value) !== Object.prototype) {
      return false
    }
    if (ancestors.has(value)) {
      // Circular reference
      return false
    }
    ancestors.add(value)
    stack.push(value, leave)
    if (isArray) {
      for (let i = 0; i < value.length; i++) {
        // Skip holes in sparse arrays
        if (!(i in value)) {
          continue
        }
        const child: unknown = value[i]
        if (!isJsonPrimitive(child)) {
          stack.push(child)
        }
      }
    } else {
      for (const key in value) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) {
          continue
        }
        const child: unknown = (value as Record<string, unknown>)[key]
        if (!isJsonPrimitive(child)) {
          stack.push(child)
        }
      }
    }
  }
  return true
}

const isJsonPrimitive = (
  data: unknown,
): data is null | boolean | number | string =>
  data === null ||
  typeof data === 'boolean' ||
  typeof data === 'number' ||
  typeof data === 'string'

/**
 * Marks the end of an object on the stack; the object is below it
 */
const leave = Symbol('leave')
