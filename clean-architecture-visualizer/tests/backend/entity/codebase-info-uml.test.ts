import { describe, expect, it } from '@jest/globals';
import { CodebaseASG } from '../../../src/entity/CodebaseASG.js';
import { CodebaseInfoUML } from '../../../src/entity/codebase-info-uml.js';
import { Pattern } from '../../../src/entity/Pattern.js';
import { PatternId } from '../../../src/entity/PatternId.js';
import { PatternName } from '../../../src/entity/PatternName.js';
import { PatternType } from '../../../src/entity/PatternType.js';
import { SimplifiedView } from '../../../src/entity/SimplifiedView.js';
import { SimplifiedInstanceView } from '../../../src/entity/SimplifiedInstanceView.js';
import type { SimplifiedInstanceViewFactory } from '../../../src/entity/SimplifiedInstanceViewFactory.js';
import type { UmlClass } from '../../../src/types/codebase-info-uml.js';
import { makeSingletonASG } from '../fixtures/singleton-asg.js';

class TestPattern extends Pattern {
  candidateVerification(): boolean {
    return true;
  }
}

const pattern = new TestPattern({
  id: PatternId.Singleton,
  metadata: {
    patternName: PatternName.Singleton,
    patternType: PatternType.DesignPattern,
    description: 'What it is',
    learningInfo: 'When to use it',
  },
  candidateTopologies: [{ nodes: [], edges: [] }],
});

// The same pattern, but its instances ask for the circle simplified view.
const circlePattern = new TestPattern({
  id: PatternId.Singleton,
  metadata: {
    patternName: PatternName.Singleton,
    patternType: PatternType.DesignPattern,
    description: 'What it is',
    learningInfo: 'When to use it',
    simplifiedView: SimplifiedView.Circle,
  },
  candidateTopologies: [{ nodes: [], edges: [] }],
});

// The nodes and edges of the singleton in the fixture.
const singletonCandidate = () => {
  const asg = makeSingletonASG();
  return new CodebaseASG(
    asg.getNodes().slice(0, 3),
    asg.getEdges().slice(0, 2)
  );
};

const classNamed = (uml: CodebaseInfoUML, name: string) => {
  const umlClass = uml.getClasses().find((c) => c.name === name);
  if (!umlClass) throw new Error(`No class named ${name}`);
  return umlClass;
};

