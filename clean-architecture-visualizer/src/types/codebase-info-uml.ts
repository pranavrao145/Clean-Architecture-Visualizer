// Plain data describing a UML class diagram of the analysed codebase.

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
  // Mirrors the pattern's metadata: instances collapse into one circle in
  // the simplified diagram unless this is 'none'.
  simplifiedView?: 'circle' | 'none';
  classFqns: string[];
  memberFqns: string[];
};
