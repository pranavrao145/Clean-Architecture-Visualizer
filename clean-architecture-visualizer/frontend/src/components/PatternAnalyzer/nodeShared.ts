import type { ClassBox } from '../../lib/pattern-diagram';

/**
 * Called with the clicked class, and the pattern instances of what was clicked.
 * A click on a plain member gives its class's instances instead, so an empty
 * list means the class takes part in no pattern.
 */
export type SelectElement = (classFqn: string, instanceIds: string[]) => void;

export type ClassNodeData = {
  box: ClassBox;
  isSelected: boolean;
  onSelect: SelectElement;
};

// React Flow only draws an edge between handles. Nodes work out their own
// ends, so these only need to exist, and stay out of sight.
export const hiddenHandleStyle = {
  opacity: 0,
  pointerEvents: 'none',
} as const;
