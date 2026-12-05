import { isDeepStrictEqual } from "node:util";
import type {
  CandidateTopology,
  PatternDefinition,
} from "../types/patternDefinition.js";
import { CodebaseASG } from "./CodebaseASG.js";
import {
  type CodebaseASGIndex,
  type IndexedKind,
  isIndexable,
} from "./CodebaseASGIndex.js";

type Bindings = Map<string, unknown>;

const QUERY_OPERATORS = new Set([
  "bind",
  "equalsBinding",
  "contains",
  "excludes",
  "oneOf",
]);

// Validates a value nested in contains or oneOf: either a query operator or an
// object whose properties are each queries. These cannot introduce bindings.
function validateNestedValue(value: unknown, names: Set<string>): void {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const properties = Object.entries(value);

    // a plain object here, such as { type: "CLASS", name: "Cart" }, isn't a
    // malformed operator, so only its property values are checked
    if (properties.length !== 1 || !QUERY_OPERATORS.has(properties[0][0])) {
      for (const [, property] of properties) {
        validateQueryValue(property, names, true);
      }

      return;
    }
  }

  // nothing nested under contains or oneOf may add a name, so any names
  // returned are dropped
  validateQueryValue(value, names, true);
}

// Check binding names before matching; actual values are stored separately.
function validateQueryValue(
  value: unknown,
  names: Set<string>,
  insideContains = false,
): Set<string> {
  // if the value is an array, later items may refer to names that earlier ones
  // bound
  if (Array.isArray(value)) {
    return value.reduce<Set<string>>(
      (current, item) => validateQueryValue(item, current, insideContains),
      names,
    );
  }

  // if the value is a primitive, the value binds nothing
  if (value === null || typeof value !== "object") {
    return names;
  }

  // the only objects allowed here are operators, such as { bind: "cls" }, so
  // anything without exactly one key is a mistake
  const entries = Object.entries(value);

  if (entries.length !== 1) {
    throw new Error("A query operator must contain exactly one property");
  }

  const [operator, argument] = entries[0];

  // contains and oneOf can't bind anything, so the names don't change
  if (operator === "contains") {
    validateNestedValue(argument, names);
    return names;
  }

  if (operator === "oneOf") {
    if (!Array.isArray(argument) || argument.length === 0) {
      throw new Error("The oneOf operator requires a non-empty array");
    }

    for (const alternative of argument) {
      validateNestedValue(alternative, names);
    }

    return names;
  }

  // excludes only holds plain values, so there are no names to check
  if (operator === "excludes") {
    if (!Array.isArray(argument)) {
      throw new Error("The excludes operator requires an array");
    }

    return names;
  }

  if (operator === "bind" || operator === "equalsBinding") {
    if (typeof argument !== "string" || argument.length === 0) {
      throw new Error(`Invalid ${operator} binding name`);
    }

    // a reference must be declared earlier, which catches typos and guarantees
    // something gives the name a value
    if (operator === "equalsBinding") {
      if (!names.has(argument)) {
        throw new Error(`Unbound query reference: ${argument}`);
      }

      return names;
    }

    // contains and oneOf keep no bindings, so a bind here would be silently
    // lost
    if (insideContains) {
      throw new Error("Cannot introduce a binding inside contains or oneOf");
    }

    if (names.has(argument)) {
      throw new Error(`Duplicate query binding: ${argument}`);
    }

    return new Set([...names, argument]);
  }

  throw new Error(`Unknown query operator: ${operator}`);
}

