import { describe, expect, it } from 'vitest';
import {
  arrowEndpoints,
  buildPatternDiagram,
  HIGHLIGHT_COLORS,
  instanceColor,
  type PatternAnalyzerResponse,
  SELECTED_ANTI_PATTERN_COLOR,
} from '@/lib/pattern-diagram';
import { mockPatternAnalyzerResponse } from '@/mocks/data/pattern-analyzer';

const instance = mockPatternAnalyzerResponse.patternInstances[0];

// Two singletons in one class, so one can be selected and the other not.
const twoInstances: PatternAnalyzerResponse = {
  classes: [
    {
      ...mockPatternAnalyzerResponse.classes[0],
      patternInstanceIds: ['a'],
      members: [],
    },
    {
      ...mockPatternAnalyzerResponse.classes[1],
      patternInstanceIds: ['b'],
      members: [],
    },
  ],
  relationships: [],
  patternInstances: [
    { ...instance, id: 'a', classFqns: ['app.Logger'] },
    { ...instance, id: 'b', classFqns: ['app.Report'] },
  ],
};

describe('buildPatternDiagram', () => {
  it('selects the first instance and its first class by default', () => {
    const diagram = buildPatternDiagram(twoInstances);

    expect(diagram.selectedInstance?.id).toBe('a');
    expect(diagram.selectedClass?.fqn).toBe('app.Logger');
  });

  it('colours the selected instance dark and the others light', () => {
    const { classes } = buildPatternDiagram(twoInstances, 'b');

    expect(classes.map((box) => box.tone)).toEqual(['unselected', 'selected']);
  });

  it('leaves elements outside any pattern uncoloured', () => {
    const { classes, arrows } = buildPatternDiagram(
      mockPatternAnalyzerResponse
    );

    expect(classes[0].members.map((member) => member.tone)).toEqual([
      'selected',
      'selected',
      'none',
    ]);
    expect(classes[1].tone).toBe('none');
    expect(arrows[0].tone).toBe('none');
  });

  it('colours an anti-pattern red even when it is selected', () => {
    const { classes } = buildPatternDiagram({
      ...twoInstances,
      patternInstances: [
        { ...twoInstances.patternInstances[0], patternType: 'Anti-Pattern' },
        twoInstances.patternInstances[1],
      ],
    });

    expect(classes[0].tone).toBe('antiPattern');
  });

  it.each([
    ['Design Pattern', true, HIGHLIGHT_COLORS.selected],
    ['Design Pattern', false, HIGHLIGHT_COLORS.unselected],
    ['Anti-Pattern', true, SELECTED_ANTI_PATTERN_COLOR],
    ['Anti-Pattern', false, HIGHLIGHT_COLORS.antiPattern],
  ])(
    'labels a %s instance (selected: %s) with %s',
    (patternType, isSelected, colour) => {
      expect(instanceColor({ patternType }, isSelected)).toBe(colour);
    }
  );

  it('falls back to the defaults when a selection no longer exists', () => {
    const diagram = buildPatternDiagram(
      twoInstances,
      'gone',
      'app.Gone'
    );

    expect(diagram.selectedInstance?.id).toBe('a');
    expect(diagram.selectedClass?.fqn).toBe('app.Logger');
  });

  it('selects no instance when told to, keeping the selected class', () => {
    const diagram = buildPatternDiagram(twoInstances, null, 'app.Report');

    expect(diagram.selectedInstance).toBeUndefined();
    expect(diagram.selectedClass?.fqn).toBe('app.Report');
    expect(diagram.classes.map((box) => box.tone)).toEqual([
      'unselected',
      'unselected',
    ]);
  });

  it('keeps a selected class that is outside the selected pattern', () => {
    const diagram = buildPatternDiagram(
      twoInstances,
      'a',
      'app.Report'
    );

    expect(diagram.selectedClass?.fqn).toBe('app.Report');
  });

  it('handles an empty codebase', () => {
    const diagram = buildPatternDiagram({
      classes: [],
      relationships: [],
      patternInstances: [],
    });

    expect(diagram.classes).toEqual([]);
    expect(diagram.selectedInstance).toBeUndefined();
    expect(diagram.selectedClass).toBeUndefined();
  });

  it('gives no two classes the same place in the diagram', () => {
    const umlClass = mockPatternAnalyzerResponse.classes[0];
    const { classes } = buildPatternDiagram({
      classes: ['A', 'B', 'C', 'D', 'E'].map((fqn) => ({ ...umlClass, fqn })),
      relationships: [],
      patternInstances: [],
    });
    const places = classes.map((box) => `${box.x},${box.y}`);

    expect(new Set(places).size).toBe(classes.length);
  });

  it('places a class above the classes that depend on it', () => {
    const { classes } = buildPatternDiagram(
      mockPatternAnalyzerResponse
    );
    const [logger, report] = classes;

    expect(logger.y + logger.height).toBeLessThan(report.y);
  });

  it('lays out classes that depend on each other in a cycle', () => {
    const [a, b] = mockPatternAnalyzerResponse.classes;
    const link = (fromFqn: string, toFqn: string) => ({
      id: `${fromFqn}->${toFqn}`,
      kind: 'association' as const,
      fromFqn,
      toFqn,
      patternInstanceIds: [],
    });
    const { classes } = buildPatternDiagram({
      classes: [a, b],
      relationships: [link(a.fqn, b.fqn), link(b.fqn, a.fqn)],
      patternInstances: [],
    });

    expect(classes[0].y).not.toBe(classes[1].y);
  });

  it('places a class beside the class it is linked to, reducing crossings', () => {
    const umlClass = mockPatternAnalyzerResponse.classes[1];
    const toClass = (fqn: string) => ({ ...umlClass, fqn });
    const link = (fromFqn: string, toFqn: string) => ({
      id: `${fromFqn}->${toFqn}`,
      kind: 'association' as const,
      fromFqn,
      toFqn,
      patternInstanceIds: [],
    });
    // Listed so that keeping this order would make the two arrows cross.
    const { classes } = buildPatternDiagram({
      classes: ['Top1', 'Top2', 'Low1', 'Low2'].map(toClass),
      relationships: [link('Low1', 'Top2'), link('Low2', 'Top1')],
      patternInstances: [],
    });
    const xOf = (fqn: string) => classes.find((c) => c.fqn === fqn)?.x;

    expect(xOf('Low1')).toBe(xOf('Top2'));
    expect(xOf('Low2')).toBe(xOf('Top1'));
  });

  it('places unlinked classes below linked ones, in rows not one long layer', () => {
    const umlClass = mockPatternAnalyzerResponse.classes[1];
    const unlinked = Array.from({ length: 12 }, (_, index) => ({
      ...umlClass,
      fqn: `app.Unlinked${index}`,
    }));
    const { classes } = buildPatternDiagram({
      ...mockPatternAnalyzerResponse,
      classes: [...mockPatternAnalyzerResponse.classes, ...unlinked],
    });
    const [, report, ...others] = classes;

    for (const box of others) expect(box.y).toBeGreaterThan(report.y);
    expect(new Set(others.map((box) => box.x)).size).toBe(4);
  });

  it('drops arrows to classes that are not on the diagram', () => {
    const { arrows } = buildPatternDiagram({
      ...mockPatternAnalyzerResponse,
      classes: [mockPatternAnalyzerResponse.classes[0]],
    });

    expect(arrows).toEqual([]);
  });
});

