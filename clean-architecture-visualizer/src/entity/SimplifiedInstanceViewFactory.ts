import type { PatternInstance } from '../types/codebase-info-uml.js';
import type { SimplifiedInstanceView } from './SimplifiedInstanceView.js';

export interface SimplifiedInstanceViewFactory {
  create(instance: PatternInstance): SimplifiedInstanceView;
}
