import fs from "fs/promises";
import path from "path";
import { createHash, randomUUID } from "crypto";
import type * as RDF from "@rdfjs/types";
import { DataFactory, Parser, Writer } from "n3";

import { WAL } from "./namespaces.ts";
import { getLoggerFor } from "./logger.ts";
import type { Member, MemberInfo } from "./types.ts";

const { blankNode, defaultGraph, literal, namedNode, quad, variable } =
  DataFactory;

const logger = getLoggerFor("pending-members");

const METADATA_GRAPH = WAL("metadata");
const METADATA_SUBJECT = WAL("entry");

export type PendingMemberProcessor = (
  member: Member,
  info: MemberInfo,
) => Promise<unknown>;

type SerializedTerm = {
  termType: RDF.Term["termType"];
  value: string;
  datatype?: string;
  language?: string;
};

type SerializedOrderValue =
  | { type: "string"; value: string }
  | { type: "number"; value: number }
  | { type: "date"; value: string }
  | { type: "numeric"; value: string };

type SerializedMemberMetadata = {
  id: SerializedTerm;
  isVersionOf?: string;
  timestamp?: SerializedOrderValue;
  order?: SerializedOrderValue;
  sequence?: SerializedOrderValue;
  type?: SerializedTerm;
  created?: string;
  transactionFinalized?: boolean;
};

type SerializedInfo = {
  versionOfPath?: SerializedTerm;
  timestampPath?: SerializedTerm;
};

export class PendingMemberStore {
  readonly dir: string;
  private pendingSequence = 0;

  private constructor(dir: string) {
    this.dir = dir;
  }

  static async create(dir: string): Promise<PendingMemberStore> {
    const store = new PendingMemberStore(dir);
    await ensureDirectory(dir);

    return store;
  }

  async write(member: Member, info: MemberInfo): Promise<string> {
    const fileName = this.createFileName(member);
    const content = serializePendingMember(member, info);

    return this.writeFileAtomically(fileName, content);
  }

  async remove(filePath: string): Promise<void> {
    try {
      await fs.unlink(filePath);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") {
        logger.debug(`Pending member file ${filePath} was already removed`);
        return;
      }
      throw e;
    }

    await this.fsyncDirectory();
  }

  async list(): Promise<string[]> {
    return listPendingMembers(this.dir);
  }

  async read(filePath: string): Promise<{ member: Member; info: MemberInfo }> {
    return readPendingMember(filePath);
  }

  async drain(processor: PendingMemberProcessor): Promise<void> {
    const files = await this.list();
    if (files.length === 0) {
      logger.info("No pending members to process");
      return;
    }

    logger.info(
      `Found ${files.length} pending member file(s), processing in order`,
    );

    for (const filePath of files) {
      const { member, info } = await this.read(filePath);
      logger.info(
        `Processing pending member ${member.id.value} from ${path.basename(filePath)}`,
      );

      await processor(member, info);
      await this.remove(filePath);

      logger.info(`Processed pending member file ${path.basename(filePath)}`);
    }

    logger.info("Finished processing pending members");
  }

  private createFileName(member: Member): string {
    const timestamp = String(Date.now()).padStart(13, "0");
    const sequence = String(this.pendingSequence++).padStart(6, "0");
    const idHash = createHash("sha256")
      .update(member.id.value)
      .digest("hex")
      .slice(0, 16);
    const uuid = randomUUID();

    return `${timestamp}-${sequence}-${idHash}-${uuid}.nq`;
  }

  private async writeFileAtomically(
    fileName: string,
    content: string,
  ): Promise<string> {
    const finalPath = path.join(this.dir, fileName);
    const tempPath = path.join(this.dir, `.${fileName}.${randomUUID()}.tmp`);
    let handle: fs.FileHandle | undefined;

    try {
      handle = await fs.open(tempPath, "wx", 0o600);
      await handle.writeFile(content);
      await handle.sync();
      await handle.close();
      handle = undefined;

      await fs.rename(tempPath, finalPath);
      await this.fsyncDirectory();

      return finalPath;
    } catch (e) {
      if (handle !== undefined) {
        try {
          await handle.close();
        } catch (_closeError) {
          // Ignore: we are already handling the original write error.
        }
      }

      try {
        await fs.unlink(tempPath);
      } catch (_unlinkError) {
        // Ignore: the temporary file may not exist.
      }

      throw e;
    }
  }

  private async fsyncDirectory(): Promise<void> {
    let handle: fs.FileHandle | undefined;

    try {
      handle = await fs.open(this.dir, "r");
      await handle.sync();
    } catch (e) {
      logger.warn(`Could not fsync pending member directory ${this.dir}: ${e}`);
    } finally {
      if (handle !== undefined) {
        try {
          await handle.close();
        } catch (_closeError) {
          // Ignore: the directory fsync is best-effort.
        }
      }
    }
  }
}

async function ensureDirectory(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  await cleanTempFiles(dir);
}

async function cleanTempFiles(dir: string): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".tmp")) continue;

    try {
      await fs.unlink(path.join(dir, entry.name));
      logger.warn(`Removed incomplete pending member file ${entry.name}`);
    } catch (e) {
      logger.warn(
        `Could not remove incomplete pending member file ${entry.name}: ${e}`,
      );
    }
  }
}

function serializePendingMember(member: Member, info: MemberInfo): string {
  const quads: RDF.Quad[] = [
    ...member.quads,
    ...createMetadataQuads(member, info),
  ];

  return new Writer({ format: "N-Quads" }).quadsToString(quads);
}

