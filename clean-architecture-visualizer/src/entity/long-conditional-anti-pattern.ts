import type { CodebaseASGEdge } from '../types/codebaseASGEdges.js';
import type {
  ClassNode,
  IfStatementNode,
  MethodNode,
} from '../types/codebaseASGNodes.js';
import type { PatternDefinition } from '../types/patternDefinition.js';
import type { CodebaseASG } from './CodebaseASG.js';
import { Pattern } from './Pattern.js';
import { PatternId } from './PatternId.js';
import { PatternName } from './PatternName.js';
import { PatternType } from './PatternType.js';

/** The fewest branches (counting a final `else`) for a chain to be long. */
export const MIN_BRANCHES = 4;

/**
 * The fewest branches that must do something different from each other. Guard
 * chains whose branches all do the same thing (e.g. log, return) are not
 * choosing between behaviours, so Strategy would not help.
 */
export const MIN_DISTINCT_BRANCHES = 3;

/**
 * The smallest share of the method's decision points (cyclomatic complexity
 * minus one) that must come from the chain. Below this, the method's
 * complexity mostly lives elsewhere and the chain is not its main problem.
 */
export const MIN_COMPLEXITY_SHARE = 0.5;

export class LongConditionalAntiPattern extends Pattern {
  constructor(data: PatternDefinition) {
    if (data.id !== PatternId.LongConditional) {
      throw new Error(
        `Invalid pattern ID for LongConditionalAntiPattern: ${data.id}`
      );
    }

    if (data.metadata.patternName !== PatternName.LongConditional) {
      throw new Error(
        `Invalid pattern name for LongConditionalAntiPattern: ${data.metadata.patternName}`
      );
    }

    if (data.metadata.patternType !== PatternType.AntiPattern) {
      throw new Error(
        `Invalid pattern type for LongConditionalAntiPattern: ${data.metadata.patternType}`
      );
    }

    super(data);
  }

  /**
   * Accepts a class method's if/else-if chain that is long, dispatches to
   * distinct behaviours, and is the main source of the method's complexity.
   */
  candidateVerification(candidateAsg: CodebaseASG): boolean {
    const nodes = candidateAsg.getNodes();
    const edges = candidateAsg.getEdges();
    if (nodes.length !== 3) {
      return false;
    }

    const classNode = nodes.find(
      (node): node is ClassNode => node.type === 'CLASS'
    );
    const methodNode = nodes.find(
      (node): node is MethodNode => node.type === 'METHOD'
    );
    const ifNode = nodes.find(
      (node): node is IfStatementNode => node.type === 'IF_STATEMENT'
    );
    if (!classNode || !methodNode || !ifNode) {
      return false;
    }

    return (
      this.hasOwnershipEdges(edges, classNode, methodNode, ifNode) &&
      ifNode.branchCount >= MIN_BRANCHES &&
      this.countDistinctBranches(edges, methodNode, ifNode) >=
        MIN_DISTINCT_BRANCHES &&
      this.complexityShare(methodNode, ifNode) >= MIN_COMPLEXITY_SHARE
    );
  }

  /** Confirms the class owns the method and the method owns the chain. */
  private hasOwnershipEdges(
    edges: CodebaseASGEdge[],
    classNode: ClassNode,
    methodNode: MethodNode,
    ifNode: IfStatementNode
  ): boolean {
    const ownsMethod = edges.some(
      (edge) =>
        edge.type === 'HAS_METHOD' &&
        edge.ownerFqn === classNode.fqn &&
        edge.methodFqn === methodNode.fqn
    );
    const ownsChain = edges.some(
      (edge) =>
        edge.type === 'HAS_IF_STATEMENT' &&
        edge.methodFqn === methodNode.fqn &&
        edge.ifStatementFqn === ifNode.fqn
    );
    return ownsMethod && ownsChain;
  }

  /**
   * Counts branches that call a different set of methods than every other
   * branch. Calls in the conditions (e.g. `kind.equals("cash")`) and
   * constructor calls are ignored, as they don't show what a branch does.
   */
  private countDistinctBranches(
    edges: CodebaseASGEdge[],
    methodNode: MethodNode,
    ifNode: IfStatementNode
  ): number {
    const callsByBranch = new Map<number, Set<string>>();

    for (const edge of edges) {
      if (
        edge.type === 'CALLS' &&
        edge.callingMethodFqn === methodNode.fqn &&
        edge.ifStatementFqn === ifNode.fqn &&
        edge.branchIndex !== null &&
        !edge.isConstructorCall
      ) {
        const calls = callsByBranch.get(edge.branchIndex) ?? new Set();
        callsByBranch.set(edge.branchIndex, calls.add(edge.calledMethodFqn));
      }
    }

    // Two branches behave the same when they call the same set of methods.
    const behaviours = [...callsByBranch.values()].map((calls) =>
      [...calls].sort().join('|')
    );
    return new Set(behaviours).size;
  }

  /**
   * The fraction of the method's decision points that come from the chain.
   * Returns 0 when the method's complexity is unknown, so it is rejected.
   */
  private complexityShare(
    methodNode: MethodNode,
    ifNode: IfStatementNode
  ): number {
    const methodDecisionPoints = (methodNode.cyclomaticComplexity ?? 0) - 1;
    return methodDecisionPoints > 0
      ? ifNode.decisionPoints / methodDecisionPoints
      : 0;
  }
}
