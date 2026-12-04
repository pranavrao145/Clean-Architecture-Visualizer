import type { UmlClass } from '../types/codebase-info-uml.js';
import { SimplifiedInstanceView } from './SimplifiedInstanceView.js';
import { SimplifiedView } from './SimplifiedView.js';

// Draws a collapsed pattern instance as one circle standing in for the group
// of classes it covers.
export class CircleInstanceView extends SimplifiedInstanceView {
  readonly view = SimplifiedView.Circle;

  umlClass(): UmlClass {
    return {
      fqn: `circle:${this.instance.id}`,
      name: this.instance.patternName,
      kind: 'circle',
      simplifiedView: this.view,
      codeText: `// ${this.instance.patternName}: ${this.instance.classFqns.join(', ')}`,
      members: [],
      patternInstanceIds: [this.instance.id],
    };
  }
}
