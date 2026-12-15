# Migrating from v0.13.0

Guide to upgrade `ldes-consumer-service` from **v0.13.0** to the current version.

The upgrade contains many **breaking changes**. Most importantly, the consumer
state cannot be migrated: every deployment will need to re-ingest its feed once.

## Upgrade checklist

- [ ] Replace `RUNONCE` with `RUN_ONCE`.
- [ ] Remove `LDES_VERSION_OF_PATH` / `LDES_TIMESTAMP_PATH`; make sure your LDES feed declares
      `ldes:versionOfPath` and `ldes:timestampPath`. With `ldes: https://w3id.org/ldes#`.
- [ ] Set `ALLOW_MU_AUTH_SUDO=true` if you keep `USE_SUDO_QUERIES=true` (the default).
- [ ] Optionally set `MEMBER_BATCH_SIZE` (e.g. `50`), `SPARQL_QUERY_DELAY_MS`, `ORDERING_STRATEGY` and
   `EMIT_LAST_VERSION_ONLY`.
- [ ] Check `ORDERING_STRATEGY`; the new default is `ascending`.
- [ ] Mount `/data` as a persistent volume (state and pending member files live there).
- [ ] If you had a custom `config/` member processor, port it from `processMember` to `processMembers`.
- [ ] Delete the old `<host>-state.json` state file and re-ingest the configured feed.

## Breaking changes

### Deprecated variables removed

`LDES_VERSION_OF_PATH` and `LDES_TIMESTAMP_PATH` are **no longer read**. The `ldes-client` now
takes `versionOfPath` and `timestampPath` from the LDES feed description
(`https://w3id.org/ldes#versionOfPath` and `https://w3id.org/ldes#timestampPath`).

If the feed does not declare both paths, the service **exits with an error** at startup.

`RUNONCE` is also gone. Only `RUN_ONCE` is read now, so a deployment that relied on `RUNONCE: true`
will silently start polling after the upgrade.

### State file becomes a levelDB folder (`ldes-client` 0.6.2)

`ldes-client` was updated from `0.2.4` to `0.6.2`. State is no longer a JSON file, it is a
`levelDB` store in a folder:

| v0.13.0 | current |
|---------|---------|
| `/data/<host>-state.json` (file) | `/data/<host>-state/` (folder) |

There is **no migration path** from the JSON file to the levelDB store. On the first start the
service finds no state and starts from the beginning of the feed.

Other changes that come with `ldes-client` 0.6.2:

- Experimental LDES 2.0 support.
- better recovery from dropped TCP connections and interrupted page transfers.
- A member only counts as emitted once your code **read** it from the stream, so stopping the
  service no longer loses the buffered members and does not emit them twice.
- The client saves its state while it runs and on shutdown instead of only on `beforeExit`, so a
  hard kill (SIGKILL, OOM, power loss) loses much less progress.

### `REPLACE_VERSIONS` behaves differently

In v0.13.0 `REPLACE_VERSIONS` was passed to the `ldes-client` as `lastVersionOnly`, which both
suppressed older versions in the stream and triggered the delete-then-insert.

Now the two concerns are separate:

- `REPLACE_VERSIONS` (default `true`) only controls **deleting** older data in the default member
  processor: for every affected resource, all its quads (or, in `ALL` mode, all quads of every
  version linked through `versionOfPath`) are deleted before the batch is inserted.
- `EMIT_LAST_VERSION_ONLY` (default `false`) controls whether the client only **emits** the latest
  version of each resource.

Practical consequences:

- If you relied on `REPLACE_VERSIONS=true` to also skip old versions, set
  `EMIT_LAST_VERSION_ONLY=true` as well.
- `REPLACE_VERSIONS=false` is **invalid** when `INGEST_MODE=MATERIALIZE`; the service refuses to
  start. Materializing without replacing versions is no longer supported.
