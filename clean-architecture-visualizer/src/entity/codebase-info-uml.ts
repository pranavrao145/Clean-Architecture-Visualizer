import type {
  PatternInstance,
  UmlClass,
  UmlClassKind,
  UmlMember,
  UmlRelationship,
} from '../types/codebase-info-uml.js';
import type { CodebaseASGEdge } from '../types/codebaseASGEdges.js';
import type {
  ClassNode,
  CodebaseASGNode,
  EnumNode,
  FieldNode,
  InterfaceNode,
  MethodNode,
} from '../types/codebaseASGNodes.js';
import type { CodebaseASG } from './CodebaseASG.js';
import { CommonSimplifiedViewFactory } from './CommonSimplifiedViewFactory.js';
import type { Pattern } from './Pattern.js';
import type { SimplifiedInstanceViewFactory } from './SimplifiedInstanceViewFactory.js';

export type PatternMatch = {
  pattern: Pattern;
  candidateAsg: CodebaseASG;
};

type ClassLikeNode = ClassNode | InterfaceNode | EnumNode;

const CLASS_KINDS: Record<ClassLikeNode['type'], UmlClassKind> = {
  CLASS: 'class',
  INTERFACE: 'interface',
  ENUM: 'enum',
};

function isClassLike(node: CodebaseASGNode): node is ClassLikeNode {
  return node.type in CLASS_KINDS;
}

function shortTypeName(type: string): string {
  return type.replace(/\b[\w$]+\.(?=[\w$])/g, '').replace(/,\s*/g, ', ');
}

function shortParameterNames(parameterFqns: string[] | string): string {
  return shortTypeName([parameterFqns].flat().join(','));
}

function javaModifiers(modifiers: string[]): string {
  return modifiers.map((modifier) => `${modifier.toLowerCase()} `).join('');
}

function umlVisibility(modifiers: string[], ownerKind: UmlClassKind): string {
  if (modifiers.includes('PUBLIC')) return '+';
  if (modifiers.includes('PROTECTED')) return '#';
  if (modifiers.includes('PRIVATE')) return '-';
  return ownerKind === 'interface' ? '+' : '~';
}

function umlTags(modifiers: string[]): string {
  return modifiers
    .filter((modifier) => modifier === 'STATIC' || modifier === 'ABSTRACT')
    .map((modifier) => ` {${modifier.toLowerCase()}}`)
    .join('');
}


export class CodebaseInfoUML {
  private readonly classes: UmlClass[];
  private readonly relationships: UmlRelationship[];
  private readonly patternInstances: PatternInstance[];
  private readonly simplifiedClasses: UmlClass[];
  private readonly simplifiedRelationships: UmlRelationship[];

  private readonly instanceIdsByElement = new Map<string, string[]>();
  private readonly classNodes: ClassLikeNode[];
  private readonly nodesByFqn: Map<string, CodebaseASGNode>;

  constructor(
    codebaseAsg: CodebaseASG,
    patternMatches: PatternMatch[],
    private readonly simplifiedViewFactory: SimplifiedInstanceViewFactory =
      new CommonSimplifiedViewFactory()
  ) {
    const nodes = codebaseAsg.getNodes();
    this.classNodes = nodes.filter(isClassLike);
    this.nodesByFqn = new Map(nodes.map((node) => [node.fqn, node]));

    this.patternInstances = patternMatches.map((match, index) =>
      this.buildPatternInstance(match, index)
    );
    this.classes = this.classNodes.map((node) =>
      this.buildClass(node, codebaseAsg.getEdges())
    );
    this.relationships = this.buildRelationships(codebaseAsg.getEdges());

    const simplified = this.buildSimplifiedDiagram();
    this.simplifiedClasses = simplified.classes;
    this.simplifiedRelationships = simplified.relationships;
  }

  getClasses(): UmlClass[] {
    return this.classes;
  }

  getRelationships(): UmlRelationship[] {
    return this.relationships;
  }

  getPatternInstances(): PatternInstance[] {
    return this.patternInstances;
  }

  getSimplifiedClasses(): UmlClass[] {
    return this.simplifiedClasses;
  }

  getSimplifiedRelationships(): UmlRelationship[] {
    return this.simplifiedRelationships;
  }

