import { CodebaseASG } from '../../../src/entity/CodebaseASG.js';
import type { CodebaseASGEdge } from '../../../src/types/codebaseASGEdges.js';
import type { CodebaseASGNode } from '../../../src/types/codebaseASGNodes.js';

// Shaped like the JavaParser CLI's real output for a `Payment` class with four
// if/else-if chains. Only `pay` is a long conditional; each other method fails
// one verification rule:
// - pay:      4 branches, each calling a different `Card` method       (match)
// - ship:     only 3 branches                                     (too short)
// - validate: 4 branches that all just call `log()`       (no distinct work)
// - process:  4-branch chain, but most complexity comes from loops elsewhere
export const PAY = 'app.Payment.pay(java.lang.String, int)';
export const SHIP = 'app.Payment.ship(int)';
export const VALIDATE = 'app.Payment.validate(int)';
export const PROCESS = 'app.Payment.process(int)';

const ifFqn = (methodFqn: string) => `${methodFqn}#if@5:5`;

const method = (fqn: string, cyclomaticComplexity: number) => ({
  type: 'METHOD',
  fqn,
  name: fqn.slice('app.Payment.'.length, fqn.indexOf('(')),
  returnTypeFqn: 'void',
  parameterFqns: [],
  modifiers: ['PUBLIC'],
  cyclomaticComplexity,
});

const ifStatement = (
  methodFqn: string,
  branchCount: number,
  decisionPoints: number
) => ({ type: 'IF_STATEMENT', fqn: ifFqn(methodFqn), branchCount, decisionPoints });

const nodes = [
  {
    type: 'CLASS',
    fqn: 'app.Payment',
    name: 'Payment',
    packageName: 'app',
    modifiers: ['PUBLIC'],
  },
  {
    type: 'FIELD',
    fqn: 'app.Payment.card',
    name: 'card',
    typeFqn: 'app.Card',
    modifiers: ['PRIVATE'],
  },
  method(PAY, 6),
  ifStatement(PAY, 4, 4),
  method(SHIP, 3),
  ifStatement(SHIP, 3, 2),
  method(VALIDATE, 4),
  ifStatement(VALIDATE, 4, 3),
  method(PROCESS, 12),
  ifStatement(PROCESS, 4, 3),
  {
    type: 'CLASS',
    fqn: 'app.Card',
    name: 'Card',
    packageName: 'app',
    modifiers: [],
  },
] as unknown as CodebaseASGNode[];

/** A call from `methodFqn`; `branchIndex` null means it's in a condition. */
const call = (
  methodFqn: string,
  calledMethodFqn: string,
  branchIndex: number | null,
  inChain = true
): CodebaseASGEdge => ({
  type: 'CALLS',
  callingMethodFqn: methodFqn,
  calledMethodFqn,
  targetObjectFqn: 'app.Card',
  insideLoop: false,
  insideConditional: inChain,
  isConstructorCall: false,
  isStaticCall: false,
  ifStatementFqn: inChain ? ifFqn(methodFqn) : null,
  branchIndex,
});

const owns = (methodFqn: string): CodebaseASGEdge[] => [
  { type: 'HAS_METHOD', ownerFqn: 'app.Payment', methodFqn },
  {
    type: 'HAS_IF_STATEMENT',
    methodFqn,
    ifStatementFqn: ifFqn(methodFqn),
  },
];

const edges: CodebaseASGEdge[] = [
  { type: 'HAS_FIELD', ownerFqn: 'app.Payment', fieldFqn: 'app.Payment.card' },
  ...[PAY, SHIP, VALIDATE, PROCESS].flatMap(owns),
  // `kind.equals(...)` in the conditions: part of the chain, but in no branch.
  call(PAY, 'java.lang.String.equals(java.lang.Object)', null),
  call(PAY, 'app.Card.chargeCash(int)', 0),
  call(PAY, 'app.Card.chargeCrypto(int)', 1),
  call(PAY, 'app.Card.chargePaypal(int)', 2),
  call(PAY, 'app.Card.chargeCard(int)', 3),
  call(PAY, 'app.Card.log()', null, false), // after the chain
  call(SHIP, 'app.Card.a()', 0),
  call(SHIP, 'app.Card.b()', 1),
  call(SHIP, 'app.Card.c()', 2),
  ...[0, 1, 2, 3].map((branch) => call(VALIDATE, 'app.Card.log()', branch)),
  call(PROCESS, 'app.Card.a()', 0),
  call(PROCESS, 'app.Card.b()', 1),
  call(PROCESS, 'app.Card.c()', 2),
  call(PROCESS, 'app.Card.d()', 3),
];

export const makeLongConditionalAsg = () => new CodebaseASG(nodes, edges);
