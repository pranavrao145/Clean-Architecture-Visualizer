import type {
  PatternInstance,
  UmlClass,
  UmlRelationship,
} from '../../types/codebase-info-uml.js';

// The UML class diagram, its simplified variant, and the pattern instances
// to highlight on them.
export class PatternAnalyzerOutputData {
  constructor(
    private readonly classes: UmlClass[],
    private readonly relationships: UmlRelationship[],
    private readonly patternInstances: PatternInstance[],
    private readonly simplifiedClasses: UmlClass[],
    private readonly simplifiedRelationships: UmlRelationship[]
  ) {}

  getClasses(): UmlClass[] {
    return this.classes;
  }

  getRelationships(): UmlRelationship[] {
    return this.relationships;
  }

  getPatternInstances(): PatternInstance[] {
    return this.patternInstances;
  }

  getSimplifiedClasses(): UmlClass[] {
    return this.simplifiedClasses;
  }

  getSimplifiedRelationships(): UmlRelationship[] {
    return this.simplifiedRelationships;
  }
}