  private buildPatternInstance(
    { pattern, candidateAsg }: PatternMatch,
    index: number
  ): PatternInstance {
    const id = `${pattern.data.id}-${index}`;
    const classFqns: string[] = [];
    const memberFqns: string[] = [];

    for (const node of candidateAsg.getNodes()) {
      if (isClassLike(node)) classFqns.push(node.fqn);
      // Other nodes (e.g. IF_STATEMENT) are not UML members, so not listed.
      else if (node.type === 'FIELD' || node.type === 'METHOD')
        memberFqns.push(node.fqn);
      this.addInstanceId(node.fqn, id);
    }
    for (const edge of candidateAsg.getEdges()) {
      const relationship = this.toRelationship(edge);
      if (relationship) this.addInstanceId(relationship.id, id);
    }

    return {
      id,
      patternId: pattern.data.id,
      patternName: pattern.data.metadata.patternName,
      patternType: pattern.data.metadata.patternType,
      description: pattern.data.metadata.description,
      learningInfo: pattern.data.metadata.learningInfo,
      simplifiedView: pattern.data.metadata.simplifiedView,
      classFqns,
      memberFqns,
    };
  }

  private addInstanceId(element: string, instanceId: string): void {
    const ids = this.instanceIdsByElement.get(element) ?? [];
    this.instanceIdsByElement.set(element, [...ids, instanceId]);
  }

  private instanceIdsOf(element: string): string[] {
    return this.instanceIdsByElement.get(element) ?? [];
  }

  private buildClass(node: ClassLikeNode, edges: CodebaseASGEdge[]): UmlClass {
    const kind = CLASS_KINDS[node.type];
    const modifiers = node.type === 'ENUM' ? [] : node.modifiers;

    return {
      fqn: node.fqn,
      name: node.name,
      kind,
      codeText: `${javaModifiers(modifiers)}${kind} ${node.name} {`,
      members: this.buildMembers(node, kind, edges),
      patternInstanceIds: this.instanceIdsOf(node.fqn),
    };
  }

  private buildMembers(
    owner: ClassLikeNode,
    ownerKind: UmlClassKind,
    edges: CodebaseASGEdge[]
  ): UmlMember[] {
    const members: UmlMember[] = [];

    if (owner.type === 'ENUM') {
      for (const constant of owner.constants) {
        members.push(this.buildConstant(owner.fqn, constant));
      }
    }
    for (const edge of edges) {
      const memberFqn =
        edge.type === 'HAS_FIELD' && edge.ownerFqn === owner.fqn
          ? edge.fieldFqn
          : // Inherited methods (e.g. all of JPanel's) aren't drawn as members.
            edge.type === 'HAS_METHOD' &&
              edge.ownerFqn === owner.fqn &&
              !edge.isInherited
            ? edge.methodFqn
            : undefined;
      const member = memberFqn ? this.nodesByFqn.get(memberFqn) : undefined;

      if (member?.type === 'FIELD') {
        members.push(this.buildField(member, ownerKind));
      } else if (member?.type === 'METHOD') {
        members.push(this.buildMethod(member, ownerKind));
      }
    }
    return members;
  }

  private buildConstant(ownerFqn: string, constant: string): UmlMember {
    const fqn = `${ownerFqn}.${constant}`;
    return {
      fqn,
      kind: 'constant',
      umlText: constant,
      codeText: `${constant},`,
      patternInstanceIds: this.instanceIdsOf(fqn),
    };
  }

  private buildField(field: FieldNode, ownerKind: UmlClassKind): UmlMember {
    const type = shortTypeName(field.typeFqn);
    const visibility = umlVisibility(field.modifiers, ownerKind);
    return {
      fqn: field.fqn,
      kind: 'field',
      umlText: `${visibility} ${field.name}: ${type}${umlTags(field.modifiers)}`,
      codeText: `${javaModifiers(field.modifiers)}${type} ${field.name};`,
      patternInstanceIds: this.instanceIdsOf(field.fqn),
    };
  }

  private buildMethod(method: MethodNode, ownerKind: UmlClassKind): UmlMember {
    const returnType = shortTypeName(method.returnTypeFqn);
    const parameters = shortParameterNames(method.parameterFqns);
    const visibility = umlVisibility(method.modifiers, ownerKind);
    const signature = `${method.name}(${parameters})`;
    return {
      fqn: method.fqn,
      kind: 'method',
      umlText: `${visibility} ${signature}: ${returnType}${umlTags(method.modifiers)}`,
      codeText: `${javaModifiers(method.modifiers)}${returnType} ${signature};`,
      patternInstanceIds: this.instanceIdsOf(method.fqn),
    };
  }

