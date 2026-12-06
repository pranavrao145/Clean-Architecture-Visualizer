import {
  simplifiedViewSpec,
  type SimplifiedViewKind,
} from './simplified-views';

// The patterns a user can choose to analyse.
export const AVAILABLE_PATTERNS = [
  { id: 'singleton', name: 'Singleton' },
  { id: 'adapter', name: 'Adapter' },
  { id: 'long-conditional', name: 'Long Conditional Statements' },
];

// ----- What the API sends (POST /design-patterns/analyze) -----

export type UmlMember = {
  fqn: string;
  kind: 'field' | 'method' | 'constant';
  umlText: string;
  codeText: string;
  patternInstanceIds: string[];
};

export type UmlClass = {
  fqn: string;
  name: string;
  // 'circle' marks a collapsed pattern instance in the simplified diagram.
  kind: 'class' | 'interface' | 'enum' | 'circle';
  // Which simplified view drew this node; only collapsed nodes have one.
  simplifiedView?: SimplifiedViewKind;
  codeText: string;
  members: UmlMember[];
  patternInstanceIds: string[];
};

export type UmlRelationship = {
  id: string;
  kind: 'extends' | 'implements' | 'association';
  fromFqn: string;
  toFqn: string;
  patternInstanceIds: string[];
};

export type PatternInstance = {
  id: string;
  patternId: string;
  patternName: string;
  patternType: string;
  description: string;
  learningInfo: string;
  simplifiedView?: SimplifiedViewKind;
  classFqns: string[];
  memberFqns: string[];
};

export type PatternAnalyzerResponse = {
  classes: UmlClass[];
  relationships: UmlRelationship[];
  patternInstances: PatternInstance[];
  // The same diagram with each collapsible pattern instance as one node.
  simplifiedClasses: UmlClass[];
  simplifiedRelationships: UmlRelationship[];
};

// ----- What the view draws -----

export type HighlightTone = 'none' | 'selected' | 'unselected' | 'antiPattern';

// The legend's colours: dark green, light green, and red.
export const HIGHLIGHT_COLORS: Record<HighlightTone, string> = {
  none: 'transparent',
  selected: '#b5f09a',
  unselected: '#e6f9dc',
  antiPattern: '#f2d7d7',
};

// A darker red, so a selected anti-pattern stands out like a selected pattern.
export const SELECTED_ANTI_PATTERN_COLOR = '#e6a8a8';

const ANTI_PATTERN_TYPE = 'Anti-Pattern';

export const isAntiPattern = (instance: Pick<PatternInstance, 'patternType'>) =>
  instance.patternType === ANTI_PATTERN_TYPE;

// The colour that labels a detected instance: red for an anti-pattern, green
// otherwise, with the darker shade when it's selected.
export function instanceColor(
  instance: Pick<PatternInstance, 'patternType'>,
  isSelected: boolean
): string {
  if (isAntiPattern(instance)) {
    return isSelected
      ? SELECTED_ANTI_PATTERN_COLOR
      : HIGHLIGHT_COLORS.antiPattern;
  }
  return isSelected ? HIGHLIGHT_COLORS.selected : HIGHLIGHT_COLORS.unselected;
}

export type MemberRow = UmlMember & { tone: HighlightTone };

export type ClassBox = Omit<UmlClass, 'members'> & {
  tone: HighlightTone;
  members: MemberRow[];
  x: number;
  y: number;
  width: number;
  height: number;
};

export type RelationshipArrow = UmlRelationship & { tone: HighlightTone };

export type PatternDiagram = {
  classes: ClassBox[];
  arrows: RelationshipArrow[];
  patternInstances: PatternInstance[];
  selectedInstance?: PatternInstance;
  selectedClass?: ClassBox;
};

// ----- Diagram measurements, in pixels -----

export const CLASS_WIDTH = 280;
export const HEADER_HEIGHT = 36;
export const ROW_HEIGHT = 26;
const BOX_PADDING = 8;
const UNLINKED_COLUMN_COUNT = 4;
const GAP = 70;
const ORDERING_SWEEPS = 4;

type Link = Pick<UmlRelationship, 'fromFqn' | 'toFqn'>;

// Splits linked classes into layers, with each class one layer below the lowest
// class it depends on. A link that would close a cycle is ignored.
function groupIntoLayers(linkedFqns: Set<string>, links: Link[]): string[][] {
  const layerOf = new Map<string, number>();
  const inProgress = new Set<string>();

  const findLayer = (fqn: string): number => {
    const known = layerOf.get(fqn);
    if (known !== undefined) return known;
    if (inProgress.has(fqn)) return -1;

    inProgress.add(fqn);
    const dependencyLayers = links
      .filter((link) => link.fromFqn === fqn)
      .map((link) => findLayer(link.toFqn));
    const layer = Math.max(-1, ...dependencyLayers) + 1;
    inProgress.delete(fqn);

    layerOf.set(fqn, layer);
    return layer;
  };

  const layers: string[][] = [];
  for (const fqn of linkedFqns) {
    const layer = findLayer(fqn);
    layers[layer] = [...(layers[layer] ?? []), fqn];
  }
  return layers;
}

