# Migrating from `lblod/ldes-client`

Guide to replace the old [`lblod/ldes-client`](https://github.com/lblod/ldes-client) service with
this `ldes-consumer-service`.

These are two different services, not two versions of one: there is no shared configuration, no
shared state and no shared extension API. Expect to rewrite your deployment configuration and,
if you customised it, your `processPage` logic.

## Upgrade checklist

- [ ] Set `LDES_ENDPOINT_VIEW` to the LDES **view** URL (not the first page URL).
- [ ] Set `MU_APPLICATION_GRAPH` to the old `TARGET_GRAPH` value.
- [ ] Set `ALLOW_MU_AUTH_SUDO=true` if you keep sudo queries (default).
- [ ] Mount `/data` as a persistent volume and enable `PERSIST_STATE=true`.
- [ ] Make sure the feed declares `ldes:versionOfPath` and `ldes:timestampPath`.
- [ ] Decide between `INGEST_MODE=ALL` and `INGEST_MODE=MATERIALIZE`.
- [ ] Replace the old cron setup with either continuous polling or `RUN_ONCE=true`.
- [ ] Port `config/processPage.ts` and `config/handleStreamEnd.ts` to `config/process-members.ts`.
- [ ] Clean up the old `STATUS_GRAPH` state and the `WORKING_GRAPH`/`BATCH_GRAPH` leftovers.
- [ ] Expect one full re-ingest of the feed.

## Configuration mapping

| `lblod/ldes-client` | `ldes-consumer-service` | Notes |
|---------------------|-------------------------|-------|
| `FIRST_PAGE` | `LDES_ENDPOINT_VIEW` | Must be the LDES **view**. |
| `LDES_BASE` | `LDES_ENDPOINT_VIEW` | The client reads the feed description from the view. |
| `TARGET_GRAPH` | `MU_APPLICATION_GRAPH` | Default changes from `http://mu.semte.ch/graphs/public` to the template default (`http://mu.semte.ch/application`). Only used with `USE_SUDO_QUERIES=true`. |
| `EXTRA_HEADERS` | `LDES_ENDPOINT_HEADERS` | Same JSON object format. |
| `VERSION_PREDICATE` | *(removed)* | Read from the feed metadata (`ldes:versionOfPath`). |
| `TIME_PREDICATE` | *(removed)* | Read from the feed metadata (`ldes:timestampPath`). |
| `NEXT_PAGE_RELATIONSHIP_RDF_TYPE` | *(removed)* | Standard TREE relations are followed automatically. |
| `CRON_PATTERN` | `LDES_POLLING_INTERVAL` / `RUN_ONCE` | Default is continuous polling; use `RUN_ONCE=true` if you only want to run the consumer once. |
| `RUN_AT_STARTUP` | *(removed)* | The consumer always starts immediately. |
| `BATCH_SIZE` | `MEMBER_BATCH_SIZE` | Old default `1000`, new default `1`; also check-out `MEMBER_BATCH_DELAY_MS`, `MEMBER_BATCH_TIMEOUT_MS`. |
| `STATUS_GRAPH` | `PERSIST_STATE` + `/data` | State moved from the triplestore to a levelDB folder under `/data`. |
| `WORKING_GRAPH` | *(removed)* | No temporary graphs anymore. |
| `BATCH_GRAPH` | *(removed)* | Members are batched in memory. |
| `RANDOMIZE_GRAPHS` | *(removed)* | No temporary graphs anymore. |
| `DIRECT_DATABASE_CONNECTION` | `MU_SPARQL_ENDPOINT` | The endpoint the template points to. |
| `GRAPH_STORE_URL` | *(removed)* | Data is written with SPARQL `INSERT DATA`. |
| `LOG_LEVEL` | `LOG_LEVEL` | Same meaning. |

## Breaking changes and behavioural differences

### One feed per service instance

The old service consumed multiple feeds from one container using `config/config.ts`. The new
service consumes **one** `LDES_ENDPOINT_VIEW` per instance. Run one container per feed.

### Graph and sudo behaviour

- The old service wrote to `TARGET_GRAPH` (`http://mu.semte.ch/graphs/public` by default). The new
  service writes to `MU_APPLICATION_GRAPH` (template default `http://mu.semte.ch/application`), only when `USE_SUDO_QUERIES=true`.
- Sudo is now the default and requires `ALLOW_MU_AUTH_SUDO=true` in the environment (the
  `mu-javascript-template` only sets `mu-auth-sudo` when that flag is set).
- `DIRECT_DATABASE_CONNECTION` / `GRAPH_STORE_URL` are gone; everything goes through
  `MU_SPARQL_ENDPOINT`.

### State moved from the triplestore to disk

The old service kept its position in `STATUS_GRAPH` as an `ext:LDESClientState` resource with a
JSON `ext:LDESState` literal. The new
service uses the `ldes-client` levelDB state under `/data/<host>-state/` and a pending-member
write-ahead log under `/data/<host>-pending/`.

There is **no migration path** from the old state to the new one. On first start the new service
re-ingests the feed from the beginning.

Clean up after the old service:

- Remove the old `ext:LDESClientState` resources from `STATUS_GRAPH` (and drop the status graph if
  it was only used for this).
- Drop `WORKING_GRAPH` and `BATCH_GRAPH` if they still contain data (the old service cleared the
  working graph, not the batch graph).
- Remove the old `config/config.ts`, `config/processPage.ts` and `config/handleStreamEnd.ts` from
  the mounted config directory.

### Scheduling: polling or `RUN_ONCE`

The old service ran a cron job inside the container (`CRON_PATTERN`, default every 5 seconds) and
also served an HTTP status endpoint (`/`). The new service has no internal cron and no status
endpoint:

- Default: it polls continuously (`LDES_POLLING_INTERVAL`, default `60000` ms) and stays running.
- Single runs: set `RUN_ONCE=true`
- `RUN_AT_STARTUP` is gone; the service always starts processing immediately.

### Ingest mode and what gets stored

The old default `processPage` deleted all triples with the versioned resource IRI as subject from
`TARGET_GRAPH`, then inserted the member triples with that IRI as subject, skipping the version
and timestamp predicates. In other words, it stored materialized resources.

The new service has two modes (`INGEST_MODE`):

- `ALL` (default): stores every versioned member as-is, including its `isVersionOf` and timestamp
  quads. With `REPLACE_VERSIONS=true` (default) previous versions are removed when a new version
  arrives, so you end up with one stored version per resource, but the version link and timestamp
  remain in the graph.
- `MATERIALIZE`: stores the version materialization (subject rewritten to the resource IRI, version
  link removed), which most closely matches the old default behaviour. Note that the timestamp
  predicate is not filtered out.

Also note:

- `REPLACE_VERSIONS=false` is invalid with `INGEST_MODE=MATERIALIZE`.
- `REPLACE_VERSIONS` controls only deletion; whether old versions are emitted at all is controlled
  by `EMIT_LAST_VERSION_ONLY` (default `false`, old `lastVersionOnly` was not configurable).
- Members are now emitted in `ORDERING_STRATEGY` order (`ascending` by default), not page order.
- `SPARQL_QUERY_DELAY_MS` (default `100`) adds a delay after every SPARQL query.
- `SPARQL_BATCH_SIZE` batches triples within a query; `MEMBER_BATCH_SIZE` batches members passed
  to the processor (old `BATCH_SIZE` default was `1000`, new default is `1`).

### Custom logic: `processPage` and `handleStreamEnd` are gone

The old extension API worked on graphs in Virtuoso: `processPage()` ran a SPARQL query against
`BATCH_GRAPH` to merge members into `TARGET_GRAPH`. The new extension point is a JavaScript
function `processMembers(members, info)` in a mounted `config/process-members.ts`, receiving the
batch of members as RDF/JS objects:

```ts
async function processMembers(
  members: Member[],
  info: { versionOfPath?: Term; timestampPath?: Term },
): Promise<unknown>
```

Porting notes:

- `members` is an array; each member has `id`, `quads`, `isVersionOf`, `timestamp`, `type`.
- Blank nodes are already skolemized; quads contain no blank nodes.
- You can use the helpers in `../lib/sparql-queries.ts` (`executeInsertQuery`,
  `executeDeleteResourcesQuery`, ...) to send sparql queries.
- `REPLACE_VERSIONS` and `INGEST_MODE` are not applied automatically for custom processors.
- `handleStreamEnd` has no equivalent.
