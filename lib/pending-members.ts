import fs from "fs/promises";
import path from "path";
import { createHash, randomUUID } from "crypto";
import type * as RDF from "@rdfjs/types";
import { DataFactory, Parser, Writer } from "n3";

import { WAL, XSD } from "./namespaces.ts";
import { getLoggerFor } from "./logger.ts";
import { sleep } from "./utils/general.ts";
import type { Member, MemberInfo } from "./types.ts";

const { literal, namedNode, quad } = DataFactory;

const logger = getLoggerFor("pending-members");

const METADATA_GRAPH = WAL("metadata");
const METADATA_SUBJECT = WAL("entry");

const METADATA_PREDICATES = {
  id: WAL("id"),
  type: WAL("type"),
  isVersionOf: WAL("isVersionOf"),
  timestamp: WAL("timestamp"),
  order: WAL("order"),
  sequence: WAL("sequence"),
  created: WAL("created"),
  transactionFinalized: WAL("transactionFinalized"),
  versionOfPath: WAL("versionOfPath"),
  timestampPath: WAL("timestampPath"),
} as const;

const DATATYPES = {
  boolean: XSD("boolean"),
  dateTime: XSD("dateTime"),
  double: XSD("double"),
  integer: XSD("integer"),
  // Not an XSD datatype: marks an order value that ldes-client represents as
  // `{ type: "numeric", value }` rather than a JS number.
  numericOrderValue: WAL("numericOrderValue"),
} as const;

export type PendingMemberProcessor = (
  members: Member[],
  info: MemberInfo,
) => Promise<unknown>;

export type DrainOptions = {
  batchSize?: number;
  delayMs?: number;
};

type PendingBatchEntry = {
  filePath: string;
  member: Member;
  info: MemberInfo;
};

type MetadataReader = (predicate: RDF.NamedNode) => RDF.Term | undefined;

export class PendingMemberStore {
  readonly dir: string;
  private currentTimestamp = "";
  private sequenceWithinTimestamp = 0;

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

  async drain(
    processor: PendingMemberProcessor,
    options: DrainOptions = {},
  ): Promise<void> {
    const batchSize = Math.max(1, Math.floor(options.batchSize ?? 1));
    const delayMs = options.delayMs ?? 0;
    const files = await this.list();
    if (files.length === 0) {
      logger.info("No pending members to process");
      return;
    }

    logger.info(
      `Found ${files.length} pending member file(s), processing in batches of ${batchSize}`,
    );

    let processedBatches = 0;
    let batch: PendingBatchEntry[] = [];

    const flush = async () => {
      if (batch.length === 0) return;

      if (processedBatches > 0 && delayMs > 0) {
        await sleep(delayMs);
      }
      processedBatches += 1;

      await this.processBatch(processor, batch);
      batch = [];
    };

    for (const filePath of files) {
      const { member, info } = await this.read(filePath);

      batch.push({ filePath, member, info });

      if (batch.length >= batchSize) {
        await flush();
      }
    }

    await flush();

    logger.info("Finished processing pending members");
  }

  private async processBatch(
    processor: PendingMemberProcessor,
    batch: PendingBatchEntry[],
  ): Promise<void> {
    const members = batch.map((entry) => entry.member);

    // All pending files in a directory belong to the same LDES endpoint, so
    // they share the same feed metadata. The first entry's info is therefore
    // representative for the whole batch.
    const info = batch[0].info;

    logger.info(
      `Processing pending batch of ${members.length} member(s) from ${path.basename(batch[0].filePath)}`,
    );

    await processor(members, info);

    for (const entry of batch) {
      await this.remove(entry.filePath);
    }

    logger.info(
      `Processed pending batch of ${members.length} member(s)`,
    );
  }

