
## 1.0.0-beta.0

### Major Changes

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Update `ldes-client` dependency to version [0.6.2](https://github.com/KNowledgeOnWebScale/ldes-client/releases/tag/v0.6.2):
  
  State is now persisted as a levelDB store, instead of a JSON file. This improves both performance and memory usage of the consumer. There is, however, no migration path from the JSON file to the levelDB store, so consumers will need to re-ingest their feed.
  
  Other improvements included in the update to version 0.6.2:
  - Update to n3 version 2
  - Experimental support for LDES 2.0 feeds
  - Improved recovering from dropped TCP connections
  - Improved recovery of LDES members upon error/crash.

- [#68](https://github.com/redpencilio/ldes-consumer-service/pull/68) [`61fbdd3`](https://github.com/redpencilio/ldes-consumer-service/commit/61fbdd35a85e48fff591d6ccff64b91c7746ca70) Thanks [@elpoelma](https://github.com/elpoelma)! - Add support for batch processing members.
  Note: the `processMember` function is no longer supported.
  Use `processMembers` instead (which receives an array of member objects).

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Drop support for the `LDES_VERSION_OF_PATH` and `LDES_TIMESTAMP_PATH`. The ldes-client infers these values from your configured ldes feed.

- [#69](https://github.com/redpencilio/ldes-consumer-service/pull/69) [`1994873`](https://github.com/redpencilio/ldes-consumer-service/commit/199487395db7ed78efe6eaa9df9e50c89a59f7e6) Thanks [@elpoelma](https://github.com/elpoelma)! - Drop support for `RUNONCE`, use `RUN_ONCE` instead

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Adjust behaviour of `REPLACE_VERSIONS`. `REPLACE_VERSIONS` cannot be `false` when `INGEST_MODE` is `MATERIALIZE`

### Minor Changes

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Add support for providing custom `processMembers` function in mounted config file

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Update to node version 26

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Add support for disabling the use of SUDO queries.
  Usage of SUDO queries can be controlled through the `USE_SUDO_QUERIES` setting. (Default: `true`)

- [#67](https://github.com/redpencilio/ldes-consumer-service/pull/67) [`c8ed578`](https://github.com/redpencilio/ldes-consumer-service/commit/c8ed57819962605dd564ed07be0c452335aaf841) Thanks [@elpoelma](https://github.com/elpoelma)! - Add write-ahead recovery system which persists pending members to `.nq` files under `/data/<ldes-host>-pending/` folder

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Add `ORDERING_STRATEGY` setting: the strategy the ldes-client should use for fetching and emitting members. Possible values: `none`, `ascending`, `descending`. (Default: `ascending`)

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Introduce `SPARQL_QUERY_DELAY_MS` setting: amount of milliseconds to wait after sending a sparql query to the database. (Default: `100`)

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Add `EMIT_LAST_VERSION_ONLY` setting: whether the ldes-client only emits members which are the latest version of their underlying resource. Note that this overrides the `ORDERING_STRATEGY` to `descending`, as it will always start emitting members starting from the last (most recent) page of the provided LDES feed. (Default: `false`)

### Patch Changes

- [`24f5830`](https://github.com/redpencilio/ldes-consumer-service/commit/24f5830d68fa5db04765abc3489fd7e89f66d469) Thanks [@elpoelma](https://github.com/elpoelma)! - Fix: resolve `LOG_LEVEL` correctly

## 0.13.0 (2026-10-01)

#### 🚀 Enhancement
* [#50](https://github.com/redpencilio/ldes-consumer-service/pull/50) Add mechanism to handle an access token from a JWT access flow ([@piemonkey](https://github.com/piemonkey))
* [#49](https://github.com/redpencilio/ldes-consumer-service/pull/49) Add overridden fetch to sanitize feed contents ([@piemonkey](https://github.com/piemonkey))

#### 🏠 Internal
* [#56](https://github.com/redpencilio/ldes-consumer-service/pull/56) Fix typescript types ([@elpoelma](https://github.com/elpoelma))
* [#55](https://github.com/redpencilio/ldes-consumer-service/pull/55) Internal/modernize tooling ([@elpoelma](https://github.com/elpoelma))

#### ⚠️  Deprecation
* [#52](https://github.com/redpencilio/ldes-consumer-service/pull/52) Deprecate `LDES_VERSION_OF_PATH` and `LDES_TIMESTAMP_PATH` options ([@elpoelma](https://github.com/elpoelma))

#### Committers: 2
- Elena Poelman ([@elpoelma](https://github.com/elpoelma))
- [@piemonkey](https://github.com/piemonkey)


## 0.12.2 (2025-09-23)
#### :bug: Bug Fix
* Retry on failed request by bumping ldes-client to v2.0.4

## 0.12.1 (2025-09-19)
#### :bug: Bug Fix
* Exit service on error event of the LDES client

## 0.12.0 (2025-09-05)
#### :boom: Breaking Change
* Upgrade of ldes-client to v2.0.1. State file persisted in `/data` is not backwards compatible.

## 0.11.0 (2025-09-04)
#### :rocket: Enhancement
* Timeout on description event during LDES stream init

## 0.10.0 (2025-08-22)
#### :boom: Breaking Change
* Exit service on error

#### :rocket: Enhancement
* Bump ldes-client to 0.1.8
* Bump semtech/mu-javascript-template to 1.9.1
* Wait for database to be up before starting LDES feed consumption
* Write state on exit of the service
* Write state on succesful run

## 0.9.1 (2025-05-05)
#### :rocket: Enhancement
* [#48](https://github.com/redpencilio/ldes-consumer-service/pull/48) bumps the client to 0.1.7 ([@nvdk](https://github.com/nvdk))

## 0.9.0 (2025-03-13)
#### :boom: Breaking Change
* [#45](https://github.com/redpencilio/ldes-consumer-service/pull/45) Use rdf-connect/ldes-client

## 0.8.0-rc1 (2023-08-29)

#### :boom: Breaking Change
* [#36](https://github.com/redpencilio/ldes-consumer-service/pull/36) Feature/better processing ([@nvdk](https://github.com/nvdk))

#### :rocket: Enhancement
* [#36](https://github.com/redpencilio/ldes-consumer-service/pull/36) Feature/better processing ([@nvdk](https://github.com/nvdk))

#### :bug: Bug Fix
* [#39](https://github.com/redpencilio/ldes-consumer-service/pull/39) Feature/better processing correction version handling ([@cecemel](https://github.com/cecemel))
* [#40](https://github.com/redpencilio/ldes-consumer-service/pull/40) Ensure when fetching latest timestamp, the query sorts results ([@cecemel](https://github.com/cecemel))

#### Committers: 2
- Niels V ([@nvdk](https://github.com/nvdk))
- [@cecemel](https://github.com/cecemel)

## 0.7.1 (2023-07-28)

#### :rocket: Enhancement
* [#32](https://github.com/redpencilio/ldes-consumer-service/pull/32)  provide options to configure ldes client  ([@nvdk](https://github.com/nvdk))

#### Committers: 2
- Niels V ([@nvdk](https://github.com/nvdk))
- [@gauquiebart](https://github.com/gauquiebart)


## 0.7.0 (2023-02-10)

#### :rocket: Enhancement
* [#26](https://github.com/redpencilio/ldes-consumer-service/pull/26) batched queries ([@MikiDi](https://github.com/MikiDi))
* [#29](https://github.com/redpencilio/ldes-consumer-service/pull/29) update running state, regardless of success or fail ([@MikiDi](https://github.com/MikiDi))
* [#27](https://github.com/redpencilio/ldes-consumer-service/pull/27) improved string-formatting of sparql queries for cleaner log output ([@MikiDi](https://github.com/MikiDi))
* [#25](https://github.com/redpencilio/ldes-consumer-service/pull/25) Add option to run only once ([@MPParsley](https://github.com/MPParsley))

#### :bug: Bug Fix
* [#23](https://github.com/redpencilio/ldes-consumer-service/pull/23) blank nodes skolemization now works with immutable quads ([@MikiDi](https://github.com/MikiDi))

#### :house: Internal
* [#30](https://github.com/redpencilio/ldes-consumer-service/pull/30) Fix linting and ignore or fix ts errors ([@elpoelma](https://github.com/elpoelma))
* [#28](https://github.com/redpencilio/ldes-consumer-service/pull/28) State update improvements ([@MikiDi](https://github.com/MikiDi))
* [#24](https://github.com/redpencilio/ldes-consumer-service/pull/24) use recommended rdfjs types ([@MikiDi](https://github.com/MikiDi))

#### Committers: 3
- Elena Poelman ([@elpoelma](https://github.com/elpoelma))
- Maarten Segers ([@MPParsley](https://github.com/MPParsley))
- Michaël Dierick ([@MikiDi](https://github.com/MikiDi))

## 0.6.0 (2023-01-12)

#### :rocket: Enhancement
* [#7](https://github.com/redpencilio/ldes-consumer-service/pull/7) provide support for sparql endpoint authentication ([@nvdk](https://github.com/nvdk))
* [#19](https://github.com/redpencilio/ldes-consumer-service/pull/19) Filter duplicate triples ([@MPParsley](https://github.com/MPParsley))
* [#14](https://github.com/redpencilio/ldes-consumer-service/pull/14) make version_of and timestamp path configurable and check timestamp ([@nvdk](https://github.com/nvdk))

#### :bug: Bug Fix
* [#21](https://github.com/redpencilio/ldes-consumer-service/pull/21) Fix copy-paste typo in config for timestamp path ([@MikiDi](https://github.com/MikiDi))

#### :house: Internal
* [#22](https://github.com/redpencilio/ldes-consumer-service/pull/22) Fix doc on default graph ([@MikiDi](https://github.com/MikiDi))

#### Committers: 3
- Maarten Segers ([@MPParsley](https://github.com/MPParsley))
- Michaël Dierick ([@MikiDi](https://github.com/MikiDi))
- Niels V ([@nvdk](https://github.com/nvdk))

## 0.5.0 (2022-10-04)

#### :rocket: Enhancement
* [#12](https://github.com/redpencilio/ldes-consumer-service/pull/12) Add initial support for custom SPARQL headers ([@elpoelma](https://github.com/elpoelma))

#### Committers: 1
- Elena Poelman ([@elpoelma](https://github.com/elpoelma))

## 0.4.0 (2022-09-28)

#### :rocket: Enhancement
* [#11](https://github.com/redpencilio/ldes-consumer-service/pull/11) Feature: better state representation ([@elpoelma](https://github.com/elpoelma))

#### :house: Internal
* [#10](https://github.com/redpencilio/ldes-consumer-service/pull/10) Set up feature builds ([@elpoelma](https://github.com/elpoelma))

#### Committers: 1
- Elena Poelman ([@elpoelma](https://github.com/elpoelma))

## 0.3.0 (2022-09-19)

#### :rocket: Enhancement
* [#9](https://github.com/redpencilio/ldes-consumer-service/pull/9) Include custom header support ([@elpoelma](https://github.com/elpoelma))

#### :bug: Bug Fix
* [#6](https://github.com/redpencilio/ldes-consumer-service/pull/6) change default cron pattern to run every minute ([@nvdk](https://github.com/nvdk))

#### Committers: 2
- Elena Poelman ([@elpoelma](https://github.com/elpoelma))
- Niels V ([@nvdk](https://github.com/nvdk))

## 0.2.3 (2022-09-09)

#### :bug: Bug Fix
* [#8](https://github.com/redpencilio/ldes-consumer-service/pull/8) Update consumer library ([@elpoelma](https://github.com/elpoelma))

#### Committers: 1
- Elena Poelman ([@elpoelma](https://github.com/elpoelma))

## 0.2.2 (2022-08-09)

#### :bug: Bug Fix
* [#5](https://github.com/redpencilio/ldes-consumer-service/pull/5) add error handling to callback function ([@elpoelma](https://github.com/elpoelma))

#### Committers: 1
- Elena Poelman ([@elpoelma](https://github.com/elpoelma))

## 0.2.1 (2022-08-08)

## 0.2.0 (2022-08-05)

#### :rocket: Enhancement
* [#3](https://github.com/redpencilio/ldes-consumer-service/pull/3) Introduction of seperate Consumer class and change in the polling strategy ([@elpoelma](https://github.com/elpoelma))

#### Committers: 1
- Elena Poelman ([@elpoelma](https://github.com/elpoelma))

