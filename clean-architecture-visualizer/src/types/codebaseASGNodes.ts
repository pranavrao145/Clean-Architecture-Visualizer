export type CodebaseASGNode =
  | ClassNode
  | EnumNode
  | FieldNode
  | MethodNode
  | InterfaceNode
  | IfStatementNode;

export type ClassModifier =
  | "PUBLIC"
  | "PRIVATE"
  | "PROTECTED"
  | "ABSTRACT"
  | "FINAL"
  | "STATIC";

export type FieldModifier =
  | "PUBLIC"
  | "PRIVATE"
  | "PROTECTED"
  | "STATIC"
  | "FINAL"
  | "TRANSIENT"
  | "VOLATILE";

export type MethodModifier =
  | "PUBLIC"
  | "PRIVATE"
  | "PROTECTED"
  | "STATIC"
  | "FINAL"
  | "ABSTRACT";

export type InterfaceModifier =
  | "PUBLIC"
  | "PRIVATE"
  | "PROTECTED"
  | "ABSTRACT"
  | "STATIC"
  | "FINAL";

export type ClassNode = {
  type: "CLASS";
  fqn: string;
  name: string;
  packageName: string;
  modifiers: ClassModifier[];
  supertypeFqns: string[];
};

export type EnumNode = {
  type: "ENUM";
  fqn: string;
  name: string;
  packageName: string;
  constants: string[];
};

export type FieldNode = {
  type: "FIELD";
  fqn: string;
  name: string;
  typeFqn: string;
  modifiers: FieldModifier[];
};

export type MethodNode = {
  type: "METHOD";
  fqn: string;
  name: string;
  parameterFqns: string[];
  returnTypeFqn: string;
  modifiers: MethodModifier[];
  // McCabe complexity (1 + decision points); null when the CLI has no body to
  // measure (e.g. library methods). Optional so hand-built ASGs can omit it.
  cyclomaticComplexity?: number | null;
};

// One if/else-if/else chain inside a method, emitted once at its first `if`.
export type IfStatementNode = {
  type: "IF_STATEMENT";
  fqn: string; // `${methodFqn}#if@line:column`
  branchCount: number; // branches in the chain, counting a final `else`
  // Every decision point inside the whole if statement, nested ones included.
  decisionPoints: number;
};

export type InterfaceNode = {
  type: "INTERFACE";
  fqn: string;
  name: string;
  packageName: string;
  modifiers: InterfaceModifier[];
};