  private buildRelationships(edges: CodebaseASGEdge[]): UmlRelationship[] {
    const relationships = new Map<string, UmlRelationship>();
    for (const edge of edges) {
      const relationship = this.toRelationship(edge);
      if (relationship) relationships.set(relationship.id, relationship);
    }
    return [...relationships.values()];
  }

  private toRelationship(edge: CodebaseASGEdge): UmlRelationship | undefined {
    if (edge.type === 'EXTENDS') {
      return this.buildRelationship(
        'extends',
        edge.childClassFqn,
        edge.parentClassFqn
      );
    }
    if (edge.type === 'IMPLEMENTS') {
      return this.buildRelationship(
        'implements',
        edge.implementingClassFqn,
        edge.interfaceFqn
      );
    }
    if (edge.type === 'HAS_FIELD') {
      const field = this.nodesByFqn.get(edge.fieldFqn);
      if (field?.type === 'FIELD') {
        return this.buildRelationship(
          'association',
          edge.ownerFqn,
          field.typeFqn
        );
      }
    }
    return undefined;
  }

  private buildRelationship(
    kind: UmlRelationship['kind'],
    fromReference: string,
    toReference: string
  ): UmlRelationship | undefined {
    const fromFqn = this.resolveClassFqn(fromReference);
    const toFqn = this.resolveClassFqn(toReference);
    if (!fromFqn || !toFqn || fromFqn === toFqn) return undefined;

    const id = `${kind}:${fromFqn}->${toFqn}`;
    return {
      id,
      kind,
      fromFqn,
      toFqn,
      patternInstanceIds: this.instanceIdsOf(id),
    };
  }

  /**
   * The same diagram with each pattern instance collapsed into the node its
   * SimplifiedView draws: the classes it covers disappear, arrows that
   * crossed its boundary re-point to the node, and arrows inside it are
   * dropped.
   */
  private buildSimplifiedDiagram(): {
    classes: UmlClass[];
    relationships: UmlRelationship[];
  } {
    const nodeFqnByClassFqn = new Map<string, string>();
    const simplifiedNodes: UmlClass[] = [];

    for (const instance of this.patternInstances) {
      if (instance.simplifiedView === undefined) continue;

      const node = this.simplifiedViewFactory.create(instance).umlClass();
      simplifiedNodes.push(node);
      for (const classFqn of instance.classFqns) {
        if (!nodeFqnByClassFqn.has(classFqn)) {
          nodeFqnByClassFqn.set(classFqn, node.fqn);
        }
      }
    }

    if (simplifiedNodes.length === 0) {
      return { classes: this.classes, relationships: this.relationships };
    }

    const classes = [
      ...this.classes.filter(
        (umlClass) => !nodeFqnByClassFqn.has(umlClass.fqn)
      ),
      ...simplifiedNodes,
    ];

    const instanceIdByNodeFqn = new Map(
      simplifiedNodes.map((node) => [node.fqn, node.patternInstanceIds[0]])
    );
    const relationships = new Map<string, UmlRelationship>();
    for (const relationship of this.relationships) {
      const fromFqn =
        nodeFqnByClassFqn.get(relationship.fromFqn) ?? relationship.fromFqn;
      const toFqn =
        nodeFqnByClassFqn.get(relationship.toFqn) ?? relationship.toFqn;
      if (fromFqn === toFqn) continue;

      const patternInstanceIds = new Set(relationship.patternInstanceIds);
      for (const endpoint of [relationship.fromFqn, relationship.toFqn]) {
        const nodeFqn = nodeFqnByClassFqn.get(endpoint);
        const instanceId = nodeFqn
          ? instanceIdByNodeFqn.get(nodeFqn)
          : undefined;
        if (instanceId) patternInstanceIds.add(instanceId);
      }

      const id = `${relationship.kind}:${fromFqn}->${toFqn}`;
      relationships.set(id, {
        id,
        kind: relationship.kind,
        fromFqn,
        toFqn,
        patternInstanceIds: [...patternInstanceIds],
      });
    }

    return { classes, relationships: [...relationships.values()] };
  }

  private resolveClassFqn(reference: string): string | undefined {
    const exactMatch = this.classNodes.find((node) => node.fqn === reference);
    if (exactMatch) return exactMatch.fqn;

    const nameMatches = this.classNodes.filter(
      (node) => node.name === reference
    );
    return nameMatches.length === 1 ? nameMatches[0].fqn : undefined;
  }
}
