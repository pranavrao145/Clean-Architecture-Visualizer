import type { CodebaseASGEdge } from "../types/codebaseASGEdges.js";
import type { CodebaseASGNode } from "../types/codebaseASGNodes.js";

export type IndexedKind = "node" | "edge";

const EMPTY: readonly number[] = [];

function isIndexable(value: unknown): value is string | boolean {
  return typeof value === "string" || typeof value === "boolean";
}

// a null character separates the parts, since no field name contains one
function indexKey(field: string, value: string | boolean): string {
  return `${field}\u0000${typeof value}:${value}`;
}

// this index is a hash that maps every top-level string or boolean property in
// nodes or edges (type, fqn, ownerFqn, calledMethodFqn, ...) to the ascending
// positions of the nodes or edges that have it
//
// EXAMPLE STRUCTURE (\0 is the separator):
//
//   nodes = [
//     { type: "CLASS", fqn: "shop.OrderService" },
//     { type: "METHOD", fqn: "shop.OrderService.place" },
//     { type: "CLASS", fqn: "shop.Mailer" },
//   ]
//   edges = [
//     { type: "HAS_METHOD", ownerFqn: "shop.OrderService", methodFqn: "shop.OrderService.place" },
//   ]
//
//   nodeEntries = {
//     "type\0string:CLASS"                         -> [0, 2],
//     "type\0string:METHOD"                        -> [1],
//     "fqn\0string:shop.OrderService"              -> [0],
//     "fqn\0string:shop.OrderService.place"        -> [1],
//     "fqn\0string:shop.Mailer"                    -> [2],
//   }
//   edgeEntries = {
//     "type\0string:HAS_METHOD"                    -> [0],
//     "ownerFqn\0string:shop.OrderService"         -> [0],
//     "methodFqn\0string:shop.OrderService.place"  -> [0],
//   }
export class CodebaseASGIndex {
  private readonly nodeEntries: Map<string, number[]>;
  private readonly edgeEntries: Map<string, number[]>;

  readonly nodeCount: number;
  readonly edgeCount: number;

  constructor(nodes: CodebaseASGNode[], edges: CodebaseASGEdge[]) {
    this.nodeCount = nodes.length;
    this.edgeCount = edges.length;

    this.nodeEntries = CodebaseASGIndex.build(nodes);
    this.edgeEntries = CodebaseASGIndex.build(edges);
  }

  private static build(elements: readonly object[]): Map<string, number[]> {
    const entries = new Map<string, number[]>();

    elements.forEach((element, position) => {
      for (const [field, value] of Object.entries(element)) {
        if (!isIndexable(value)) continue;

        const key = indexKey(field, value);
        const existingBucket = entries.get(key);

        // put the position into the existing bucket, or create a new bucket if
        // it doesn't exist
        if (existingBucket) existingBucket.push(position);
        else entries.set(key, [position]);
      }
    });

    return entries;
  }

  // positions whose `field` strictly equals `value`, in ascending order
  lookup(
    kind: IndexedKind,
    field: string,
    value: string | boolean,
  ): readonly number[] {
    const entries = kind === "node" ? this.nodeEntries : this.edgeEntries;

    return entries.get(indexKey(field, value)) ?? EMPTY;
  }

  size(kind: IndexedKind): number {
    return kind === "node" ? this.nodeCount : this.edgeCount;
  }
}

export { isIndexable };
