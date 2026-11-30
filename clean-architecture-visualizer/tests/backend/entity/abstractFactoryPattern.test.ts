import { describe, expect, it } from '@jest/globals';
import { PatternsAccess } from '../../../src/data_access/PatternsAccess.js';
import { CodebaseASG } from '../../../src/entity/CodebaseASG.js';
import { CommonPatternFactory } from '../../../src/entity/CommonPatternFactory.js';
import { PatternId } from '../../../src/entity/PatternId.js';
import { PatternName } from '../../../src/entity/PatternName.js';
import { PatternType } from '../../../src/entity/PatternType.js';
import type { CodebaseASGEdge } from '../../../src/types/codebaseASGEdges.js';
import type { CodebaseASGNode } from '../../../src/types/codebaseASGNodes.js';
import type { PatternDefinition } from '../../../src/types/patternDefinition.js';

const abstractFactoryDefinition: PatternDefinition = {
  id: PatternId.AbstractFactory,
  metadata: {
    patternName: PatternName.AbstractFactory,
    patternType: PatternType.DesignPattern,
    description: 'description',
    learningInfo: 'learning info',
  },
  candidateTopologies: [],
};

interface GraphOptions {
  factoryAMethodAReturn?: string;
  publicProducts?: boolean;
  crossFamilyConstruction?: boolean;
}