// check a whole topology up front, so a malformed query fails before any
// matching starts
function validateTopology(topology: CandidateTopology): void {
  let names = new Set<string>();

  // the base query goes first, since collections can use its names
  for (const shape of [...topology.nodes, ...topology.edges]) {
    for (const value of Object.values(shape)) {
      names = validateQueryValue(value, names);
    }
  }

  // the types can't guarantee the structure of a definition at runtime
  if (
    topology.collectMatches !== undefined &&
    !Array.isArray(topology.collectMatches)
  ) {
    throw new Error("Topology collectMatches must be an array");
  }

  for (const collection of topology.collectMatches ?? []) {
    if (
      !collection ||
      !Array.isArray(collection.nodes) ||
      !Array.isArray(collection.edges) ||
      collection.nodes.length + collection.edges.length === 0
    ) {
      throw new Error(
        "A collection must contain at least one node or edge query",
      );
    }

    if (
      collection.minMatches !== undefined &&
      (!Number.isSafeInteger(collection.minMatches) ||
        collection.minMatches < 0)
    ) {
      throw new Error("Collection minMatches must be a non-negative integer");
    }

    // each collection is matched separately from the base match, so it can't
    // see another collection's names
    let localNames = names;

    for (const shape of [...collection.nodes, ...collection.edges]) {
      for (const value of Object.values(shape)) {
        localNames = validateQueryValue(value, localNames);
      }
    }
  }
}

// two matches that use the same nodes and edges get the same key, whatever the
// order, so we can drop duplicates
function matchKey(nodeIndexes: Set<number>, edgeIndexes: Set<number>): string {
  return JSON.stringify([
    [...nodeIndexes].sort((a, b) => a - b),
    [...edgeIndexes].sort((a, b) => a - b),
  ]);
}

type QueryItem = {
  kind: IndexedKind;
  // position among the topology's nodes or edges, used to keep output order
  position: number;
  shape: Record<string, unknown>;
  // names that must already be bound before this query item can be matched
  requiredNames: Set<string>;
};

// the query item to try next, and what it could be matched with
type QueryItemChoice = {
  queryItemIndex: number;
  // undefined if the index couldn't narrow the query item down
  candidatePositions: readonly number[] | undefined;
  candidateCount: number;
};

// complete assignment of nodes and edges to the query items, plus the bindings
// that result from matching them
type Solution = {
  nodes: number[];
  edges: number[];
  bindings: Bindings;
};

// find the names that must already have a value before a query item can be
// matched.
//
// we need this because query items are matched in order of selectivity, not the
// order they're written. usually whichever occurrence of a name comes first
// binds it, but contains and oneOf keep no bindings, so a reference inside them
// needs some other query item to have bound the name already.
//
// value is any piece of a query item's shape: the whole query item, one of its
// fields' values, or something deeper. for example, this whole query item
// requires "cls":
//
//   { type: "METHOD", parameterFqns: { contains: { equalsBinding: "cls" } } }
//
// nested says whether value sits somewhere inside a contains or oneOf
function collectRequiredNames(value: unknown, nested: boolean): Set<string> {
  // a list, such as the alternatives of a oneOf, requires whatever its items
  // require
  if (Array.isArray(value)) {
    return new Set(
      value.flatMap((item) => [...collectRequiredNames(item, nested)]),
    );
  }

  // a literal, such as "CLASS", requires nothing
  if (value === null || typeof value !== "object") return new Set();

  const valueEntries = Object.entries(value);

  // an operator is written as an object with a single key, such as { bind:
  // "cls" }, so a value with one key could be an operator; we will check each
  // potential operator
  if (valueEntries.length === 1) {
    const [operator, argument] = valueEntries[0];

    // bind gives a name its value, and excludes only lists literals, so neither
    // requires anything
    if (operator === "bind" || operator === "excludes") return new Set();

    if (operator === "equalsBinding") {
      // outside of contains and oneOf, as in { equalsBinding: "cls" } directly
      // on a field, an equalsBinding can bind "cls" itself if this query item
      // is matched first, so the equalsBinding requires nothing
      if (!nested || typeof argument !== "string") return new Set();

      // inside contains or oneOf, an equalsBinding can only compare, so "cls"
      // must have a value already (i.e. it is a required value)
      return new Set([argument]);
    }

    // anything inside contains or oneOf can't bind because of its inherent
    // structure, so collect its value's required names, marking as nested
    if (operator === "contains" || operator === "oneOf") {
      return collectRequiredNames(argument, true);
    }
  }

  // or else the value isn't an operator, so the value is an object of fields,
  // such as { type: "CLASS", fqn: { bind: "cls" } }. the field names don't
  // matter here, only what their values require
  const fieldValues = Object.values(value);

  return collectRequiredNames(fieldValues, nested);
}

