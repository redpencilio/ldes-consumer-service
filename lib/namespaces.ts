import namespace from "@rdfjs/namespace";
import { BLANK_NODE_NAMESPACE } from "../cfg.ts";

export const PROV = namespace("http://www.w3.org/ns/prov#");
export const DCTERMS = namespace("http://purl.org/dc/terms/");
export const TREE = namespace("https://w3id.org/tree#");
export const XSD = namespace("http://www.w3.org/2001/XMLSchema#");
export const BLANK = namespace(BLANK_NODE_NAMESPACE);
export const LDES = namespace("https://w3id.org/ldes#");
export const EXT = namespace("http://mu.semte.ch/vocabularies/ext/");
export const WAL = namespace(
  "http://services.semantic.works/ldes-consumer-service/pending#",
);