// A class's sideways place in its layer, where 0 is the middle of the layer.
function offsetsInLayers(layers: string[][]) {
  return new Map(
    layers.flatMap((layer) =>
      layer.map((fqn, index): [string, number] => [
        fqn,
        index - (layer.length - 1) / 2,
      ])
    )
  );
}

// Moves each class towards the average place of the classes it's linked to, so
// arrows stay short and cross less. Sweeps down and up the layers in turn, as
// each sweep lets the next one improve on it.
function orderLayers(layers: string[][], links: Link[]): string[][] {
  const ordered = layers.map((layer) => [...layer]);

  for (let sweep = 0; sweep < ORDERING_SWEEPS; sweep++) {
    const sweepOrder = sweep % 2 === 0 ? ordered : [...ordered].reverse();

    for (const layer of sweepOrder) {
      const offsets = offsetsInLayers(ordered);
      const averageOffset = (fqn: string) => {
        const linked = links.flatMap((link) => {
          if (link.fromFqn === fqn) return [offsets.get(link.toFqn) ?? 0];
          if (link.toFqn === fqn) return [offsets.get(link.fromFqn) ?? 0];
          return [];
        });
        return linked.reduce((sum, n) => sum + n, 0) / linked.length;
      };

      const averages = new Map(layer.map((fqn) => [fqn, averageOffset(fqn)]));
      layer.sort((a, b) => (averages.get(a) ?? 0) - (averages.get(b) ?? 0));
    }
  }
  return ordered;
}

// Works out where each class starts; the user can drag them from there.
// Linked classes go in layers, with every arrow pointing up at what it depends
// on. That keeps related classes close, so few arrows have to pass another box.
// Classes with no arrows would all share one very wide layer, so they go in
// columns underneath instead.
function layOutClasses(
  classes: Omit<ClassBox, 'x' | 'y' | 'width' | 'height'>[],
  relationships: UmlRelationship[]
): ClassBox[] {
  const measurements = new Map(
    classes.map((umlClass) => {
      const spec = simplifiedViewSpec(umlClass.simplifiedView);
      return [
        umlClass.fqn,
        spec
          ? { width: spec.width, height: spec.height }
          : {
              width: CLASS_WIDTH,
              height:
                HEADER_HEIGHT +
                Math.max(umlClass.members.length, 1) * ROW_HEIGHT +
                BOX_PADDING,
            },
      ];
    })
  );
  const sizeOf = (fqn: string) =>
    measurements.get(fqn) ?? { width: 0, height: 0 };

  const links = relationships.filter(
    ({ fromFqn, toFqn }) =>
      measurements.has(fromFqn) && measurements.has(toFqn)
  );
  const linkedFqns = new Set(links.flatMap((l) => [l.fromFqn, l.toFqn]));
  const layers = orderLayers(groupIntoLayers(linkedFqns, links), links);

  // Centres every layer on the widest one, with each layer as tall as its
  // tallest class.
  const offsets = offsetsInLayers(layers);
  const widestLayer = Math.max(0, ...layers.map((layer) => layer.length));
  const positions = new Map<string, { x: number; y: number }>();
  let nextLayerTop = 0;
  for (const layer of layers) {
    for (const fqn of layer) {
      const column = (offsets.get(fqn) ?? 0) + (widestLayer - 1) / 2;
      // Narrower nodes (collapsed views) centre themselves in the pitch.
      const x =
        column * (CLASS_WIDTH + GAP) +
        (CLASS_WIDTH - sizeOf(fqn).width) / 2;
      positions.set(fqn, { x, y: nextLayerTop });
    }
    nextLayerTop +=
      Math.max(...layer.map((fqn) => sizeOf(fqn).height)) + GAP;
  }

  const columnBottoms: number[] = Array(UNLINKED_COLUMN_COUNT).fill(
    nextLayerTop
  );

  return classes.map((umlClass) => {
    const { width, height } = sizeOf(umlClass.fqn);
    const position = positions.get(umlClass.fqn);
    if (position) return { ...umlClass, width, height, ...position };

    // Each unlinked class goes in the currently shortest column.
    const column = columnBottoms.indexOf(Math.min(...columnBottoms));
    const y = columnBottoms[column];
    columnBottoms[column] = y + height + GAP;
    const x = column * (CLASS_WIDTH + GAP) + (CLASS_WIDTH - width) / 2;
    return { ...umlClass, width, height, x, y };
  });
}

export type Rectangle = { x: number; y: number; width: number; height: number };

