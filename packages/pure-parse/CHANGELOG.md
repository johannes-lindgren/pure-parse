# Changelog

## [1.1.0](https://github.com/johannes-lindgren/pure-parse/compare/pure-parse-v1.0.3...pure-parse-v1.1.0) (2026-12-14)


### Features

* add lazyParser and lazyGuard, which never throw on circular or deep data ([#200](https://github.com/johannes-lindgren/pure-parse/issues/200)) ([47692a8](https://github.com/johannes-lindgren/pure-parse/commit/47692a872ce413424ce26fa783c28ef0423cd74e))
* add nonEmptyArray parser, improve error propagation and path formatting ([#172](https://github.com/johannes-lindgren/pure-parse/issues/172)) ([9a02e53](https://github.com/johannes-lindgren/pure-parse/commit/9a02e53ed103334c33f0c09ac995c9cbb442cf15))


### Bug Fixes

* don't throw on input that shadows hasOwnProperty ([#187](https://github.com/johannes-lindgren/pure-parse/issues/187)) ([de65ac0](https://github.com/johannes-lindgren/pure-parse/commit/de65ac0ac1efca9504164311fd816a46d46e6e08))
* keep __proto__ keys in dictionary results ([#188](https://github.com/johannes-lindgren/pure-parse/issues/188)) ([bb01cd8](https://github.com/johannes-lindgren/pure-parse/commit/bb01cd85c968d8fbb8bf196841f72f07f4ca2a67))
* support deeply nested and circular data in isJsonValue ([#189](https://github.com/johannes-lindgren/pure-parse/issues/189)) ([5035abb](https://github.com/johannes-lindgren/pure-parse/commit/5035abb11216babb2723cbb940e70cc8cf2c4307))


### Performance Improvements

* speed up isJsonValue ([#194](https://github.com/johannes-lindgren/pure-parse/issues/194)) ([33edef1](https://github.com/johannes-lindgren/pure-parse/commit/33edef1615692ab69ceebc9d75885ef71260eba1))

## [1.0.3](https://github.com/johannes-lindgren/pure-parse/compare/pure-parse@1.0.2...pure-parse-v1.0.3) (2026-06-21)


### Bug Fixes

* consistent error messages ([#165](https://github.com/johannes-lindgren/pure-parse/issues/165)) ([e9e438e](https://github.com/johannes-lindgren/pure-parse/commit/e9e438e5eacec05698503ab957b5d87efd0ea853))