// find the names that a query item's own binds give a value to
function collectOwnBinds(shape: object): Set<string> {
  // a bind can sit directly on a field or in a list on a field, however deeply
  // the lists are nested. contains and oneOf can't hold one
  const fieldValues: unknown[] = Object.values(shape).flat(Infinity);

  return new Set(
    fieldValues.flatMap((value) =>
      value !== null && typeof value === "object" && "bind" in value
        ? [value.bind as string]
        : [],
    ),
  );
}

// solve picks the next query item from nodes and edges alike, so flatten both
// queries into one list
function buildQueryItems(query: {
  nodes: object[];
  edges: object[];
}): QueryItem[] {
  // wrap each query with what the search needs to know about it: whether it's
  // after a node or an edge, where it was declared, and which names it has to
  // wait for
  const toQueryItems = (shapes: object[], kind: IndexedKind): QueryItem[] =>
    shapes.map((shape, position) => {
      // a query item must not wait for a name that only matching the query item
      // can provide, or the query item would never get picked
      const ownBinds = collectOwnBinds(shape);
      const requiredNames = new Set(
        [...collectRequiredNames(shape, false)].filter(
          (name) => !ownBinds.has(name),
        ),
      );

      return {
        kind,
        position,
        shape: shape as Record<string, unknown>,
        requiredNames,
      };
    });

  // nodes go first, then edges, which settles ties between equally cheap query
  // items
  return [
    ...toQueryItems(query.nodes, "node"),
    ...toQueryItems(query.edges, "edge"),
  ];
}

export abstract class Pattern {
  readonly data: PatternDefinition;

  constructor(data: PatternDefinition) {
    this.data = data;
  }

  /**
   * Finds every subgraph matching any topology. Matching is a join over hash
   * indexes: at each step the most selective unmatched node or edge query is
   * matched next, and names it shares with earlier steps are looked up
   * instead of scanned for.
   */
  candidateIdentification(fullCodebaseASG: CodebaseASG): CodebaseASG[] {
    for (const topology of this.data.candidateTopologies) {
      validateTopology(topology);
    }

    // we'll gather matches across all topologies. different routes can arrive
    // at the same subgraph, so also remember which ones we already have
    const matches: CodebaseASG[] = [];
    const seen = new Set<string>();

    // each topology is a separate way to match the pattern. first find
    // everything that satisfies its base query
    for (const topology of this.data.candidateTopologies) {
      const queryItems = buildQueryItems(topology);

      const solutions = this.solve(fullCodebaseASG, queryItems, new Map());

      for (const solution of solutions) {
        // then, for each base match, pull in whatever the topology's
        // collections find around that match. if a required collection comes up
        // short, the base match is rejected
        const combined = this.collectCandidate(
          fullCodebaseASG,
          topology,
          new Set(solution.nodes),
          new Set(solution.edges),
          solution.bindings,
        );

        if (!combined) continue;

        // finally, if the combined subgraph is one we haven't seen, turn the
        // graph positions back into real nodes and edges and keep the subgraph
        const { nodes, edges } = combined;
        const key = matchKey(nodes, edges);

        if (seen.has(key)) continue;

        seen.add(key);
        matches.push(
          new CodebaseASG(
            [...nodes].map((index) => fullCodebaseASG.getNodes()[index]),
            [...edges].map((index) => fullCodebaseASG.getEdges()[index]),
          ),
        );
      }
    }
    return matches;
  }

