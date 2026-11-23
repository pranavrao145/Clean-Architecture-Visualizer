import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PatternsAccess } from '../../../src/data_access/PatternsAccess.js';
import { CodebaseASG } from '../../../src/entity/CodebaseASG.js';
import { CommonPatternFactory } from '../../../src/entity/CommonPatternFactory.js';
import { PatternId } from '../../../src/entity/PatternId.js';
import type { CodebaseASGEdge } from '../../../src/types/codebaseASGEdges.js';
import type { CodebaseASGNode } from '../../../src/types/codebaseASGNodes.js';

// Real JavaParser CLI output for a two-family Abstract Factory. The parser
// leaves project types unresolved: IMPLEMENTS and returnTypeFqn carry simple
// names, parameterFqns is a comma-joined string, and constructor CALLS edges
// for project types are absent.
const asgJson = JSON.parse(
  readFileSync(
    path.resolve('tests/fixtures/abstract-factory-asg.json'),
    'utf8'
  )
) as { nodes: CodebaseASGNode[]; edges: CodebaseASGEdge[] };

describe('Abstract Factory on real parser output', () => {
  it('identifies and verifies the abstract factory', async () => {
    const [pattern] = await new PatternsAccess(
      new CommonPatternFactory()
    ).buildPatterns([PatternId.AbstractFactory]);

    const candidates = pattern.candidateIdentification(
      new CodebaseASG(asgJson.nodes, asgJson.edges)
    );

    expect(candidates.length).toBeGreaterThan(0);
    expect(
      candidates.some((candidate) =>
        pattern.candidateVerification(candidate)
      )
    ).toBe(true);
  });
});
