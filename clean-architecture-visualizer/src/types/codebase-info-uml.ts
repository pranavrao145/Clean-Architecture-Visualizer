// Plain data describing a UML class diagram of the analysed codebase.

import type { SimplifiedView } from '../entity/SimplifiedView.js';

// 'circle' isn't a parsed type: the simplified diagram draws each collapsed
// pattern instance as one.
export type UmlClassKind = 'class' | 'interface' | 'enum' | 'circle';

export type UmlMemberKind = 'field' | 'method' | 'constant';

export type UmlRelationshipKind = 'extends' | 'implements' | 'association';

export type UmlMember = {
  fqn: string;
  kind: UmlMemberKind;
  umlText: string;
  codeText: string;
  patternInstanceIds: string[];
};

export type UmlClass = {
  fqn: string;
  name: string;
  kind: UmlClassKind;
  // Set on nodes the simplified diagram generates for a collapsed pattern
  // instance; says which SimplifiedView drew them.
  simplifiedView?: SimplifiedView;
  codeText: string;
  members: UmlMember[];
  patternInstanceIds: string[];
};

export type UmlRelationship = {
  id: string;
  kind: UmlRelationshipKind;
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
  // Mirrors the pattern's metadata: 'circle' instances collapse into one
  // node in the simplified diagram.
  simplifiedView?: SimplifiedView;
  classFqns: string[];
  memberFqns: string[];
};
