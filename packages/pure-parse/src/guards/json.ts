import { Guard } from './Guard'
import { JsonValue } from '../common'

/**
 * Checks if the given data is a valid JSON value.
 * Only plain JSON values are allowed. For example, `Date`, `Map`, `Set`, and custom class instances are not valid JSON values.
 * @param data
 */
export const isJsonValue: Guard<JsonValue> = (data): data is JsonValue => {
  if (isJsonPrimitive(data)) {
    return true
  }
  // Iterative, so that the depth of the data is not limited by the call stack
  const stack: unknown[] = [data]
  // The objects on the path from the root to the current value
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