  // find every way to give each query item its own node or edge. we try query
  // items one at a time, always the most constrained one next, and back up to
  // try something else once a path is finished or stuck
  private solve(
    graph: CodebaseASG,
    queryItems: QueryItem[],
    initialBindings: Bindings,
  ): Solution[] {
    // we need the index to find candidates quickly, and the graph itself to
    // check them
    const graphIndex = graph.getIndex();
    const graphNodesAndEdges = {
      node: graph.getNodes(),
      edge: graph.getEdges(),
    };

    // we're pairing query items with nodes and edges, so we track both sides:
    // which nodes and edges are in use, as each only plays one role, and which
    // query items already have one. we also record what each query item got
    const graphPositionsInUse = {
      node: new Set<number>(),
      edge: new Set<number>(),
    };
    const graphPositionForQueryItem = new Array<number>(queryItems.length).fill(
      -1,
    );
    const isQueryItemMatched = new Array<boolean>(queryItems.length).fill(
      false,
    );

    // each step settles one more query item, building on the names bound so
    // far, and gives back every solution reachable from this point
    const matchNextQueryItem = (
      remaining: number,
      bindings: Bindings,
    ): Solution[] => {
      // if every query item has a node or edge, we have a solution. we matched
      // the query items out of order, so put them back in the order the query
      // declared them
      if (remaining === 0) {
        const positionsOfKind = (kind: IndexedKind) =>
          queryItems
            .map((queryItem, queryItemIndex) => ({ queryItem, queryItemIndex }))
            .filter(({ queryItem }) => queryItem.kind === kind)
            .sort((a, b) => a.queryItem.position - b.queryItem.position)
            .map(
              ({ queryItemIndex }) => graphPositionForQueryItem[queryItemIndex],
            );

        return [
          {
            nodes: positionsOfKind("node"),
            edges: positionsOfKind("edge"),
            bindings,
          },
        ];
      }

      // otherwise we have to choose which query item to try next. no choice
      // means the path is a dead end
      const choice = this.chooseNextQueryItem(
        graphIndex,
        queryItems,
        isQueryItemMatched,
        bindings,
      );

      if (!choice) return [];

      const {
        queryItemIndex: chosenQueryItemIndex,
        candidatePositions: chosenCandidatePositions,
        candidateCount: chosenCount,
      } = choice;

      // we've picked our query item. claim it, so that deeper steps work on the
      // others
      const chosenQueryItem = queryItems[chosenQueryItemIndex];
      const graphPositionsInUseOfKind =
        graphPositionsInUse[chosenQueryItem.kind];

      isQueryItemMatched[chosenQueryItemIndex] = true;

      // different candidates can each lead to solutions, so we gather them all
      const found: Solution[] = [];

      // a candidate is a node or edge that might match the chosen query item.
      // try each candidate as the match, one at a time, and see which ones lead
      // to solutions. when the index gave no list of candidates, every node (or
      // edge) is a candidate, so the loop count is itself the graph position
      for (let nth = 0; nth < chosenCount; nth += 1) {
        const position = chosenCandidatePositions
          ? chosenCandidatePositions[nth]
          : nth;

        // skip anything another query item is already using on this path
        if (graphPositionsInUseOfKind.has(position)) continue;

        // the index only vouched for one field, so check the whole query item
        // against the real node or edge. if the node or edge fits, we may learn
        // some new names
        const nextBindings = this.matchValue(
          chosenQueryItem.shape,
          graphNodesAndEdges[chosenQueryItem.kind][position],
          bindings,
        );

        if (!nextBindings) continue;

        // the candidate fits, so mark the node or edge as in use and match the
        // remaining query items. afterwards, release the node or edge so other
        // candidates can be explored
        graphPositionsInUseOfKind.add(position);
        graphPositionForQueryItem[chosenQueryItemIndex] = position;

        for (const solution of matchNextQueryItem(
          remaining - 1,
          nextBindings,
        )) {
          found.push(solution);
        }

        graphPositionsInUseOfKind.delete(position);
      }

      // every candidate for the chosen query item has been tried. unclaim the
      // query item, because an earlier step may pick a different node or edge
      // and need to match this query item again
      isQueryItemMatched[chosenQueryItemIndex] = false;
      graphPositionForQueryItem[chosenQueryItemIndex] = -1;

      return found;
    };

    // start with nothing matched, which gets us every solution there is
    const solutions = matchNextQueryItem(queryItems.length, initialBindings);

    // the order we found solutions in depends on which query items looked
    // cheapest, so sort them into a predictable order: by the positions they
    // used, in the order the query declared them
    return solutions.sort((a, b) => {
      const aPositions = [...a.nodes, ...a.edges];
      const bPositions = [...b.nodes, ...b.edges];

      for (let slot = 0; slot < aPositions.length; slot += 1) {
        if (aPositions[slot] !== bPositions[slot]) {
          return aPositions[slot] - bPositions[slot];
        }
      }

      return 0;
    });
  }

