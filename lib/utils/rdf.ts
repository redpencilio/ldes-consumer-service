import type * as RDF from "@rdfjs/types";
import { BLANK } from "../namespaces.ts";

import { v4 as uuidv4 } from "uuid";

import { sparqlEscapeString, sparqlEscapeUri } from "mu";
import { DataFactory } from "n3";

export function toString (term: RDF.Term): string {
  switch (term.termType) {
    case "NamedNode":
      return sparqlEscapeUri(term.value);
    case "Literal":
    {
      let result = sparqlEscapeString(term.value);

      if (term.language) result += `@${term.language}`;
      else if (term.datatype) { result += `^^${sparqlEscapeUri(term.datatype.value)}`; }
      return result;
    }
    case "Quad":
      return `${toString(term.subject)} ${toString(
        term.predicate
      )} ${toString(term.object)}.`;
    case "Variable":
      return `?${term.value}`;
    default:
      return term.value;
  }
}

export function convertBlankNodes (quads: RDF.Quad[]) {
  const blankNodesMap = new Map<string, RDF.NamedNode>();

  function skolemize<T extends RDF.Quad_Subject | RDF.Quad_Object> (
    term: T
  ): T | RDF.NamedNode {
    if (term.termType !== "BlankNode") return term;

    let replacement = blankNodesMap.get(term.value);
    if (replacement === undefined) {
      replacement = BLANK(uuidv4());
      blankNodesMap.set(term.value, replacement);
    }
    return replacement;
  }

  return quads.map((quad) =>
    DataFactory.quad(
      skolemize(quad.subject),
      quad.predicate,
      skolemize(quad.object),
      quad.graph
    )
  );
}