function createMetadataQuads(member: Member, info: MemberInfo): RDF.Quad[] {
  return [
    quad(
      METADATA_SUBJECT,
      WAL("memberMetadata"),
      literal(JSON.stringify(serializeMemberMetadata(member))),
      METADATA_GRAPH,
    ),
    quad(
      METADATA_SUBJECT,
      WAL("info"),
      literal(JSON.stringify(serializeInfo(info))),
      METADATA_GRAPH,
    ),
  ];
}

function serializeMemberMetadata(member: Member): SerializedMemberMetadata {
  return {
    id: serializeTerm(member.id),
    isVersionOf: member.isVersionOf,
    timestamp: serializeOrderValue(member.timestamp),
    order: serializeOrderValue(member.order),
    sequence: serializeOrderValue(member.sequence),
    type: member.type ? serializeTerm(member.type) : undefined,
    created: member.created?.toISOString(),
    transactionFinalized: member.transactionFinalized,
  };
}

function serializeInfo(info: MemberInfo): SerializedInfo {
  return {
    versionOfPath: info.versionOfPath
      ? serializeTerm(info.versionOfPath)
      : undefined,
    timestampPath: info.timestampPath
      ? serializeTerm(info.timestampPath)
      : undefined,
  };
}

function serializeTerm(term: RDF.Term): SerializedTerm {
  if (term.termType === "Quad") {
    throw new Error(
      "RDF-star terms are not supported in pending member metadata",
    );
  }

  const serialized: SerializedTerm = {
    termType: term.termType,
    value: term.value,
  };

  if (term.termType === "Literal") {
    serialized.datatype = term.datatype.value;
    serialized.language = term.language || undefined;
  }

  return serialized;
}

function serializeOrderValue(
  value: Member["order"],
): SerializedOrderValue | undefined {
  if (value === undefined || value === null) return undefined;

  if (value instanceof Date) {
    return { type: "date", value: value.toISOString() };
  }
  if (typeof value === "number") {
    return { type: "number", value };
  }
  if (typeof value === "string") {
    return { type: "string", value };
  }
  if (typeof value === "object" && value.type === "numeric") {
    return { type: "numeric", value: value.value };
  }

  return { type: "string", value: String(value) };
}

async function listPendingMembers(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".nq"))
    .map((entry) => path.join(dir, entry.name))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

async function readPendingMember(filePath: string): Promise<{
  member: Member;
  info: MemberInfo;
}> {
  try {
    const content = await fs.readFile(filePath, "utf8");
    const quads = new Parser({ format: "N-Quads" }).parse(content);
    const { memberMetadata, info } = parseMetadata(quads);
    const memberQuads = quads.filter(
      (entry) => !entry.graph.equals(METADATA_GRAPH),
    );

    return {
      member: deserializeMemberMetadata(memberMetadata, memberQuads),
      info: deserializeInfo(info),
    };
  } catch (e) {
    throw new Error(`Failed to read pending member file ${filePath}: ${e}`);
  }
}

function parseMetadata(quads: RDF.Quad[]): {
  memberMetadata: SerializedMemberMetadata;
  info: SerializedInfo;
} {
  const metadataQuads = quads.filter((entry) =>
    entry.graph.equals(METADATA_GRAPH),
  );
  const findMetadata = (predicate: RDF.NamedNode) =>
    metadataQuads.find(
      (entry) =>
        entry.subject.equals(METADATA_SUBJECT) &&
        entry.predicate.equals(predicate),
    );

  const memberMetadataQuad = findMetadata(WAL("memberMetadata"));
  if (!memberMetadataQuad) {
    throw new Error("Pending member file is missing its member metadata");
  }

  const infoQuad = findMetadata(WAL("info"));
  if (!infoQuad) {
    throw new Error("Pending member file is missing its feed info");
  }

  return {
    memberMetadata: JSON.parse(
      memberMetadataQuad.object.value,
    ) as SerializedMemberMetadata,
    info: JSON.parse(infoQuad.object.value) as SerializedInfo,
  };
}

function deserializeMemberMetadata(
  metadata: SerializedMemberMetadata,
  quads: RDF.Quad[],
): Member {
  return {
    id: deserializeTerm(metadata.id),
    quads,
    isVersionOf: metadata.isVersionOf,
    timestamp: deserializeOrderValue(metadata.timestamp),
    order: deserializeOrderValue(metadata.order),
    sequence: deserializeOrderValue(metadata.sequence),
    type: metadata.type ? deserializeTerm(metadata.type) : undefined,
    created: metadata.created ? new Date(metadata.created) : undefined,
    transactionFinalized: metadata.transactionFinalized,
  };
}

function deserializeInfo(info: SerializedInfo): MemberInfo {
  return {
    versionOfPath: info.versionOfPath
      ? deserializeTerm(info.versionOfPath)
      : undefined,
    timestampPath: info.timestampPath
      ? deserializeTerm(info.timestampPath)
      : undefined,
  };
}

function deserializeTerm(term: SerializedTerm): RDF.Term {
  switch (term.termType) {
    case "NamedNode":
      return namedNode(term.value);
    case "BlankNode":
      return blankNode(term.value);
    case "Literal":
      if (term.language) return literal(term.value, term.language);
      if (term.datatype) return literal(term.value, namedNode(term.datatype));
      return literal(term.value);
    case "Variable":
      return variable(term.value);
    case "DefaultGraph":
      return defaultGraph();
    case "Quad":
      throw new Error(
        "RDF-star terms are not supported in pending member metadata",
      );
  }
}

function deserializeOrderValue(
  value: SerializedOrderValue | undefined,
): Member["order"] {
  if (!value) return undefined;

  switch (value.type) {
    case "number":
      return value.value;
    case "date":
      return new Date(value.value);
    case "numeric":
      return { type: "numeric", value: value.value };
    case "string":
    default:
      return value.value;
  }
}
