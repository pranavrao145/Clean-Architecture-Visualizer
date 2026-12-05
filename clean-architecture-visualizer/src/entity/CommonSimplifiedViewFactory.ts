import type { PatternInstance } from '../types/codebase-info-uml.js';
import { CircleInstanceView } from './CircleInstanceView.js';
import type { SimplifiedInstanceView } from './SimplifiedInstanceView.js';
import type { SimplifiedInstanceViewFactory } from './SimplifiedInstanceViewFactory.js';
import { SimplifiedView } from './SimplifiedView.js';

type InstanceViewConstructor = new (
  instance: PatternInstance
) => SimplifiedInstanceView;

const viewRegistry: Record<SimplifiedView, InstanceViewConstructor> = {
  [SimplifiedView.Circle]: CircleInstanceView,
};

// Builds the SimplifiedInstanceView a pattern instance asked for through its
// metadata. To support a new view, add a SimplifiedView member and a concrete
// SimplifiedInstanceView, then register it here.
export class CommonSimplifiedViewFactory
  implements SimplifiedInstanceViewFactory
{
  create(instance: PatternInstance): SimplifiedInstanceView {
    const view = instance.simplifiedView;
    if (view === undefined) {
      throw new Error(
        `Pattern instance has no simplified view: ${instance.id}`
      );
    }

    const ViewClass = viewRegistry[view];
    if (!ViewClass) {
      throw new Error(`No simplified view registered for: ${view}`);
    }

    return new ViewClass(instance);
  }
}
