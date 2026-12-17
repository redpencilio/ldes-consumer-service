import fs from "fs";
import {
  Client,
  ClientEvents,
  enhanced_fetch,
  replicateLDES,
} from "ldes-client";

import {
  INGEST_MODE,
  PERSIST_STATE,
  LDES_ENDPOINT_VIEW,
  LDES_POLLING_INTERVAL,
  LDES_INFO_REQUEST_TIMEOUT,
  RUN_ONCE,
  NODE_ENV,
  logConfig,
  ORDERING_STRATEGY,
  EMIT_LAST_VERSION_ONLY,
} from "./cfg.ts";
import { waitForDatabase } from "./lib/database-helpers.ts";
import { enrichMember } from "./lib/member-enricher.ts";
import { processMember } from "./config/process-member.ts";
import { customFetch } from "./lib/fetch/custom-fetch.ts";
import { getLoggerFor } from "./lib/logger.ts";
import { PendingMemberStore } from "./lib/pending-members.ts";
import { convertBlankNodes } from "./lib/utils/rdf.ts";
import { beforeExit } from "mu";

let ldesClient: Client | undefined;

logConfig();

beforeExit( async () => {
  console.log("Finished cancelling LDES stream.");
});

waitForDatabase(() => {
  if (NODE_ENV === "production") {
    main();
  } else {
    const timeout = 10_000; // Make this configurable?
    console.log(
      `Starting LDES consumer in ${timeout}ms, connect to your debugger now :)`,
    );
    setTimeout(main, timeout);
  }
});

async function main() {
  const logger = getLoggerFor("main");

  let statePath;
  let pendingDir;
  try {
    const url = new URL(LDES_ENDPOINT_VIEW);
    statePath = `/data/${url.host}-state/`;
    pendingDir = `/data/${url.host}-pending/`;
  } catch (_e) {
    throw new Error("Provided endpoint couldn't be parsed as URL, double check your settings.");
  }

  let pendingStore: PendingMemberStore;
  try {
    pendingStore = await PendingMemberStore.create(pendingDir);
    logger.info(`Pending member directory: ${pendingDir}`);
    await pendingStore.drain(processMember);
  } catch (e) {
    logger.error("Failed to initialize or process pending members");
    logger.error(e);
    process.exit(1);
  }

  let shapeFile: string | undefined;
  if (fs.existsSync("/config/shape.ttl")) {
    shapeFile = "/config/shape.ttl";
  }
  ldesClient = replicateLDES(
    {
      url: LDES_ENDPOINT_VIEW,
      urlIsView: true,
      polling: !RUN_ONCE,
      pollInterval: LDES_POLLING_INTERVAL,
      statePath: PERSIST_STATE ? statePath : undefined,
      materialize: INGEST_MODE === "MATERIALIZE",
      loose: true, // Make this configurable? IPDC needs this to be true
      shapeFile,
      lastVersionOnly: EMIT_LAST_VERSION_ONLY,
      fetch: enhanced_fetch({
        safe: true, // In case of an exception being thrown by fetch, this will just retry the call in a while (true) loop until it stops throwing? Not great.
          /* In comment are the default values, perhaps we want to make these configurable
        concurrent: 10, // Amount of concurrent requests to a single domain
        retry: {
          codes: [408, 425, 429, 500, 502, 503, 504], // Which faulty HTTP status codes will trigger retry
          base: 500, // Seems to be unused in the client code
          maxRetries: 5,
        }*/
      }, customFetch)
    }, ORDERING_STRATEGY
  );

  // @ts-expect-error we should check if we can refine the types of the `on` function
  ldesClient.on("error", (error: Error) => {
    logger.info("Received an error from the LDES client!");
    logger.error(error);
    logger.error(error.stack);
    process.exit(1);
  });

  // Wrap 'description' event of ldes-client lib in a Promise
  const getLDESInfo = async (): Promise<ClientEvents["description"]> => {
    return new Promise((resolve, reject) => {
      // Avoid waiting forever on the 'description' event
      const timer = setTimeout(() => {
        reject(
          new Error(
            `Didn't receive LDES feed info in ${LDES_INFO_REQUEST_TIMEOUT}ms. We will stop waiting.`,
          ),
        );
      }, LDES_INFO_REQUEST_TIMEOUT);
      ldesClient!.on("description", (info) => {
        clearTimeout(timer);
        resolve(info);
      });
    });
  };

  logger.info("Starting stream...");
  const ldesStream = ldesClient.stream({ highWaterMark: 10 });
  try {
    logger.info("Waiting for LDES info...");
    const { versionOfPath, timestampPath } = await getLDESInfo();
    if (versionOfPath !== undefined && timestampPath !== undefined) {
      logger.info(
        `Received LDES info: ${JSON.stringify({
          versionOfPath,
          timestampPath,
        })}`,
      );
    } else {
      throw new Error(
        "LDES feed info contained no versionOfPath & timestampPath, exiting...",
      );
    }

    for await (const member of ldesStream) {
      const enriched = enrichMember(member, versionOfPath, timestampPath);
      // Skolemize before writing the WAL so replays use the same blank-node IRIs.
      enriched.quads = convertBlankNodes(enriched.quads);

      let pendingFile: string;
      try {
        pendingFile = await pendingStore.write(enriched, {
          versionOfPath,
          timestampPath,
        });
      } catch (e) {
        logger.error(
          `Failed to write pending member ${enriched.id.value} to disk`,
        );
        throw e;
      }

      try {
        await processMember(enriched, { versionOfPath, timestampPath });
      } catch (e) {
        logger.error(
          `Failed to process member ${enriched.id.value}; pending file kept at ${pendingFile}`,
        );
        throw e;
      }

      await pendingStore.remove(pendingFile);
    }

    logger.info("Finished processing stream");
  } catch (e) {
    logger.error("Processing stream failed");
    logger.error(e);
    await ldesStream.cancel().catch((cancelError) => {
      logger.error("Failed to cancel the LDES stream");
      logger.error(cancelError);
    });
    process.exit(1);
  }
}