describe('CodebaseInfoUML', () => {
  it('builds a box for every class, interface, and enum', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), []);

    expect(uml.getClasses().map((c) => [c.name, c.kind])).toEqual([
      ['Logger', 'class'],
      ['Report', 'class'],
      ['Printable', 'interface'],
      ['Level', 'enum'],
    ]);
  });

  it('writes members in UML notation and as Java declarations', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), []);
    const logger = classNamed(uml, 'Logger');

    expect(logger.codeText).toBe('public class Logger {');
    expect(logger.members.map((m) => m.umlText)).toEqual([
      '- instance: Logger {static}',
      '+ getInstance(): Logger {static}',
      '+ log(String, int, List<String>): void',
    ]);
    expect(logger.members.map((m) => m.codeText)).toEqual([
      'private static Logger instance;',
      'public static Logger getInstance();',
      'public void log(String, int, List<String>);',
    ]);
  });

  it('treats interface members with no modifier as public', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), []);

    expect(classNamed(uml, 'Printable').members[0].umlText).toBe(
      '+ print(): void'
    );
  });

  it('does not display inherited method edges as declared members', () => {
    const asg = new CodebaseASG(
      [
        { type: 'INTERFACE', fqn: 'Parent', name: 'Parent', packageName: '', modifiers: [] },
        { type: 'INTERFACE', fqn: 'Child', name: 'Child', packageName: '', modifiers: [] },
        { type: 'METHOD', fqn: 'Parent.run()', name: 'run', parameterFqns: [], returnTypeFqn: 'void', modifiers: [] },
      ],
      [
        { type: 'HAS_METHOD', ownerFqn: 'Parent', methodFqn: 'Parent.run()' },
        { type: 'HAS_METHOD', ownerFqn: 'Child', methodFqn: 'Parent.run()', isInherited: true },
      ]
    );
    const uml = new CodebaseInfoUML(asg, []);
    expect(classNamed(uml, 'Parent').members).toHaveLength(1);
    expect(classNamed(uml, 'Child').members).toHaveLength(0);
  });

  it('lists enum constants as members', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), []);

    expect(classNamed(uml, 'Level').members.map((m) => m.umlText)).toEqual([
      'LOW',
      'HIGH',
    ]);
  });

  it('accepts parameters sent as an array, as the ASG type declares', () => {
    const asg = new CodebaseASG(
      [
        {
          type: 'CLASS',
          fqn: 'a.A',
          name: 'A',
          packageName: 'a',
          modifiers: [],
          supertypeFqns: [],
        },
        {
          type: 'METHOD',
          fqn: 'a.A.m()',
          name: 'm',
          returnTypeFqn: 'void',
          parameterFqns: ['java.lang.String', 'int'],
          modifiers: ['PUBLIC'],
        },
      ],
      [{ type: 'HAS_METHOD', ownerFqn: 'a.A', methodFqn: 'a.A.m()' }]
    );

    expect(
      new CodebaseInfoUML(asg, []).getClasses()[0].members[0].umlText
    ).toBe('+ m(String, int): void');
  });

  it('lists only declared methods, not inherited ones', () => {
    const method = (fqn: string, name: string) => ({
      type: 'METHOD' as const,
      fqn,
      name,
      returnTypeFqn: 'void',
      parameterFqns: [],
      modifiers: ['PUBLIC' as const],
    });
    const asg = new CodebaseASG(
      [
        { type: 'CLASS', fqn: 'a.View', name: 'View', packageName: 'a', modifiers: [], supertypeFqns: [] },
        method('a.View.draw()', 'draw'),
        method('javax.swing.JPanel.updateUI()', 'updateUI'),
      ],
      [
        { type: 'HAS_METHOD', ownerFqn: 'a.View', methodFqn: 'a.View.draw()', isInherited: false },
        {
          type: 'HAS_METHOD',
          ownerFqn: 'a.View',
          methodFqn: 'javax.swing.JPanel.updateUI()',
          isInherited: true,
        },
      ]
    );

    expect(
      new CodebaseInfoUML(asg, []).getClasses()[0].members.map((m) => m.fqn)
    ).toEqual(['a.View.draw()']);
  });

  it('resolves simple names into arrows and skips outside types', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), []);

    expect(uml.getRelationships().map((r) => r.id)).toEqual([
      'association:app.Report->app.Logger',
      'implements:app.Report->app.Printable',
    ]);
  });

  it('draws no arrow for a simple name that two classes share', () => {
    const asg = new CodebaseASG(
      [
        {
          type: 'CLASS',
          fqn: 'a.Same',
          name: 'Same',
          packageName: 'a',
          modifiers: [],
          supertypeFqns: [],
        },
        {
          type: 'CLASS',
          fqn: 'b.Same',
          name: 'Same',
          packageName: 'b',
          modifiers: [],
          supertypeFqns: [],
        },
        {
          type: 'CLASS',
          fqn: 'a.Child',
          name: 'Child',
          packageName: 'a',
          modifiers: [],
          supertypeFqns: [],
        },
      ],
      [{ type: 'EXTENDS', parentClassFqn: 'Same', childClassFqn: 'a.Child' }]
    );

    expect(new CodebaseInfoUML(asg, []).getRelationships()).toEqual([]);
  });

  it('marks exactly the elements a pattern match covers', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), [
      { pattern, candidateAsg: singletonCandidate() },
    ]);
    const logger = classNamed(uml, 'Logger');

    expect(logger.patternInstanceIds).toEqual(['singleton-0']);
    expect(logger.members.map((m) => m.patternInstanceIds)).toEqual([
      ['singleton-0'],
      ['singleton-0'],
      [],
    ]);
    expect(classNamed(uml, 'Report').patternInstanceIds).toEqual([]);
  });

  it('marks an arrow that a pattern match covers', () => {
    const asg = makeSingletonASG();
    const implementsEdge = asg
      .getEdges()
      .filter((edge) => edge.type === 'IMPLEMENTS');
    const uml = new CodebaseInfoUML(asg, [
      { pattern, candidateAsg: new CodebaseASG([], implementsEdge) },
    ]);

    expect(
      uml.getRelationships().map((r) => [r.kind, r.patternInstanceIds])
    ).toEqual([
      ['association', []],
      ['implements', ['singleton-0']],
    ]);
  });

  it('summarizes each pattern instance with its learning information', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), [
      { pattern, candidateAsg: singletonCandidate() },
    ]);

    expect(uml.getPatternInstances()).toEqual([
      {
        id: 'singleton-0',
        patternId: 'singleton',
        patternName: 'Singleton',
        patternType: 'Design Pattern',
        description: 'What it is',
        learningInfo: 'When to use it',
        classFqns: ['app.Logger'],
        memberFqns: ['app.Logger.instance', 'app.Logger.getInstance()'],
      },
    ]);
  });

  it('keeps the detailed diagram when no instance declares a simplified view', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), [
      { pattern, candidateAsg: singletonCandidate() },
    ]);

    expect(uml.getSimplifiedClasses()).toEqual(uml.getClasses());
    expect(uml.getSimplifiedRelationships()).toEqual(
      uml.getRelationships()
    );
  });

  it('collapses an opted-in instance and re-points crossing arrows', () => {
    const uml = new CodebaseInfoUML(makeSingletonASG(), [
      { pattern: circlePattern, candidateAsg: singletonCandidate() },
    ]);

    const circle = uml
      .getSimplifiedClasses()
      .find((c) => c.simplifiedView === SimplifiedView.Circle);
    expect(circle).toMatchObject({
      fqn: 'circle:singleton-0',
      name: 'Singleton',
      kind: 'circle',
      patternInstanceIds: ['singleton-0'],
    });
    expect(
      uml.getSimplifiedClasses().map((c) => c.fqn)
    ).not.toContain('app.Logger');
    expect(uml.getSimplifiedRelationships().map((r) => r.id)).toEqual([
      'association:app.Report->circle:singleton-0',
      'implements:app.Report->app.Printable',
    ]);
    // The re-pointed arrow inherits the collapsed node's instance.
    expect(uml.getSimplifiedRelationships()[0].patternInstanceIds).toEqual([
      'singleton-0',
    ]);
  });

  it('drops arrows inside a collapsed instance', () => {
    const classNode = (fqn: string) => ({
      type: 'CLASS' as const,
      fqn,
      name: fqn.split('.').pop() as string,
      packageName: fqn.split('.').slice(0, -1).join('.'),
      modifiers: [],
      supertypeFqns: [],
    });
    const fieldNode = (fqn: string, typeFqn: string) => ({
      type: 'FIELD' as const,
      fqn,
      name: fqn.split('.').pop() as string,
      typeFqn,
      modifiers: [],
    });
    const hasField = (ownerFqn: string, fieldFqn: string) => ({
      type: 'HAS_FIELD' as const,
      ownerFqn,
      fieldFqn,
    });
    const asg = new CodebaseASG(
      [
        classNode('a.A'),
        classNode('a.B'),
        classNode('a.C'),
        fieldNode('a.A.b', 'a.B'),
        fieldNode('a.C.c', 'a.A'),
      ],
      [hasField('a.A', 'a.A.b'), hasField('a.C', 'a.C.c')]
    );
    const uml = new CodebaseInfoUML(asg, [
      {
        pattern: circlePattern,
        candidateAsg: new CodebaseASG(
          [classNode('a.A'), classNode('a.B')],
          []
        ),
      },
    ]);

    expect(uml.getSimplifiedClasses().map((c) => c.fqn)).toEqual([
      'a.C',
      'circle:singleton-0',
    ]);
    expect(uml.getSimplifiedRelationships().map((r) => r.id)).toEqual([
      'association:a.C->circle:singleton-0',
    ]);
  });

  it('builds collapsed nodes through the injected simplified view factory', () => {
    class CustomInstanceView extends SimplifiedInstanceView {
      readonly view = SimplifiedView.Circle;

      umlClass(): UmlClass {
        return {
          fqn: `custom:${this.instance.id}`,
          name: 'Custom',
          kind: 'class',
          simplifiedView: this.view,
          codeText: '',
          members: [],
          patternInstanceIds: [this.instance.id],
        };
      }
    }
    const factory: SimplifiedInstanceViewFactory = {
      create: (instance) => new CustomInstanceView(instance),
    };
    const uml = new CodebaseInfoUML(
      makeSingletonASG(),
      [{ pattern: circlePattern, candidateAsg: singletonCandidate() }],
      factory
    );

    expect(uml.getSimplifiedClasses().map((c) => c.fqn)).toContain(
      'custom:singleton-0'
    );
    expect(uml.getSimplifiedRelationships().map((r) => r.id)).toContain(
      'association:app.Report->custom:singleton-0'
    );
  });
});