  // pick the unmatched query item with the fewest candidates. every candidate
  // we try starts its own path, so fewer means less wasted work, and what the
  // picked query item binds should narrow down the others. the pick has to be
  // made again at each step, since we know more names than before. returns
  // undefined if some query item can no longer be matched
  private chooseNextQueryItem(
    graphIndex: CodebaseASGIndex,
    queryItems: QueryItem[],
    isQueryItemMatched: readonly boolean[],
    bindings: Bindings,
  ): QueryItemChoice | undefined {
    // nothing is picked yet, so any query item will beat this starting point
    let choice: QueryItemChoice = {
      queryItemIndex: -1,
      candidatePositions: undefined,
      candidateCount: Number.POSITIVE_INFINITY,
    };

    // look over all the query items for the next one to try
    for (const [queryItemIndex, queryItem] of queryItems.entries()) {
      // a query item that's already done is out, and so is one that needs a
      // name we don't have yet
      if (
        isQueryItemMatched[queryItemIndex] ||
        ![...queryItem.requiredNames].every((name) => bindings.has(name))
      ) {
        continue;
      }

      // ask the index how far it can narrow this query item down. if the index
      // can't narrow at all, then every node (or edge) is still possible
      const candidatePositions = this.candidatePositionsFor(
        graphIndex,
        queryItem,
        bindings,
      );
      const candidateCount = candidatePositions
        ? candidatePositions.length
        : graphIndex.size(queryItem.kind);

      // every query item has to be matched eventually. if one already has
      // nothing to match, nothing we do from here can work, so give up now
      if (candidateCount === 0) return undefined;

      // if this is the most constrained query item so far, remember it
      if (candidateCount < choice.candidateCount) {
        choice = { queryItemIndex, candidatePositions, candidateCount };
      }
    }

    return choice;
  }

  // narrow down which nodes or edges could match a query item, without looking
  // at each one. returns undefined if we can't narrow it at all
  private candidatePositionsFor(
    graphIndex: CodebaseASGIndex,
    queryItem: QueryItem,
    bindings: Bindings,
  ): readonly number[] | undefined {
    let fewestPositions: readonly number[] | undefined;

    // a match must satisfy every field, so the list for any single field
    // already contains all the matches. that means we only need to keep the
    // shortest one
    for (const [field, value] of Object.entries(queryItem.shape)) {
      const fieldPositions = this.lookupFieldPositions(
        graphIndex,
        queryItem.kind,
        field,
        value,
        bindings,
      );

      // some fields can't be looked up, and tell us nothing
      if (!fieldPositions) continue;

      // if no node or edge has the field's value, nothing can match the query
      // item, so there's no point looking at other fields
      if (fieldPositions.length === 0) return fieldPositions;

      // otherwise keep this field's list if the list is the shortest so far
      if (!fewestPositions || fieldPositions.length < fewestPositions.length) {
        fewestPositions = fieldPositions;
      }
    }

    return fewestPositions;
  }

