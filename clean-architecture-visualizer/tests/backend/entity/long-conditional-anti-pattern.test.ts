import { describe, expect, it } from '@jest/globals';
import { PatternsAccess } from '../../../src/data_access/PatternsAccess.js';
import { CodebaseASG } from '../../../src/entity/CodebaseASG.js';
import { CommonPatternFactory } from '../../../src/entity/CommonPatternFactory.js';
import {
  LongConditionalAntiPattern,
  MIN_BRANCHES,
  MIN_COMPLEXITY_SHARE,
  MIN_DISTINCT_BRANCHES,
} from '../../../src/entity/long-conditional-anti-pattern.js';
import type { Pattern } from '../../../src/entity/Pattern.js';
import { PatternId } from '../../../src/entity/PatternId.js';
import { PatternName } from '../../../src/entity/PatternName.js';
import { PatternType } from '../../../src/entity/PatternType.js';
import type {
  CallsEdge,
  CodebaseASGEdge,
} from '../../../src/types/codebaseASGEdges.js';
import type {
  ClassNode,
  CodebaseASGNode,
  IfStatementNode,
  MethodNode,
} from '../../../src/types/codebaseASGNodes.js';
import type { PatternDefinition } from '../../../src/types/patternDefinition.js';
import {
  makeLongConditionalAsg,
  PAY,
  PROCESS,
  SHIP,
  VALIDATE,
} from '../fixtures/long-conditional-asg.js';

// Builds the pattern from the real patterns.json topology.
async function buildPattern(): Promise<Pattern> {
  const [pattern] = await new PatternsAccess(
    new CommonPatternFactory()
  ).buildPatterns([PatternId.LongConditional]);
  return pattern;
}

const methodFqnOf = (candidate: CodebaseASG) =>
  candidate.getNodes().find((node) => node.type === 'METHOD')?.fqn;

describe('Long conditional candidate identification', () => {
  it('finds one candidate per if/else-if chain, with every call made in it', async () => {
    const pattern = await buildPattern();
    const candidates = pattern.candidateIdentification(
      makeLongConditionalAsg()
    );

    expect(candidates.map(methodFqnOf)).toEqual([PAY, SHIP, VALIDATE, PROCESS]);
    const [pay] = candidates;
    expect(pay.getNodes().map((node) => node.type)).toEqual([
      'CLASS',
      'METHOD',
      'IF_STATEMENT',
    ]);
    // HAS_METHOD + HAS_IF_STATEMENT + the five calls inside the chain; the
    // `log()` call after the chain is left out.
    expect(pay.getEdges()).toHaveLength(7);
  });

  it('finds nothing in a method without an if statement', async () => {
    const pattern = await buildPattern();
    const asg = makeLongConditionalAsg();
    const withoutIfs = new CodebaseASG(
      asg.getNodes().filter((node) => node.type !== 'IF_STATEMENT'),
      asg.getEdges()
    );

    expect(pattern.candidateIdentification(withoutIfs)).toEqual([]);
  });

  it('keeps only the long dispatching chain after verification', async () => {
    const pattern = await buildPattern();
    const matches = pattern
      .candidateIdentification(makeLongConditionalAsg())
      .filter((candidate) => pattern.candidateVerification(candidate));

    expect(matches.map(methodFqnOf)).toEqual([PAY]);
  });
});