function graph(options: GraphOptions = {}): CodebaseASG {
  const {
    factoryAMethodAReturn = 'ui.ProductA',
    publicProducts = false,
    crossFamilyConstruction = false,
  } = options;
  const productModifiers: ('PUBLIC' | 'FINAL')[] = publicProducts
    ? ['PUBLIC', 'FINAL']
    : ['FINAL'];
  const oneProductATarget = crossFamilyConstruction
    ? 'ui.two.TwoProductA.TwoProductA()'
    : 'ui.one.OneProductA.OneProductA()';
  const nodes: CodebaseASGNode[] = [
    { type: 'INTERFACE', fqn: 'ui.Factory', name: 'Factory', packageName: 'ui', modifiers: ['PUBLIC'] },
    { type: 'METHOD', fqn: 'ui.Factory.makeA()', name: 'makeA', parameterFqns: [], returnTypeFqn: 'ui.ProductA', modifiers: [] },
    { type: 'METHOD', fqn: 'ui.Factory.makeB()', name: 'makeB', parameterFqns: [], returnTypeFqn: 'ui.ProductB', modifiers: [] },
    { type: 'CLASS', fqn: 'ui.one.FamilyOneFactory', name: 'FamilyOneFactory', packageName: 'ui.one', modifiers: ['PUBLIC', 'FINAL'] },
    { type: 'CLASS', fqn: 'ui.two.FamilyTwoFactory', name: 'FamilyTwoFactory', packageName: 'ui.two', modifiers: ['PUBLIC', 'FINAL'] },
    { type: 'INTERFACE', fqn: 'ui.ProductA', name: 'ProductA', packageName: 'ui', modifiers: ['PUBLIC'] },
    { type: 'INTERFACE', fqn: 'ui.ProductB', name: 'ProductB', packageName: 'ui', modifiers: ['PUBLIC'] },
    { type: 'CLASS', fqn: 'ui.one.OneProductA', name: 'OneProductA', packageName: 'ui.one', modifiers: productModifiers },
    { type: 'CLASS', fqn: 'ui.one.OneProductB', name: 'OneProductB', packageName: 'ui.one', modifiers: productModifiers },
    { type: 'CLASS', fqn: 'ui.two.TwoProductA', name: 'TwoProductA', packageName: 'ui.two', modifiers: productModifiers },
    { type: 'CLASS', fqn: 'ui.two.TwoProductB', name: 'TwoProductB', packageName: 'ui.two', modifiers: productModifiers },
    { type: 'METHOD', fqn: 'ui.one.FamilyOneFactory.makeA()', name: 'makeA', parameterFqns: [], returnTypeFqn: factoryAMethodAReturn, modifiers: ['PUBLIC'] },
    { type: 'METHOD', fqn: 'ui.one.FamilyOneFactory.makeB()', name: 'makeB', parameterFqns: [], returnTypeFqn: 'ui.ProductB', modifiers: ['PUBLIC'] },
    { type: 'METHOD', fqn: 'ui.two.FamilyTwoFactory.makeA()', name: 'makeA', parameterFqns: [], returnTypeFqn: 'ui.ProductA', modifiers: ['PUBLIC'] },
    { type: 'METHOD', fqn: 'ui.two.FamilyTwoFactory.makeB()', name: 'makeB', parameterFqns: [], returnTypeFqn: 'ui.ProductB', modifiers: ['PUBLIC'] },
    { type: 'METHOD', fqn: 'ui.ProductA.render()', name: 'render', parameterFqns: [], returnTypeFqn: 'String', modifiers: [] },
    { type: 'METHOD', fqn: 'ui.ProductB.mark()', name: 'mark', parameterFqns: [], returnTypeFqn: 'String', modifiers: [] },
    { type: 'METHOD', fqn: 'ui.one.OneProductA.render()', name: 'render', parameterFqns: [], returnTypeFqn: 'String', modifiers: ['PUBLIC'] },
    { type: 'METHOD', fqn: 'ui.one.OneProductB.mark()', name: 'mark', parameterFqns: [], returnTypeFqn: 'String', modifiers: ['PUBLIC'] },
    { type: 'METHOD', fqn: 'ui.two.TwoProductA.render()', name: 'render', parameterFqns: [], returnTypeFqn: 'String', modifiers: ['PUBLIC'] },
    { type: 'METHOD', fqn: 'ui.two.TwoProductB.mark()', name: 'mark', parameterFqns: [], returnTypeFqn: 'String', modifiers: ['PUBLIC'] },
  ];

  const edges: CodebaseASGEdge[] = [
    { type: 'HAS_METHOD', ownerFqn: 'ui.Factory', methodFqn: 'ui.Factory.makeA()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.Factory', methodFqn: 'ui.Factory.makeB()' },
    { type: 'IMPLEMENTS', interfaceFqn: 'ui.Factory', implementingClassFqn: 'ui.one.FamilyOneFactory' },
    { type: 'IMPLEMENTS', interfaceFqn: 'ui.Factory', implementingClassFqn: 'ui.two.FamilyTwoFactory' },
    { type: 'IMPLEMENTS', interfaceFqn: 'ui.ProductA', implementingClassFqn: 'ui.one.OneProductA' },
    { type: 'IMPLEMENTS', interfaceFqn: 'ui.ProductA', implementingClassFqn: 'ui.two.TwoProductA' },
    { type: 'IMPLEMENTS', interfaceFqn: 'ui.ProductB', implementingClassFqn: 'ui.one.OneProductB' },
    { type: 'IMPLEMENTS', interfaceFqn: 'ui.ProductB', implementingClassFqn: 'ui.two.TwoProductB' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.one.FamilyOneFactory', methodFqn: 'ui.one.FamilyOneFactory.makeA()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.one.FamilyOneFactory', methodFqn: 'ui.one.FamilyOneFactory.makeB()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.two.FamilyTwoFactory', methodFqn: 'ui.two.FamilyTwoFactory.makeA()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.two.FamilyTwoFactory', methodFqn: 'ui.two.FamilyTwoFactory.makeB()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.ProductA', methodFqn: 'ui.ProductA.render()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.ProductB', methodFqn: 'ui.ProductB.mark()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.one.OneProductA', methodFqn: 'ui.one.OneProductA.render()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.one.OneProductB', methodFqn: 'ui.one.OneProductB.mark()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.two.TwoProductA', methodFqn: 'ui.two.TwoProductA.render()' },
    { type: 'HAS_METHOD', ownerFqn: 'ui.two.TwoProductB', methodFqn: 'ui.two.TwoProductB.mark()' },
    { type: 'CALLS', callingMethodFqn: 'ui.one.FamilyOneFactory.makeA()', calledMethodFqn: oneProductATarget, targetObjectFqn: null, insideLoop: false, insideConditional: false, isConstructorCall: true },
    { type: 'CALLS', callingMethodFqn: 'ui.one.FamilyOneFactory.makeB()', calledMethodFqn: 'ui.one.OneProductB.OneProductB()', targetObjectFqn: null, insideLoop: false, insideConditional: false, isConstructorCall: true },
    { type: 'CALLS', callingMethodFqn: 'ui.two.FamilyTwoFactory.makeA()', calledMethodFqn: 'ui.two.TwoProductA.TwoProductA()', targetObjectFqn: null, insideLoop: false, insideConditional: false, isConstructorCall: true },
    { type: 'CALLS', callingMethodFqn: 'ui.two.FamilyTwoFactory.makeB()', calledMethodFqn: 'ui.two.TwoProductB.TwoProductB()', targetObjectFqn: null, insideLoop: false, insideConditional: false, isConstructorCall: true },
  ];
  return new CodebaseASG(nodes, edges);
}

describe('Abstract Factory identification and verification', () => {
  it('identifies and accepts a valid two-family Abstract Factory', async () => {
    const [pattern] = await new PatternsAccess(new CommonPatternFactory()).buildPatterns([
      PatternId.AbstractFactory,
    ]);
    const candidates = pattern.candidateIdentification(graph());
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.some((candidate) => pattern.candidateVerification(candidate))).toBe(true);
  });

  it('rejects a concrete factory method with the wrong abstract return type', async () => {
    const [pattern] = await new PatternsAccess(new CommonPatternFactory()).buildPatterns([
      PatternId.AbstractFactory,
    ]);
    const candidates = pattern.candidateIdentification(graph({ factoryAMethodAReturn: 'P.WrongProduct' }));
    expect(candidates).toHaveLength(0);
  });

  it('accepts family products regardless of their visibility modifiers', async () => {
    const [pattern] = await new PatternsAccess(new CommonPatternFactory()).buildPatterns([
      PatternId.AbstractFactory,
    ]);
    const candidates = pattern.candidateIdentification(graph({ publicProducts: true }));
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.some((candidate) => pattern.candidateVerification(candidate))).toBe(true);
  });

  it('rejects a factory that constructs another family\'s product', async () => {
    const [pattern] = await new PatternsAccess(new CommonPatternFactory()).buildPatterns([
      PatternId.AbstractFactory,
    ]);
    const candidates = pattern.candidateIdentification(graph({ crossFamilyConstruction: true }));
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((candidate) => !pattern.candidateVerification(candidate))).toBe(true);
  });

  it('constructs the registered Abstract Factory entity', async () => {
    const pattern = await new CommonPatternFactory().create(
      PatternId.AbstractFactory,
      abstractFactoryDefinition
    );
    expect(pattern.data.metadata.patternName).toBe(PatternName.AbstractFactory);
  });
});
