// How each simplified view is drawn. Mirrors the backend SimplifiedView enum
// in src/entity/SimplifiedView.ts; keep the members in sync.
export type SimplifiedViewKind = 'circle';

export type SimplifiedViewSpec = {
  kind: SimplifiedViewKind;
  // The React Flow node type the diagram registers for this view.
  nodeType: string;
  width: number;
  height: number;
};

export const SIMPLIFIED_VIEW_SPECS: Record<
  SimplifiedViewKind,
  SimplifiedViewSpec
> = {
  circle: { kind: 'circle', nodeType: 'umlCircle', width: 120, height: 120 },
};

export function simplifiedViewSpec(
  kind: SimplifiedViewKind | undefined
): SimplifiedViewSpec | undefined {
  return kind === undefined ? undefined : SIMPLIFIED_VIEW_SPECS[kind];
}
