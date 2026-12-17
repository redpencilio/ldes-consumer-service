import type * as RDF from "@rdfjs/types";
import { extractEndpointHeadersFromEnv } from "./utils/http.ts";
import { toString } from "./utils/rdf.ts";
import { sleep } from "./utils/general.ts";
import {
  MU_APPLICATION_GRAPH,
  SPARQL_AUTH_USER,
  SPARQL_AUTH_PASSWORD,
  SPARQL_ENDPOINT_HEADER_PREFIX,
  SPARQL_BATCH_SIZE,
  ENABLE_SPARQL_BATCHING,
  SPARQL_QUERY_DELAY_MS,
  USE_SUDO_QUERIES,
} from "../cfg.ts";

// eslint-disable-next-line n/no-missing-import
import { update as muUpdate, query as muQuery } from './utils/sparql.js'

const SPARQL_ENDPOINT_HEADERS = extractEndpointHeadersFromEnv(
  SPARQL_ENDPOINT_HEADER_PREFIX,
);

function constructTriplesString(quads: RDF.Quad[]) {
  const triplesString = quads
    .map(toString)
    .filter((item, index, array) => array.indexOf(item) === index)
    .join("\n        ");
  return triplesString;
}

function wrapInGraphIfRequired(body: string): string {
  return USE_SUDO_QUERIES
    ? `GRAPH <${MU_APPLICATION_GRAPH}> {\n  ${body}\n}`
    : body;
}

export function constructInsertQuery(quads: RDF.Quad[]) {
  const triplesString = constructTriplesString(quads);
  const sparqlQuery = 
    `INSERT DATA {
        ${wrapInGraphIfRequired(triplesString)}
    }`;
  return sparqlQuery;
}

export function constructDeleteQuery(quads: RDF.Quad[]) {
  const triplesString = constructTriplesString(quads);
  const sparqlQuery = 
    `DELETE WHERE {
        ${wrapInGraphIfRequired(triplesString)}
    }`;
  return sparqlQuery;
}

/**
 * Deletes every quad whose subject is one of the given resources.
 *
 * When `versionOfPath` is provided, a resource is treated as a base resource
 * and the subjects are looked up through `<subject> <versionOfPath> ?resource`
 * instead of matching the resource directly.
 */
export function constructDeleteResourcesQuery(
  resources: RDF.Term[],
  versionOfPath?: RDF.Term,
) {
  if (resources.length === 0) {
    throw new Error(
      "constructDeleteResourcesQuery requires at least one resource",
    );
  }

  const values = `VALUES ?resource { ${resources.map(toString).join(" ")} }`;

  if (versionOfPath === undefined) {
    return `DELETE { ${wrapInGraphIfRequired("?resource ?p ?o")} }
    WHERE {
        ${wrapInGraphIfRequired(`${values}\n        ?resource ?p ?o .`)}
    }`;
  }

  return `DELETE { ${wrapInGraphIfRequired("?s ?p ?o")} }
    WHERE {
        ${wrapInGraphIfRequired(
          `?s ${toString(versionOfPath)} ?resource .\n        ${values}\n        ?s ?p ?o .`,
        )}
    }`;
}

export function constructSelectQuery(
  variables: RDF.Variable[],
  quads: RDF.Quad[],
  orderBy?: string,
) {
  const triplesString = constructTriplesString(quads);
  const variablesString = variables.map(toString).join(" ");
  const sparqlQuery = 
    `SELECT DISTINCT ${variablesString} WHERE {
      ${wrapInGraphIfRequired(triplesString)}
    }
    ${orderBy ?? ""}`;
  return sparqlQuery;
}

export async function update (queryStr: string) {
  const headers : Record<string, number | string | string[]> = SPARQL_ENDPOINT_HEADERS ?? {};
  if (SPARQL_AUTH_USER && SPARQL_AUTH_PASSWORD) {
    headers['Authorization'] = `Basic ${btoa(SPARQL_AUTH_USER + ':' + SPARQL_AUTH_PASSWORD)}`; 
  }
  return await muUpdate(queryStr, { extraHeaders: headers, sudo: USE_SUDO_QUERIES })
}

 
export async function query (queryStr: string) {
  const headers : Record<string, number | string | string[]> = SPARQL_ENDPOINT_HEADERS ?? {};
  if (SPARQL_AUTH_USER && SPARQL_AUTH_PASSWORD) {
    headers['Authorization'] = `Basic ${btoa(SPARQL_AUTH_USER + ':' + SPARQL_AUTH_PASSWORD)}`; 
  }
  return await muQuery(queryStr, { extraHeaders: headers, sudo: USE_SUDO_QUERIES });
}

export async function executeInsertQuery(quads: RDF.Quad[]) {
  let nBatches;
  let batchSize;
  if (ENABLE_SPARQL_BATCHING) {
    nBatches =
      Math.floor(quads.length / SPARQL_BATCH_SIZE) +
      (quads.length % SPARQL_BATCH_SIZE ? 1 : 0);
    batchSize = SPARQL_BATCH_SIZE;
  } else {
    nBatches = quads.length ? 1 : 0;
    batchSize = quads.length;
  }

  for (let index = 0; index < nBatches; index++) {
    const iQuads = index * batchSize;
    const quadsBatch = quads.slice(iQuads, iQuads + batchSize);
    const queryStr = constructInsertQuery(quadsBatch);
    await update(queryStr);
    await sleep(SPARQL_QUERY_DELAY_MS);
  }
}

export async function executeDeleteQuery(quads: RDF.Quad[]) {
  let nBatches;
  let batchSize;
  if (ENABLE_SPARQL_BATCHING) {
    nBatches =
      Math.floor(quads.length / SPARQL_BATCH_SIZE) +
      (quads.length % SPARQL_BATCH_SIZE ? 1 : 0);
    batchSize = SPARQL_BATCH_SIZE;
  } else {
    nBatches = quads.length ? 1 : 0;
    batchSize = quads.length;
  }
  for (let index = 0; index < nBatches; index++) {
    const iQuads = index * batchSize;
    const quadsBatch = quads.slice(iQuads, iQuads + batchSize);
    const queryStr = constructDeleteQuery(quadsBatch);
    await update(queryStr);
    await sleep(SPARQL_QUERY_DELAY_MS);
  }
}

export async function executeDeleteInsertQuery(
  quadsToDelete: RDF.Quad[],
  quadsToInsert: RDF.Quad[],
) {
  await executeDeleteQuery(quadsToDelete);
  await executeInsertQuery(quadsToInsert);
}

/**
 * Deletes the quads of every given resource in a single update.
 *
 * See `constructDeleteResourcesQuery` for the `versionOfPath` semantics.
 */
export async function executeDeleteResourcesQuery(
  resources: RDF.Term[],
  versionOfPath?: RDF.Term,
) {
  if (resources.length === 0) return;

  await update(constructDeleteResourcesQuery(resources, versionOfPath));
  await sleep(SPARQL_QUERY_DELAY_MS);
}
