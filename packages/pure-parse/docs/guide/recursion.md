# Recursion

To define a self-referential validation function, use [lazyParser](../api/parsers/lazyParser.md) for parsers and [lazyGuard](../api/guards/lazyGuard.md) for guards. This is useful for validating recursive data structures like trees.

For example:

::: code-group

```ts [Parser]
import {
  lazyParser,
  type Parser,
  object,
  parseString,
  optional,
} from 'pure-parse'

type Person = {
  name: string
  father?: Person
  mother?: Person
}

const parsePerson: Parser<Person> = lazyParser(() =>
  object({
    name: parseString,
    father: optional(parsePerson),
    mother: optional(parsePerson),
  }),
)
```

```ts [Guard]
import {
  lazyGuard,
  type Guard,
  objectGuard,
  isString,
  optionalGuard,
} from 'pure-parse'

type Person = {
  name: string
  father?: Person
  mother?: Person
}

const isPerson: Guard<Person> = lazyGuard(() =>
  objectGuard({
    name: isString,
    father: optionalGuard(isPerson),
    mother: optionalGuard(isPerson),
  }),
)
```

:::

> [!NOTE]
> You must use explicit type annotations for recursive types. Type inference is not available in this case.

There are two tricks to note here:

1. `lazyParser` and `lazyGuard` ensure that the code works at runtime. Without `lazy`, `parsePerson` would not be defined on the `father` and `mother` properties, leading to a runtime error.
   > TS2448: Block-scoped variable \* used before its declaration.
   ```ts
   const parsePerson: Parser<Person> = object({
     name: parseString,
     // TS2448: Block-scoped variable parsePerson used before its declaration.
     father: optional(parsePerson),
     // TS2448: Block-scoped variable parsePerson used before its declaration.
     mother: optional(parsePerson),
   })
   ```
2. The explicit type annotation is due to TypeScript's inability to infer cyclical types:
   > TS7022: \* implicitly has type any because it does not have a type annotation and is referenced directly or indirectly in its own initializer.
   ```ts
   // TS7022 parsePerson implicitly has type any because it does not have a type annotation and is referenced directly or indirectly in its own initializer.
   const parsePerson = lazyParser(() =>
     object({
       name: parseString,
       father: optional(parsePerson),
       mother: optional(parsePerson),
     }),
   )
   ```

## Circular and Deeply Nested Data

Recursive parsers and guards call themselves once per level of nesting. When the data is nested deeper than the call stack allows, or is circular, `lazyParser` returns a failure and `lazyGuard` returns `false`, instead of throwing:

```ts
const person: Record<string, unknown> = { name: 'Alice' }
person.mother = person

parsePerson(person) // -> ParseFailure
isPerson(person) // -> false
```

How deep the data can be depends on the JavaScript engine and on the schema.

JavaScript engines don't report stack overflows with an error type of their own, so `lazyParser` and `lazyGuard` catch every error thrown inside the recursion, including one thrown by a custom parser or guard. Other parsers and guards don't catch errors.

> [!WARNING]
> [lazy](../api/common/lazy.md) also lets a validation function refer to itself, but it does not know whether it wraps a parser or a guard. It throws a `RangeError` on circular and deeply nested data. Use `lazyParser` and `lazyGuard` for recursion.