- With replacements enabled, a batch only keeps the **last** member per resource: older versions in
  the same batch are not inserted at all, because the last version's delete already supersedes
  them. This makes `MEMBER_BATCH_SIZE > 1` safe.
- `REPLACE_VERSIONS` is not used at all when you provide a custom `processMembers` function.

### non-sudo queries

- **Sudo now requires `ALLOW_MU_AUTH_SUDO=true`** in the environment.
- With `USE_SUDO_QUERIES=false` the queries are sent without `mu-auth-sudo`, and
  `MU_APPLICATION_GRAPH` is **ignored**.

### Ordering strategy

`ldes-client` 0.6.2 accepts an emission ordering as second argument to `replicateLDES`. It is
configured with `ORDERING_STRATEGY` (`none`, `ascending`, `descending`) and defaults to
**`ascending`**, whereas v0.13.0 used the client default (unordered).

- `ascending` is the safe choice for versioned feeds consumed with `REPLACE_VERSIONS=true`: the
  newest version of a resource arrives last, so it is the one that survives.
- `descending` (or `EMIT_LAST_VERSION_ONLY=true`, which forces `descending`) means the newest
  version arrives first. Combined with `REPLACE_VERSIONS=true` this can leave an older version in
  the triplestore, so prefer `EMIT_LAST_VERSION_ONLY` rather than raw `descending`.
- `none` gives the old, unordered behaviour.
- `EMIT_LAST_VERSION_ONLY=true` works best when your LDES has an endpoint returning the most recent
  page, with page relations pointing to the previous page.

## New features

### Batch processing of members

Members are no longer processed one by one. The stream is grouped and handed to a processor in
batches:

| Variable | Default | Meaning |
|----------|---------|---------|
| `MEMBER_BATCH_SIZE` | `1` | Members passed to `processMembers` at once (must be >= 1). |
| `MEMBER_BATCH_DELAY_MS` | `0` | Delay between two batches. |
| `MEMBER_BATCH_TIMEOUT_MS` | `1000` | Flush a partial batch after this idle time (useful on polling feeds). `0` flushes only at stream end. |

The default `MEMBER_BATCH_SIZE` of `1` preserves the old one-member-at-a-time behaviour. Increasing
it reduces the number of SPARQL round trips considerably, because the default processor inserts a
whole batch in a single `INSERT DATA` query.

The default processor (`config/process-members.ts`) now:

1. inserts the entire batch at once when `REPLACE_VERSIONS=false`;
2. otherwise deletes all affected resources in a **single** `VALUES`-based query, then inserts the
   last version of each resource in the batch.

### Custom `processMembers`

`processMember` (singular) is **no longer supported**. To customise ingestion, mount your own
`config/process-members.ts` exporting `processMembers`:

```ts
async function processMembers(
  members: Member[],
  info: { versionOfPath?: Term; timestampPath?: Term },
): Promise<unknown>
```

Notes:

- Blank nodes are already skolemized before the call, so `members[].quads` contain no blank nodes.
- `REPLACE_VERSIONS` is not applied for you; implement any replacement logic yourself.

### Recovery system (pending members)

A write-ahead log now protects against losing members between the LDES stream and the triplestore.
Before a member is inserted, it is written as an `.nq` file (quads plus metadata in a reserved
named graph) to `/data/<ldes-host>-pending/`.

- On startup, all pending files are replayed in filename order, in batches of `MEMBER_BATCH_SIZE`,
  before the LDES stream starts.
- Pending files are removed only after their whole batch has been inserted successfully.
- A corrupt or permanently failing pending file blocks startup until it is fixed or removed.
- Writes are atomic (temp file + fsync + rename), so a crash never leaves a half-written file.

Because this directory also lives in `/data`, mount `/data` persistently. Also note that replayed
members may already be inserted.

### `SPARQL_QUERY_DELAY_MS`

Every SPARQL query is now followed by a delay, `SPARQL_QUERY_DELAY_MS` (default `100` ms), to avoid
overloading the triplestore.