  // find which nodes or edges could satisfy one field. an empty list means none
  // can, whereas undefined means the index can't tell
  private lookupFieldPositions(
    graphIndex: CodebaseASGIndex,
    kind: IndexedKind,
    field: string,
    value: unknown,
    bindings: Bindings,
  ): readonly number[] | undefined {
    // if the query gives the value outright, just look it up
    if (isIndexable(value)) return graphIndex.lookup(kind, field, value);

    // the index only holds strings and booleans, so past this point only an
    // operator (like bind or equalsBinding) can be looked up
    if (value === null || typeof value !== "object") return undefined;

    const operatorEntries = Object.entries(value);

    // an operator has exactly one key. anything else is a plain object, which
    // the index doesn't hold
    if (operatorEntries.length !== 1) return undefined;

    const [operator, argument] = operatorEntries[0];

    // if the field refers to a name we already know, the node or edge has to
    // have the name's value, so the value is as good as being given outright
    if (
      (operator === "equalsBinding" || operator === "bind") &&
      typeof argument === "string" &&
      bindings.has(argument)
    ) {
      const boundValue = bindings.get(argument);

      // a name can also hold something like a list, which the index can't look
      // up
      return isIndexable(boundValue)
        ? graphIndex.lookup(kind, field, boundValue)
        : undefined;
    }

    // if the field accepts any of several values, a node or edge with any one
    // of them is possible, so combine them all
    if (
      operator === "oneOf" &&
      Array.isArray(argument) &&
      argument.every(isIndexable)
    ) {
      const unionOfPositions = new Set<number>();

      for (const alternative of argument) {
        for (const position of graphIndex.lookup(kind, field, alternative)) {
          unionOfPositions.add(position);
        }
      }

      return [...unionOfPositions];
    }

    // otherwise, as with contains or a name we don't know yet, we have to check
    // nodes or edges one by one
    return undefined;
  }

  // take a base match and add everything its collections find around it.
  // returns undefined if a required collection doesn't find enough
  private collectCandidate(
    fullCodebaseASG: CodebaseASG,
    topology: CandidateTopology,
    baseNodes: Set<number>,
    baseEdges: Set<number>,
    bindings: Bindings,
  ): { nodes: Set<number>; edges: Set<number> } | undefined {
    // we'll search the collections out of order, so file each collection's
    // results under where the collection was declared
    const collections = topology.collectMatches ?? [];
    const solutionsByCollection = new Map<number, Solution[]>();

    // any required collection can sink the whole match, so search those first
    // and avoid doing optional work we might throw away
    const searchOrder = collections
      .map((collection, position) => ({ collection, position }))
      .sort(
        (a, b) =>
          Number((b.collection.minMatches ?? 0) > 0) -
          Number((a.collection.minMatches ?? 0) > 0),
      );

    // search each collection, starting from what the base match already bound
    for (const { collection, position } of searchOrder) {
      const uniqueSolutions = new Map<string, Solution>();

      // a collection is a small query of its own, so search it the same way
      for (const solution of this.solve(
        fullCodebaseASG,
        buildQueryItems(collection),
        bindings,
      )) {
        // the same nodes and edges can be found more than once, with query
        // items swapping roles. so identify a solution only by what it uses,
        // and count each set of nodes and edges once
        const key = matchKey(new Set(solution.nodes), new Set(solution.edges));
        if (!uniqueSolutions.has(key)) uniqueSolutions.set(key, solution);
      }

      // if the collection found fewer matches than required, reject the base
      // match right away
      if (uniqueSolutions.size < (collection.minMatches ?? 0)) {
        return undefined;
      }

      solutionsByCollection.set(position, [...uniqueSolutions.values()]);
    }

    // every required collection found enough, so merge all the collections'
    // findings into the base match. we go in declared order so the result
    // doesn't depend on how we searched
    const nodes = new Set(baseNodes);
    const edges = new Set(baseEdges);

    for (let position = 0; position < collections.length; position += 1) {
      for (const solution of solutionsByCollection.get(position) ?? []) {
        for (const node of solution.nodes) nodes.add(node);
        for (const edge of solution.edges) edges.add(edge);
      }
    }

    // hand back the full set of graph positions that make up the combined match
    return { nodes, edges };
  }

