import type { PatternInstance, UmlClass } from '../types/codebase-info-uml.js';
import { SimplifiedView } from './SimplifiedView.js';

// How one pattern instance appears in the simplified diagram: the node that
// stands in for the classes the instance covers. Each SimplifiedView has a
// concrete subclass, built through SimplifiedInstanceViewFactory.
export abstract class SimplifiedInstanceView {
  abstract readonly view: SimplifiedView;

  constructor(protected readonly instance: PatternInstance) {}

  // The UML node standing in for the instance in the simplified diagram.
  abstract umlClass(): UmlClass;
}