  private createFileName(member: Member): string {
    const timestamp = new Date().toISOString().replace(/\D/g, "");

    if (timestamp !== this.currentTimestamp) {
      this.currentTimestamp = timestamp;
      this.sequenceWithinTimestamp = 0;
    }

    const sequence = String(this.sequenceWithinTimestamp).padStart(3, "0");
    this.sequenceWithinTimestamp += 1;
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
  const writer = new Writer({ format: "N-Quads" });
  const sections = [
    writer.quadsToString(member.quads),
    writer.quadsToString(createMetadataQuads(member, info)),
  ];

  // Separate the member quads from the metadata block with a blank line.
  return sections.filter((section) => section.length > 0).join("\n");
}

function createMetadataQuads(member: Member, info: MemberInfo): RDF.Quad[] {
  const quads: RDF.Quad[] = [];

  const add = (
    predicate: RDF.NamedNode,
    object: RDF.Quad_Object | undefined,
  ): void => {
    if (object === undefined) return;

    quads.push(quad(METADATA_SUBJECT, predicate, object, METADATA_GRAPH));
  };

  add(METADATA_PREDICATES.id, namedNodeOrUndefined(member.id));
  add(METADATA_PREDICATES.type, namedNodeOrUndefined(member.type));
  add(
    METADATA_PREDICATES.isVersionOf,
    member.isVersionOf === undefined
      ? undefined
      : namedNode(member.isVersionOf),
  );
  add(METADATA_PREDICATES.timestamp, serializeOrderValue(member.timestamp));
  add(METADATA_PREDICATES.order, serializeOrderValue(member.order));
  add(METADATA_PREDICATES.sequence, serializeOrderValue(member.sequence));
  add(METADATA_PREDICATES.created, serializeDate(member.created));
  add(
    METADATA_PREDICATES.transactionFinalized,
    serializeBoolean(member.transactionFinalized),
  );
  add(
    METADATA_PREDICATES.versionOfPath,
    namedNodeOrUndefined(info.versionOfPath),
  );
  add(
    METADATA_PREDICATES.timestampPath,
    namedNodeOrUndefined(info.timestampPath),
  );

  return quads;
}

// Metadata stores IRIs, matching how ldes-client serializes its own members.
// A blank-node member id or rdf:type is therefore coerced by lexical value.
function namedNodeOrUndefined(
  term: RDF.Term | undefined,
): RDF.NamedNode | undefined {
  return term === undefined ? undefined : namedNode(term.value);
}

function serializeDate(value: Date | undefined): RDF.Quad_Object | undefined {
  return value === undefined
    ? undefined
    : literal(value.toISOString(), DATATYPES.dateTime);
}

function serializeBoolean(
  value: boolean | undefined,
): RDF.Quad_Object | undefined {
  return value === undefined
    ? undefined
    : literal(String(value), DATATYPES.boolean);
}

function serializeOrderValue(
  value: Member["order"],
): RDF.Quad_Object | undefined {
  if (value === undefined || value === null) return undefined;

  if (value instanceof Date) {
    return serializeDate(value);
  }
  if (typeof value === "number") {
    return literal(
      String(value),
      Number.isInteger(value) ? DATATYPES.integer : DATATYPES.double,
    );
  }
  if (typeof value === "string") {
    return literal(value);
  }
  if (typeof value === "object" && value.type === "numeric") {
    return literal(value.value, DATATYPES.numericOrderValue);
  }

  return literal(String(value));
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
    const readMetadata = createMetadataReader(quads);
    const memberQuads = quads.filter(
      (entry) => !entry.graph.equals(METADATA_GRAPH),
    );

    return {
      member: deserializeMember(memberQuads, readMetadata),
      info: deserializeInfo(readMetadata),
    };
  } catch (e) {
    throw new Error(`Failed to read pending member file ${filePath}: ${e}`);
  }
}

function createMetadataReader(quads: RDF.Quad[]): MetadataReader {
  const metadataQuads = quads.filter((entry) =>
    entry.graph.equals(METADATA_GRAPH),
  );

  return (predicate) =>
    metadataQuads.find(
      (entry) =>
        entry.subject.equals(METADATA_SUBJECT) &&
        entry.predicate.equals(predicate),
    )?.object;
}

function deserializeMember(
  quads: RDF.Quad[],
  readMetadata: MetadataReader,
): Member {
  const id = readNamedNode(readMetadata(METADATA_PREDICATES.id), "id");
  if (id === undefined) {
    throw new Error("Pending member file is missing its member id");
  }

  return {
    id,
    quads,
    isVersionOf: readNamedNode(
      readMetadata(METADATA_PREDICATES.isVersionOf),
      "isVersionOf",
    )?.value,
    timestamp: deserializeOrderValue(
      readMetadata(METADATA_PREDICATES.timestamp),
      "timestamp",
    ),
    order: deserializeOrderValue(
      readMetadata(METADATA_PREDICATES.order),
      "order",
    ),
    sequence: deserializeOrderValue(
      readMetadata(METADATA_PREDICATES.sequence),
      "sequence",
    ),
    type: readNamedNode(readMetadata(METADATA_PREDICATES.type), "type"),
    created: readDate(readMetadata(METADATA_PREDICATES.created), "created"),
    transactionFinalized: readBoolean(
      readMetadata(METADATA_PREDICATES.transactionFinalized),
      "transactionFinalized",
    ),
  };
}

function deserializeInfo(readMetadata: MetadataReader): MemberInfo {
  return {
    versionOfPath: readNamedNode(
      readMetadata(METADATA_PREDICATES.versionOfPath),
      "versionOfPath",
    ),
    timestampPath: readNamedNode(
      readMetadata(METADATA_PREDICATES.timestampPath),
      "timestampPath",
    ),
  };
}

function deserializeOrderValue(
  term: RDF.Term | undefined,
  field: string,
): Member["order"] {
  const value = readLiteral(term, field);
  if (value === undefined) return undefined;

  if (value.datatype.equals(DATATYPES.numericOrderValue)) {
    return { type: "numeric", value: value.value };
  }
  if (value.datatype.equals(DATATYPES.dateTime)) {
    return new Date(value.value);
  }
  if (
    value.datatype.equals(DATATYPES.integer) ||
    value.datatype.equals(DATATYPES.double)
  ) {
    return Number(value.value);
  }

  return value.value;
}

function readNamedNode(
  term: RDF.Term | undefined,
  field: string,
): RDF.NamedNode | undefined {
  if (term === undefined) return undefined;
  if (term.termType !== "NamedNode") {
    throw new Error(`Pending member metadata field ${field} is not an IRI`);
  }

  return term;
}

function readLiteral(
  term: RDF.Term | undefined,
  field: string,
): RDF.Literal | undefined {
  if (term === undefined) return undefined;
  if (term.termType !== "Literal") {
    throw new Error(`Pending member metadata field ${field} is not a literal`);
  }

  return term;
}

function readDate(term: RDF.Term | undefined, field: string): Date | undefined {
  const value = readLiteral(term, field);
  if (value === undefined) return undefined;

  const date = new Date(value.value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Pending member metadata field ${field} is not a date`);
  }

  return date;
}

function readBoolean(
  term: RDF.Term | undefined,
  field: string,
): boolean | undefined {
  const value = readLiteral(term, field);
  if (value === undefined) return undefined;
  if (value.value !== "true" && value.value !== "false") {
    throw new Error(`Pending member metadata field ${field} is not a boolean`);
  }

  return value.value === "true";
}