  /**
   * Dispatches matching to a type-specific helper and compares primitive
   * values directly.
   */
  private matchValue(
    patternValue: unknown,
    candidateValue: unknown,
    bindings: Bindings,
  ): Bindings | undefined {
    if (Array.isArray(patternValue)) {
      return this.matchArrayValue(patternValue, candidateValue, bindings);
    }

    if (patternValue !== null && typeof patternValue === "object") {
      return this.matchObjectValue(patternValue, candidateValue, bindings);
    }

    return patternValue === candidateValue ? bindings : undefined;
  }

  private bindValue(
    name: string,
    value: unknown,
    bindings: Bindings,
  ): Bindings | undefined {
    // a missing property can't be bound or compared
    if (value === undefined) {
      return undefined;
    }

    // we can't know which occurrence of a name will be matched first. if the
    // name already has a value, check the new value against the old one,
    // otherwise bind the name
    if (bindings.has(name)) {
      return isDeepStrictEqual(bindings.get(name), value)
        ? bindings
        : undefined;
    }

    // first time we've seen the name. copy rather than add to the bindings we
    // were given, so abandoning this path leaves nothing behind
    return new Map(bindings).set(name, value);
  }

  /** Recursively matches equal-length arrays. */
  private matchArrayValue(
    patternValue: unknown[],
    candidateValue: unknown,
    bindings: Bindings,
  ): Bindings | undefined {
    if (
      !Array.isArray(candidateValue) ||
      patternValue.length !== candidateValue.length
    ) {
      return undefined;
    }

    let nextBindings = bindings;

    for (let index = 0; index < patternValue.length; index += 1) {
      const matched = this.matchValue(
        patternValue[index],
        candidateValue[index],
        nextBindings,
      );
      if (!matched) return undefined;
      nextBindings = matched;
    }
    return nextBindings;
  }

  /** Matches query operators or recursively matches declared properties. */
  private matchObjectValue(
    patternValue: object,
    candidateValue: unknown,
    bindings: Bindings,
  ): Bindings | undefined {
    const entries = Object.entries(patternValue);

    if (entries.length === 1) {
      const [operator, value] = entries[0];

      // contains and oneOf only ask whether something matches. there may be
      // several ways to, so no single one gets to bind, and the bindings are
      // handed back unchanged
      if (operator === "contains") {
        return Array.isArray(candidateValue) &&
          candidateValue.some(
            (item) => this.matchValue(value, item, bindings) !== undefined,
          )
          ? bindings
          : undefined;
      }

      if (operator === "oneOf") {
        return Array.isArray(value) &&
          value.some(
            (alternative) =>
              this.matchValue(alternative, candidateValue, bindings) !==
              undefined,
          )
          ? bindings
          : undefined;
      }

      // excludes passes if none of the listed values appear in the candidate
      if (operator === "excludes") {
        return Array.isArray(candidateValue) &&
          Array.isArray(value) &&
          value.every((excluded) =>
            candidateValue.every((item) => !isDeepStrictEqual(item, excluded)),
          )
          ? bindings
          : undefined;
      }

      if (operator === "bind" || operator === "equalsBinding") {
        if (typeof value !== "string" || value.length === 0) {
          throw new Error(`Invalid ${operator} binding name`);
        }

        return this.bindValue(value, candidateValue, bindings);
      }
    }

    // if the pattern isn't an operator, match each declared property. the
    // candidate may have others, which we ignore
    if (candidateValue === null || typeof candidateValue !== "object") {
      return undefined;
    }

    let nextBindings = bindings;
    for (const [key, value] of entries) {
      const matched = this.matchValue(
        value,
        (candidateValue as Record<string, unknown>)[key],
        nextBindings,
      );
      if (!matched) return undefined;
      nextBindings = matched;
    }
    return nextBindings;
  }

  /** Checks that two modifier lists contain exactly the same modifiers. */
  protected hasExactlyModifiers(
    modifiers: string[],
    expectedModifiers: string[],
  ): boolean {
    return (
      modifiers.length === expectedModifiers.length &&
      expectedModifiers.every((modifier) => modifiers.includes(modifier))
    );
  }

  abstract candidateVerification(candidateASG: CodebaseASG): boolean;
}
