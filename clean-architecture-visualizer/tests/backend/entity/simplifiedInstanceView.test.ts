import { describe, expect, it } from '@jest/globals';
import { CircleInstanceView } from '../../../src/entity/CircleInstanceView.js';
import { CommonSimplifiedViewFactory } from '../../../src/entity/CommonSimplifiedViewFactory.js';
import { SimplifiedView } from '../../../src/entity/SimplifiedView.js';
import type { PatternInstance } from '../../../src/types/codebase-info-uml.js';

const instance = (
  overrides: Partial<PatternInstance> = {}
): PatternInstance => ({
  id: 'singleton-0',
  patternId: 'singleton',
  patternName: 'Singleton',
  patternType: 'Design Pattern',
  description: 'What it is',
  learningInfo: 'When to use it',
  classFqns: ['app.Logger'],
  memberFqns: ['app.Logger.instance', 'app.Logger.getInstance()'],
  ...overrides,
});

describe('CircleInstanceView', () => {
  it('draws the instance as one circle node', () => {
    const umlClass = new CircleInstanceView(
      instance({ simplifiedView: SimplifiedView.Circle })
    ).umlClass();

    expect(umlClass).toEqual({
      fqn: 'circle:singleton-0',
      name: 'Singleton',
      kind: 'circle',
      simplifiedView: 'circle',
      codeText: '// Singleton: app.Logger',
      members: [],
      patternInstanceIds: ['singleton-0'],
    });
  });
});

describe('CommonSimplifiedViewFactory', () => {
  it('builds the view an instance asked for', () => {
    const view = new CommonSimplifiedViewFactory().create(
      instance({ simplifiedView: SimplifiedView.Circle })
    );

    expect(view).toBeInstanceOf(CircleInstanceView);
    expect(view.view).toBe(SimplifiedView.Circle);
  });

  it('rejects an instance without a simplified view', () => {
    expect(() =>
      new CommonSimplifiedViewFactory().create(instance())
    ).toThrow('no simplified view');
  });
});
