import { getLoggerFor } from "./logger.ts";
import { query } from "./sparql-queries.ts";
import { sleep } from './utils/general.ts';


const logger = getLoggerFor("database-helpers");

const PING_DB_INTERVAL_MILLIS = 2000;

const isDatabaseUp = async function() {
  let isUp = false;
  try {
    await sendDummyQuery();
    isUp = true;
  } catch (e) {
    logger.error(e);
    console.log("Waiting for database... ");
  }
  return isUp;
};

const waitForDatabase = async function(callback: () => unknown) {
  let loop = true;
  while (loop) {
    loop = !(await isDatabaseUp());
    await sleep(PING_DB_INTERVAL_MILLIS);
  }
  callback();
};

const sendDummyQuery = async function() {
  try {
    const _result = await query(`
      SELECT ?s
      WHERE {
        GRAPH ?g {
          ?s ?p ?o
        }
      }
      LIMIT 1
    `);
  } catch (e: unknown) {
    throw new Error((e as Error).toString());
  }
};

export { waitForDatabase }
