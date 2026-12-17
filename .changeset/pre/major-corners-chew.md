---
ldes-consumer-service: minor
---

Add `EMIT_LAST_VERSION_ONLY` setting: whether the ldes-client only emits members which are the latest version of their underlying resource. Note that this overrides the `ORDERING_STRATEGY` to `descending`, as it will always start emitting members starting from the last (most recent) page of the provided LDES feed. (Default: `false`)