// Where a line from the centre of a box to a point crosses the box's border.
function borderPoint(box: Rectangle, towards: { x: number; y: number }) {
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const dx = towards.x - centerX;
  const dy = towards.y - centerY;
  if (dx === 0 && dy === 0) return { x: centerX, y: centerY };

  const scale = Math.min(
    box.width / 2 / Math.abs(dx),
    box.height / 2 / Math.abs(dy)
  );
  return { x: centerX + dx * scale, y: centerY + dy * scale };
}

// Runs an arrow straight between two boxes, from border to border. The diagram
// calls this as boxes are dragged, so an arrow always takes the shortest way.
export function arrowEndpoints(from: Rectangle, to: Rectangle) {
  const start = borderPoint(from, {
    x: to.x + to.width / 2,
    y: to.y + to.height / 2,
  });
  const end = borderPoint(to, {
    x: from.x + from.width / 2,
    y: from.y + from.height / 2,
  });
  return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
}

// Prepares an analysis for the view: picks what's selected, colours every
// element, and works out where it goes.
// A selection can disappear after a re-analyze, so each one falls back to a
// sensible default: the first detected instance, then its first class. A
// selectedInstanceId of null means the user picked something outside every
// pattern, so no instance is selected.
export function buildPatternDiagram(
  response: PatternAnalyzerResponse,
  selectedInstanceId?: string | null,
  selectedClassFqn?: string,
  simplified = false
): PatternDiagram {
  const classes = simplified
    ? response.simplifiedClasses
    : response.classes;
  const relationships = simplified
    ? response.simplifiedRelationships
    : response.relationships;
  const { patternInstances } = response;
  const selectedInstance =
    selectedInstanceId === null
      ? undefined
      : (patternInstances.find(
          (instance) => instance.id === selectedInstanceId
        ) ?? patternInstances[0]);

  const toneOf = (instanceIds: string[]): HighlightTone => {
    const instances = patternInstances.filter((instance) =>
      instanceIds.includes(instance.id)
    );
    if (instances.length === 0) return 'none';
    if (instances.some(isAntiPattern)) {
      return 'antiPattern';
    }
    return selectedInstance && instanceIds.includes(selectedInstance.id)
      ? 'selected'
      : 'unselected';
  };

  const toLayoutInput = (list: UmlClass[]) =>
    list.map((umlClass) => ({
      ...umlClass,
      tone: toneOf(umlClass.patternInstanceIds),
      members: umlClass.members.map((member) => ({
        ...member,
        tone: toneOf(member.patternInstanceIds),
      })),
    }));

  const boxes = layOutClasses(toLayoutInput(classes), relationships);

  // The simplified diagram keeps the detailed layout: every surviving box
  // stays put, and each collapsed node takes the centre of the boxes it
  // replaces.
  if (simplified) {
    const detailedByFqn = new Map(
      layOutClasses(toLayoutInput(response.classes), response.relationships).map(
        (box) => [box.fqn, box]
      )
    );
    for (const box of boxes) {
      if (box.simplifiedView === undefined) {
        const detailed = detailedByFqn.get(box.fqn);
        if (detailed) {
          box.x = detailed.x;
          box.y = detailed.y;
        }
        continue;
      }

      const instance = patternInstances.find(
        (candidate) => candidate.id === box.patternInstanceIds[0]
      );
      const covered = (instance?.classFqns ?? [])
        .map((fqn) => detailedByFqn.get(fqn))
        .filter((detailed): detailed is ClassBox => detailed !== undefined);
      if (covered.length === 0) continue;

      const centerX =
        covered.reduce((sum, coveredBox) => sum + coveredBox.x + coveredBox.width / 2, 0) /
        covered.length;
      const centerY =
        covered.reduce((sum, coveredBox) => sum + coveredBox.y + coveredBox.height / 2, 0) /
        covered.length;
      box.x = centerX - box.width / 2;
      box.y = centerY - box.height / 2;
    }
  }

  const boxesByFqn = new Map(boxes.map((box) => [box.fqn, box]));

  const arrows = relationships
    .filter(
      ({ fromFqn, toFqn }) => boxesByFqn.has(fromFqn) && boxesByFqn.has(toFqn)
    )
    .map((relationship) => ({
      ...relationship,
      tone: toneOf(relationship.patternInstanceIds),
    }));

  // In the simplified diagram an instance's classes are gone, so fall back to
  // its collapsed node, which carries the same pattern instance ID.
  const instanceFallbackFqn =
    selectedInstance?.classFqns.find((fqn) => boxesByFqn.has(fqn)) ??
    (selectedInstance &&
      boxes.find((box) =>
        box.patternInstanceIds.includes(selectedInstance.id)
      )?.fqn);
  const selectedClassFqnOrDefault =
    (selectedClassFqn && boxesByFqn.has(selectedClassFqn)
      ? selectedClassFqn
      : instanceFallbackFqn) ?? boxes[0]?.fqn;

  return {
    classes: boxes,
    arrows,
    patternInstances,
    selectedInstance,
    selectedClass: boxesByFqn.get(selectedClassFqnOrDefault),
  };
}
