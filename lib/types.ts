import type { Client } from "ldes-client";
import type { Term } from "@rdfjs/types";

// ldes-client does not export its `Member` type from the package entry point,
// so derive it from the public `stream()` signature.
// eslint-disable-next-line n/no-unsupported-features/node-builtins
type StreamMember<T> = T extends ReadableStream<infer M> ? M : never;

export type Member = StreamMember<ReturnType<Client["stream"]>>;

export type MemberInfo = {
  versionOfPath?: Term;
  timestampPath?: Term;
};