describe('arrowEndpoints', () => {
  const size = { width: 100, height: 50 };

  it('runs from the bottom of the upper box to the top of the lower box', () => {
    expect(
      arrowEndpoints({ x: 0, y: 0, ...size }, { x: 0, y: 200, ...size })
    ).toEqual({ x1: 50, y1: 50, x2: 50, y2: 200 });
  });

  it('runs between the facing sides of boxes in a row', () => {
    expect(
      arrowEndpoints({ x: 300, y: 0, ...size }, { x: 0, y: 0, ...size })
    ).toEqual({ x1: 300, y1: 25, x2: 100, y2: 25 });
  });

  it('does not break when two boxes are dragged onto the same spot', () => {
    expect(
      arrowEndpoints({ x: 0, y: 0, ...size }, { x: 0, y: 0, ...size })
    ).toEqual({ x1: 50, y1: 25, x2: 50, y2: 25 });
  });
});

describe('simplified view', () => {
  // Logger collapsed into its circle; Report and the other classes survive.
  const circle = {
    ...mockPatternAnalyzerResponse.classes[0],
    fqn: 'circle:singleton-0',
    name: 'Singleton',
    kind: 'circle' as const,
    simplifiedView: 'circle' as const,
    members: [],
  };
  const simplifiedResponse: PatternAnalyzerResponse = {
    ...mockPatternAnalyzerResponse,
    simplifiedClasses: [circle, mockPatternAnalyzerResponse.classes[1]],
    simplifiedRelationships: [],
  };

  it('sizes a collapsed node from its simplified view spec', () => {
    const { classes } = buildPatternDiagram(
      simplifiedResponse,
      undefined,
      undefined,
      true
    );
    const box = classes.find((c) => c.fqn === 'circle:singleton-0');

    expect(box?.width).toBe(120);
    expect(box?.height).toBe(120);
  });

  it('keeps surviving boxes where the detailed layout put them', () => {
    const detailed = buildPatternDiagram(simplifiedResponse);
    const simplified = buildPatternDiagram(
      simplifiedResponse,
      undefined,
      undefined,
      true
    );
    const report = (boxes: typeof detailed.classes) =>
      boxes.find((c) => c.fqn === 'app.Report');

    expect(report(simplified.classes)?.x).toBe(report(detailed.classes)?.x);
    expect(report(simplified.classes)?.y).toBe(report(detailed.classes)?.y);
  });

  it('centres a collapsed node on the classes it replaces', () => {
    const detailed = buildPatternDiagram(simplifiedResponse);
    const simplified = buildPatternDiagram(
      simplifiedResponse,
      undefined,
      undefined,
      true
    );
    const logger = detailed.classes.find((c) => c.fqn === 'app.Logger');
    const box = simplified.classes.find((c) => c.fqn === 'circle:singleton-0');

    expect(logger).toBeDefined();
    expect(box?.x).toBeCloseTo(
      (logger?.x ?? 0) + (logger?.width ?? 0) / 2 - (box?.width ?? 0) / 2
    );
    expect(box?.y).toBeCloseTo(
      (logger?.y ?? 0) + (logger?.height ?? 0) / 2 - (box?.height ?? 0) / 2
    );
  });
});
