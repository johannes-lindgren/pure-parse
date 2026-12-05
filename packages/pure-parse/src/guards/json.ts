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
  if (typeof data !== 'object' || data === null) {
    return false
  }
  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) {
      // Skip holes in sparse arrays
      if (!(i in data)) {
        continue
      }
      const child: unknown = data[i]
      if (!isJsonPrimitive(child) && !isJsonValue(child)) {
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
    if (!isJsonPrimitive(child) && !isJsonValue(child)) {
      return false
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
