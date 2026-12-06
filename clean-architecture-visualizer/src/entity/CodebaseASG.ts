import type { CodebaseASGEdge } from '../types/codebaseASGEdges.js';
import type { CodebaseASGNode } from '../types/codebaseASGNodes.js';
import { CodebaseASGIndex } from './CodebaseASGIndex.js';

export class CodebaseASG {
  private readonly nodes: CodebaseASGNode[];
  private readonly edges: CodebaseASGEdge[];

  constructor(nodes: CodebaseASGNode[], edges: CodebaseASGEdge[]) {
    this.nodes = nodes;
    this.edges = edges;
  }

  private index?: CodebaseASGIndex;

  // built on first use, then cached for subsequent calls
  getIndex(): CodebaseASGIndex {
    this.index ??= new CodebaseASGIndex(this.nodes, this.edges);
    return this.index;
  }

  getNodes(): CodebaseASGNode[] {
    return this.nodes;
  }

  getEdges(): CodebaseASGEdge[] {
    return this.edges;
  }
}
