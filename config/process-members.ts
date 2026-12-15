import { DataFactory } from "n3";
import { INGEST_MODE, REPLACE_VERSIONS } from "../cfg.ts";
import {
  executeDeleteResourcesQuery,
  executeInsertQuery,
} from "../lib/sparql-queries.ts";
import type { Member, MemberInfo } from "../lib/types.ts";
const { namedNode } = DataFactory;

export async function processMembers(
  members: Member[],
  info: MemberInfo,
) {
  console.log('Process members');
  if (!REPLACE_VERSIONS) {
    // Nothing is deleted, so every member can simply be inserted at once.
    await executeInsertQuery(members.flatMap((member) => member.quads));
    return;
  }

  const { versionOfPath } = info;
  if (versionOfPath === undefined) {
    throw new Error(
      `Consumer is configured to replace versions, but LDES feed did not contain versioning metadata (ldes:versionOfPath).`,
    );
  }

  // Only the last version of a resource within this batch has to be applied:
  // its delete removes the previous versions and older members are superseded.
  const lastVersionPerResource = new Map<string, Member>();
  for (const member of members) {
    const baseResourceUri = requireIsVersionOf(member);
    // Delete before set so the map preserves the order of last occurrences.
    lastVersionPerResource.delete(baseResourceUri);
    lastVersionPerResource.set(baseResourceUri, member);
  }

  const resources = Array.from(lastVersionPerResource.keys()).map((uri) =>
    namedNode(uri),
  );
  await executeDeleteResourcesQuery(
    resources,
    INGEST_MODE === "MATERIALIZE" ? undefined : versionOfPath,
  );

  await executeInsertQuery(
    Array.from(lastVersionPerResource.values()).flatMap(
      (member) => member.quads,
    ),
  );
}

function requireIsVersionOf(member: Member): string {
  if (!member.isVersionOf) {
    throw new Error(
      `Member ${JSON.stringify(member)} does not contain isVersionOf information, cannot proceed`,
    );
  }

  return member.isVersionOf;
}
