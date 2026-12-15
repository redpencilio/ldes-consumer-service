---
ldes-consumer-service: major
---

Update `ldes-client` dependency to version [0.6.2](https://github.com/KNowledgeOnWebScale/ldes-client/releases/tag/v0.6.2):

State is now persisted as a levelDB store, instead of a JSON file. This improves both performance and memory usage of the consumer. There is, however, no migration path from the JSON file to the levelDB store, so consumers will need to re-ingest their feed.

Other improvements included in the update to version 0.6.2:
- Update to n3 version 2
- Experimental support for LDES 2.0 feeds
- Improved recovering from dropped TCP connections
- Improved recovery of LDES members upon error/crash.