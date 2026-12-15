# LDES Consumer Service

This service uses a consumer (based on  https://github.com/rdf-connect/ldes-client) to fetch new versions of resources (members) from an (time-based) LDES stream.
You can learn more about LDES at https://semiceu.github.io/LinkedDataEventStreams/.

By default the service will start polling when the LDES feed has been consumed. You can disable this by setting the `RUN_ONCE` ENV var to `true`. Consumer state can be saved in a json file under /data, make sure to enable this by setting `PERSIST_STATE` to true and mounting /data in a local volume if you want it to be persisted when recreating the container.

## Integrating the consumer service in a semantic.works project

Add the following snipped to your docker-compose.yml to include the consumer service:

```
consumer:
  image: redpencil/ldes-consumer
  volumes:
    - ./data/ldes-consumer:/data
```


## Configuration


### Environment variables

The service can be configured with the following environment variables:

| Environment variable | Default | Description |
|----------------------|---------|-------------|
| `INGEST_MODE` | `ALL` | How the LDES feed should be ingested. Valid options are `ALL` and `MATERIALIZE`. `ALL` will ingest all versioned members as-is and store them in the triplestore. `MATERIALIZE` will store the [materializations of the members](https://semiceu.github.io/LinkedDataEventStreams/#version-materializations). |
| `REPLACE_VERSIONS` | `true` | Whether to remove old versions of a resource when adding a new version or not. Cannot be `false` when `INGEST_MODE` is `MATERIALIZE`. This setting is not used when configuring a custom member processor. |
| `ORDERING_STRATEGY` | `ascending` | The strategy the ldes-client should use for fetching and emitting members. Possible values: `none`, `ascending`, `descending`. More info at https://github.com/rdf-connect/ldes-client?tab=readme-ov-file#fragment-fetcher |
| `EMIT_LAST_VERSION_ONLY` | `false` | Whether the ldes-client only emits members which are the latest version of their underlying resource. Note that this overrides the `ORDERING_STRATEGY` to `descending`, as it will always start emitting members starting from the last (most recent) page of the provided LDES feed. This works best if your LDES feed has a seperate endpoint which returns the most recent page, as well as page relations pointing to the previous page. |
| `PERSIST_STATE` | `false` | Whether to persist the state of the LDES client. The state is stored as a folder `/data/hostname($LDES_ENDPOINT_VIEW)-state`, make sure to mount the data folder to have access to store the state across container rebuilds! |
| `LDES_ENDPOINT_VIEW` | N/A (required) | The view of the LDES endpoint that will be ingested. If not set, the service will not start. |
| `LDES_POLLING_INTERVAL` | `60000` | Number of milliseconds before refetching uncacheable fragments |
| `LDES_REQUESTS_PER_MINUTE` | `0` (unlimited) | How many requests per minutes may be sent to the same host. This is optional, but any passed in value must be a positive number. |
| `LDES_INFO_REQUEST_TIMEOUT` | `60000` | Number of milliseconds to wait on the LDES info at startup of the stream. If the info is not received in time, the process will be terminated. |
| `LDES_ENDPOINT_HEADERS` | `{}` (no headers will be added) | Extra headers that will be added to the requests sent to the LDES endpoint. Recommended syntax:<pre>environment:<br>  LDES_ENDPOINT_HEADERS: ><br>    { "HEADER-NAME": "header-value" } # The leading whitespace is important!</pre> |
| `LDES_SANITIZE_CONTENTS_STRING` | N/A | Optional string to search for in fetched LDES pages and replace with LDES_SANITIZE_CONTENTS_REPLACEMENT. For example, allows the removal of invalid content from triples, which would otherwise cause the parser to throw an exception. |
| `LDES_SANITIZE_CONTENTS_REGEX` | N/A | Optional Regex to search for in fetched LDES pages and replace with LDES_SANITIZE_CONTENTS_REPLACEMENT (ignored if the string form is also passed). For example, allows the removal of invalid content from triples, which would otherwise cause the parser to throw an exception. While this is more flexible than passing a string, it can lead to high memory consumption. Note: special characters need to be escaped for both docker-compose and for node, so to search for `\u` it is necessary to pass `\\\\u` |
| `LDES_SANITIZE_CONTENTS_REPLACEMENT` | `""` | Optional string to replace sanitized strings with. |
| `SPARQL_ENDPOINT_HEADER_<key>` | N/A | A header key-value combination which should be send as part of the headers to the SPARQL endpoint. |
| `SPARQL_BATCH_SIZE` | `0` (disabled) | The amount of triples sent per query, used to work around triplestore query-length limitations. Value must be a non-negative integer. If set to 0, no batching will be applied. |
| `SPARQL_QUERY_DELAY_MS` | `100` | Amount of milliseconds to wait after sending a sparql query to the database. |
| `MEMBER_BATCH_SIZE` | `1` | The amount of members passed to `processMembers` at once. Value must be a positive integer. |
| `MEMBER_BATCH_DELAY_MS` | `0` | Amount of milliseconds to wait between processing two member batches. |
| `MEMBER_BATCH_TIMEOUT_MS` | `1000` | Amount of milliseconds to wait for a batch to fill before processing the members received so far. Prevents a partial batch from waiting indefinitely on a polling feed. Set to `0` to only flush a partial batch when the stream ends. |
| `SPARQL_AUTH_USER` | N/A | Optional value to provide a username to be used in a digest auth to be sent to the SPARQL endpoint. |
| `SPARQL_AUTH_PASSWORD` | N/A | Optional value to provide a password to be used in a digest auth to be sent to the SPARQL endpoint. |
| `BLANK_NODE_NAMESPACE` | `http://mu.semte.ch/blank#` | namespace to use for skolemizing blank nodes. |
| `RUN_ONCE` | `false` | Set to true to run the consumer only once, this disables polling. (useful when running the service as a Kubernetes CronJob).
| `MU_APPLICATION_GRAPH` | See [semantic.works default graph](https://github.com/mu-semtech/mu-javascript-template/blob/d3281b8dff24502919a75147f7737b83d4dd724f/Dockerfile#L8) | The graph where the data should be ingested. Note: this parameter is only used if `USE_SUDO_QUERIES` is `true` |
| `MU_SPARQL_ENDPOINT` | `http://database:8890/sparql` | SPARQL endpoint to connect to. |
| `USE_SUDO_QUERIES` | `true` | Whether or not to pass the `mu-auth-sudo` header when querying the SPARQL endpoint. |
| `LOG_SPARQL_ALL` | `false` | Log executed SPARQL queries |
| `DEBUG_AUTH_HEADERS` | `false` | Debugging of [mu-authorization](https://github.com/mu-semtech/mu-authorization) access-control related headers |
| `JWT_USE_JWT_AUTH` | `false` | Whether to use a JWT based access token authentication flow when fetching the feed. |
| `JWT_CLIENT_ID` | N/A | Required when JWT_USE_JWT_AUTH = true. The client ID coresponding to the JWK used. |
| `JWT_KEY_PATH` | `/data/jwk.json` | Where to find the JWK key file on disk. |
| `JWT_KEY_ALGORITHM` | `RS256` | The algorithm used to generate the JWK. |
| `JWT_TOKEN_URL` | N/A | Required when JWT_USE_JWT_AUTH = true. The URL to request the access token from. |
| `JWT_TOKEN_REQUEST_AUDIENCE` | N/A | Required when JWT_USE_JWT_AUTH = true. The audience to set in the JWT when requesting an access token. |
| `JWT_TOKEN_REQUEST_EXPIRY` | `10minutes` | The expiry of the signed JWT used to request the access token. Note: this is not the same as the expiry of the token itself. |
| `JWT_TOKEN_SCOPE` | N/A | Required when JWT_USE_JWT_AUTH = true. The scope of the access token being requested. |
| `JWT_CLIENT_ASSERTION_TYPE` | `urn:ietf:params:oauth:client-assertion-type:jwt-bearer` | The assertion type of the access token being requested. |

> [!WARNING]
> The following environment variables are **deprecated** and slated to be removed at a later time, but still supported:

| Environment variable | Default | Description |
|----------------------|---------|-------------|
| `RUNONCE` | `false` | Set to true to run the consumer only once (e.g. when running the service as a Kubernetes CronJob). Replaced with `RUN_ONCE` environment variable. |


> [!CAUTION]
> The following environment variables are **no longer supported**:

| Environment variable | Reason | Description |
|----------------------|--------|-------------|
| `LDES_DEREFERENCE_MEMBERS` | The underlying library does not make dereferencing optional. | Whether to dereference members, because the collection pages do not contain all information. |
| `LDES_STREAM` | The underlying library stores the LDES stream state in a file and we no longer store this info in the triplestore. | The uri which should be used as a subject to store the latest page and timestamp consumed in the database. |
| `LDES_TIMESTAMP_PATH` | Materialization and versioning support is provided by the underlying library, which expects to find this information attached to the LDES feed. | The predicate to be used to find the timestamp of an object. |
| `LDES_VERSION_OF_PATH` | Materialization and versioning support is provided by the underlying library, which expects to find this information attached to the LDES feed.| The predicate to be used to find the link to the non version object. |
| `LDES_ENDPOINT_HEADER_<key>` | Newer versions of Node.js do not support environment variables with dashes in their name. Stuff like `LDES_ENDPOINT_HEADER_X-API-KEY` is no longer supported. | A header key-value combination which should be send as part of the headers to the LDES endpoint. E.g. `LDES_ENDPOINT_HEADER_X-API-KEY: <api_key>`. |

### Crash recovery (pending members)

Before a member is inserted into the triplestore, the service writes it to a
pending file under `/data/<ldes-host>-pending/`, where `<ldes-host>` is the
host of `LDES_ENDPOINT_VIEW`. The file contains the member's quads in N-Quads
format plus a small metadata block: a few triples in a reserved named graph
(`http://services.semantic.works/ldes-consumer-service/pending#metadata`)
describing the member and the feed paths. Files are named with a timestamp
prefix, followed by a sequence number, a hash of the member id, and a random
UUID.

On startup, the service first replays all pending files in filename order and
only then starts consuming the LDES stream. Pending files are processed in
batches of `MEMBER_BATCH_SIZE`. A pending file is removed after its whole batch
has been inserted successfully. If the service crashes, is stopped, or loses
power during an insert, the files of the unfinished batch remain and are retried
on the next startup.

This gives at-least-once delivery to the triplestore. Replays are idempotent:
blank nodes are skolemized before the pending file is written, and inserts use
set semantics. Because a batch may be replayed as a whole, all members in it can
be re-inserted, and their deletes repeated.

> [!IMPORTANT]
> The pending directory lives under `/data`, so mount `/data` as a persistent
> volume if you want recovery to survive container recreation.

If a pending member keeps failing (for example because the data is invalid),
the service exits and retries it on the next startup. Fix or remove the
offending `.nq` file manually to unblock the service.

### Custom member processing

Aside from using the default member processor, you can also provide a custom `processMembers` function.
This can be useful if you want to process/enrich (certain) members in a more fine-tuned way.

To provide a custom `processMembers` function, you'll need to mount your own `config` directory to override the built-in one (`config/process-members.ts`).

The `processMembers` function has the following signature:
```ts
async function processMembers(
  members: Member[],
  info: { versionOfPath?: Term; timestampPath?: Term },
): Promise<unknown>
```

The amount of members passed at once is controlled by `MEMBER_BATCH_SIZE`. A batch
can be smaller than that when `MEMBER_BATCH_TIMEOUT_MS` elapses or when the stream
ends. The write-ahead recovery system calls `processMembers` again for pending
members on startup, so your implementation must be idempotent. Blank nodes are
already skolemized before `processMembers` is called, so the quads in `members`
do not contain blank nodes.
