export type CodebaseASGEdge =
  | ExtendsEdge
  | HasFieldEdge
  | HasMethodEdge
  | ImplementsEdge
  | MutatesFieldEdge
  | CallsEdge
  | HasIfStatementEdge;

export type MutatingOperation = "ASSIGN";

export type ExtendsEdge = {
  type: "EXTENDS";
  parentClassFqn: string;
  childClassFqn: string;
};

export type HasFieldEdge = {
  type: "HAS_FIELD";
  ownerFqn: string;
  fieldFqn: string;
};

export type HasMethodEdge = {
  type: "HAS_METHOD";
  ownerFqn: string;
  methodFqn: string;
  // True when the owner inherits the method instead of declaring it.
  // Optional so hand-built ASGs can omit it.
  isInherited?: boolean;
};

export type ImplementsEdge = {
  type: "IMPLEMENTS";
  interfaceFqn: string;
  implementingClassFqn: string;
  methodImplementations: {
    interfaceMethodFqn: string;
    implementationMethodFqn: string;
  }[];
};

export type MutatesFieldEdge = {
  type: "MUTATES_FIELD";
  methodFqn: string;
  mutatedFieldFqn: string;
  operation: MutatingOperation;
};

export type CallsEdge = {
  type: "CALLS";
  callingMethodFqn: string;
  calledMethodFqn: string;
  targetObjectFqn: string;
  insideLoop: boolean;
  insideConditional: boolean;
  isConstructorCall: boolean;
  isStaticCall: boolean;
  // Outermost if/else-if chain around the call, and which branch holds it,
  // nested ifs/loops included (null index when the call is in one of the
  // chain's own conditions).
  ifStatementFqn: string | null;
  branchIndex: number | null;
};

// Links a method to an if/else-if chain in its body.
export type HasIfStatementEdge = {
  type: "HAS_IF_STATEMENT";
  methodFqn: string;
  ifStatementFqn: string;
};
