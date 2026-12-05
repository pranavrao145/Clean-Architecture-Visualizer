import type { ComponentType } from 'react';
import type { NodeProps } from 'reactflow';
import type { SimplifiedViewKind } from '../../../lib/simplified-views';
import type { ClassNodeData } from '../nodeShared';
import { CircleNode } from './CircleNode';

// The React Flow component that draws each simplified view. Add an entry per
// SimplifiedViewKind, with a matching SIMPLIFIED_VIEW_SPECS entry.
export const SIMPLIFIED_VIEW_COMPONENTS: Record<
  SimplifiedViewKind,
  ComponentType<NodeProps<ClassNodeData>>
> = {
  circle: CircleNode,
};