describe('Long conditional candidate verification', () => {
  const pattern = new LongConditionalAntiPattern({
    id: PatternId.LongConditional,
    metadata: {
      patternName: PatternName.LongConditional,
      patternType: PatternType.AntiPattern,
      description: 'description',
      learningInfo: 'learning info',
    },
    candidateTopologies: [],
  });

  const classNode: ClassNode = {
    type: 'CLASS',
    fqn: 'example.Router',
    name: 'Router',
    packageName: 'example',
    modifiers: ['PUBLIC'],
    supertypeFqns: [],
  };
  // A chain of MIN_BRANCHES branches is MIN_BRANCHES decision points (no
  // `else`), and the method has no other decision points.
  const ifNode: IfStatementNode = {
    type: 'IF_STATEMENT',
    fqn: 'example.Router.route(int)#if@3:5',
    branchCount: MIN_BRANCHES,
    decisionPoints: MIN_BRANCHES,
  };
  const methodNode: MethodNode = {
    type: 'METHOD',
    fqn: 'example.Router.route(int)',
    name: 'route',
    parameterFqns: ['int'],
    returnTypeFqn: 'void',
    modifiers: ['PUBLIC'],
    cyclomaticComplexity: 1 + MIN_BRANCHES,
  };
  const ownership: CodebaseASGEdge[] = [
    { type: 'HAS_METHOD', ownerFqn: classNode.fqn, methodFqn: methodNode.fqn },
    {
      type: 'HAS_IF_STATEMENT',
      methodFqn: methodNode.fqn,
      ifStatementFqn: ifNode.fqn,
    },
  ];
  const call = (
    calledMethodFqn: string,
    branchIndex: number | null,
    overrides: Partial<CallsEdge> = {}
  ): CodebaseASGEdge => ({
    type: 'CALLS',
    callingMethodFqn: methodNode.fqn,
    calledMethodFqn,
    targetObjectFqn: 'example.Handler',
    insideLoop: false,
    insideConditional: true,
    isConstructorCall: false,
    isStaticCall: false,
    ifStatementFqn: ifNode.fqn,
    branchIndex,
    ...overrides,
  });
  /** One call per branch, each to a different handler. */
  const branchCalls = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      call(`example.Handler.handle${index}()`, index)
    );
  const verify = (
    edges: CodebaseASGEdge[],
    nodes: CodebaseASGNode[] = [classNode, methodNode, ifNode]
  ) => pattern.candidateVerification(new CodebaseASG(nodes, edges));

  it('accepts a long chain whose branches each do something different', () => {
    expect(verify([...ownership, ...branchCalls(MIN_BRANCHES)])).toBe(true);
  });

  it(`accepts a chain where ${MIN_DISTINCT_BRANCHES} branches differ and the rest repeat one`, () => {
    const edges = [
      ...ownership,
      ...branchCalls(MIN_DISTINCT_BRANCHES),
      call('example.Handler.handle0()', MIN_DISTINCT_BRANCHES),
    ];

    expect(verify(edges)).toBe(true);
  });

  it.each([
    [
      'a chain with too few branches',
      [classNode, methodNode, { ...ifNode, branchCount: MIN_BRANCHES - 1 }],
    ],
    [
      'a method whose complexity mostly comes from elsewhere',
      [
        classNode,
        // The chain makes up less than MIN_COMPLEXITY_SHARE of the method.
        {
          ...methodNode,
          cyclomaticComplexity:
            1 + Math.ceil(MIN_BRANCHES / MIN_COMPLEXITY_SHARE) + 1,
        },
        ifNode,
      ],
    ],
    [
      'a method with unknown complexity',
      [classNode, { ...methodNode, cyclomaticComplexity: null }, ifNode],
    ],
  ])('rejects %s', (_name, nodes) => {
    expect(verify([...ownership, ...branchCalls(MIN_BRANCHES)], nodes)).toBe(
      false
    );
  });

  it.each([
    [
      'too few branches that do something different',
      branchCalls(MIN_DISTINCT_BRANCHES - 1),
    ],
    [
      'the same method called in every branch',
      Array.from({ length: MIN_BRANCHES }, (_, index) =>
        call('example.Log.log()', index)
      ),
    ],
    [
      'calls in the conditions counted as branches',
      [
        ...branchCalls(MIN_DISTINCT_BRANCHES - 1),
        call('java.lang.String.equals(java.lang.Object)', null),
      ],
    ],
    [
      'constructor calls counted as branches',
      [
        ...branchCalls(MIN_DISTINCT_BRANCHES - 1),
        call('example.Shape.<init>()', MIN_BRANCHES - 1, {
          isConstructorCall: true,
        }),
      ],
    ],
    [
      'calls from another if chain',
      [
        ...branchCalls(MIN_DISTINCT_BRANCHES - 1),
        call('example.Handler.other()', MIN_BRANCHES - 1, {
          ifStatementFqn: 'example.Router.route(int)#if@9:5',
        }),
      ],
    ],
  ])('rejects %s', (_name, calls) => {
    expect(verify([...ownership, ...calls])).toBe(false);
  });

  it.each([
    ['class to method', ownership[1]],
    ['method to chain', ownership[0]],
  ])('rejects a missing %s ownership edge', (_name, remaining) => {
    expect(verify([remaining, ...branchCalls(MIN_BRANCHES)])).toBe(false);
  });

  it('rejects candidates without exactly one class, method, and chain', () => {
    const edges = [...ownership, ...branchCalls(MIN_BRANCHES)];

    expect(verify(edges, [classNode, methodNode])).toBe(false);
    expect(verify(edges, [classNode, methodNode, methodNode])).toBe(false);
    expect(verify(edges, [classNode, methodNode, ifNode, ifNode])).toBe(false);
  });
});

describe('LongConditionalAntiPattern identity', () => {
  const definition: PatternDefinition = {
    id: PatternId.LongConditional,
    metadata: {
      patternName: PatternName.LongConditional,
      patternType: PatternType.AntiPattern,
      description: 'description',
      learningInfo: 'learning info',
    },
    candidateTopologies: [],
  };

  it('is built by the factory for its ID', async () => {
    const pattern = await new CommonPatternFactory().create(
      PatternId.LongConditional,
      definition
    );

    expect(pattern).toBeInstanceOf(LongConditionalAntiPattern);
  });

  it.each([
    ['ID', { ...definition, id: PatternId.Singleton }],
    [
      'name',
      {
        ...definition,
        metadata: {
          ...definition.metadata,
          patternName: PatternName.Singleton,
        },
      },
    ],
    [
      'type',
      {
        ...definition,
        metadata: {
          ...definition.metadata,
          patternType: PatternType.DesignPattern,
        },
      },
    ],
  ])('rejects data with the wrong pattern %s', (field, data) => {
    expect(() => new LongConditionalAntiPattern(data)).toThrow(
      `Invalid pattern ${field}`
    );
  });

  it('tells the user to use the Strategy Pattern', async () => {
    const pattern = await buildPattern();

    expect(pattern.data.metadata.patternType).toBe(PatternType.AntiPattern);
    expect(pattern.data.metadata.learningInfo).toContain('Strategy Pattern');
  });
});
