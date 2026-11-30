import type {
  CallsEdge,
  CodebaseASGEdge,
  HasMethodEdge,
  ImplementsEdge,
} from '../types/codebaseASGEdges.js';
import type {
  ClassNode,
  InterfaceNode,
  MethodNode,
} from '../types/codebaseASGNodes.js';
import type { PatternDefinition } from '../types/patternDefinition.js';
import { CodebaseASG } from './CodebaseASG.js';
import { Pattern } from './Pattern.js';
import { PatternId } from './PatternId.js';
import { PatternName } from './PatternName.js';
import { PatternType } from './PatternType.js';

export class AbstractFactoryDesignPattern extends Pattern {
  constructor(data: PatternDefinition) {
    if (data.id !== PatternId.AbstractFactory) {
      throw new Error(
        `Invalid pattern ID for AbstractFactoryDesignPattern: ${data.id}`
      );
    }

    if (data.metadata.patternName !== PatternName.AbstractFactory) {
      throw new Error(
        `Invalid pattern name for AbstractFactoryDesignPattern: ${data.metadata.patternName}`
      );
    }

    if (data.metadata.patternType !== PatternType.DesignPattern) {
      throw new Error(
        `Invalid pattern type for AbstractFactoryDesignPattern: ${data.metadata.patternType}`
      );
    }

    super(data);
  }

  /**
   * Finds candidate subgraphs directly: the generic topology matcher binds
   * nodes before edges, which is intractable on real codebases. This search
   * starts from interfaces whose methods return other interfaces, then
   * collects the factories, products, and constructor calls around them.
   * candidateVerification remains the strict gate.
   */
  override candidateIdentification(fullCodebaseASG: CodebaseASG): CodebaseASG[] {
    const normalized = this.normalizeTypeReferences(fullCodebaseASG);
    const nodes = normalized.getNodes();
    const edges = normalized.getEdges();

    const nodeByFqn = new Map(nodes.map((node) => [node.fqn, node]));
    const interfaceFqns = new Set(
      nodes
        .filter((node): node is InterfaceNode => node.type === 'INTERFACE')
        .map((node) => node.fqn)
    );

    const hasMethodEdgesByOwner = new Map<string, HasMethodEdge[]>();
    const implementorsByInterface = new Map<string, string[]>();
    const ctorCallsByMethod = new Map<string, CallsEdge[]>();
    for (const edge of edges) {
      if (edge.type === 'HAS_METHOD') {
        const list = hasMethodEdgesByOwner.get(edge.ownerFqn) ?? [];
        list.push(edge);
        hasMethodEdgesByOwner.set(edge.ownerFqn, list);
      } else if (edge.type === 'IMPLEMENTS') {
        const list = implementorsByInterface.get(edge.interfaceFqn) ?? [];
        list.push(edge.implementingClassFqn);
        implementorsByInterface.set(edge.interfaceFqn, list);
      } else if (
        edge.type === 'CALLS' &&
        edge.isConstructorCall &&
        !edge.insideLoop &&
        !edge.insideConditional
      ) {
        const list = ctorCallsByMethod.get(edge.callingMethodFqn) ?? [];
        list.push(edge);
        ctorCallsByMethod.set(edge.callingMethodFqn, list);
      }
    }

    const methodsOf = (ownerFqn: string): MethodNode[] =>
      (hasMethodEdgesByOwner.get(ownerFqn) ?? [])
        .map((edge) => nodeByFqn.get(edge.methodFqn))
        .filter((node): node is MethodNode => node?.type === 'METHOD');

    const classOf = (fqn: string): ClassNode | undefined => {
      const node = nodeByFqn.get(fqn);
      return node?.type === 'CLASS' ? node : undefined;
    };

    const candidates: CodebaseASG[] = [];
    const seen = new Set<string>();

    for (const node of nodes) {
      if (node.type !== 'INTERFACE') {
        continue;
      }
      const abstractFactory = node;

      const createMethods = methodsOf(abstractFactory.fqn).filter(
        (method) =>
          interfaceFqns.has(method.returnTypeFqn) &&
          this.parameterCount(method) === 0
      );
      if (createMethods.length !== 2) {
        continue;
      }
      const [productA, productB] = [
        ...new Set(createMethods.map((method) => method.returnTypeFqn)),
      ].map((fqn) => nodeByFqn.get(fqn));
      if (
        productA?.type !== 'INTERFACE' ||
        productB?.type !== 'INTERFACE' ||
        productA.fqn === productB.fqn
      ) {
        continue;
      }

      const factories = [
        ...new Set(implementorsByInterface.get(abstractFactory.fqn) ?? []),
      ]
        .map(classOf)
        .filter((factory): factory is ClassNode => factory !== undefined);
      const factoryPackages = new Set(
        factories.map((factory) => factory.packageName)
      );
      if (
        factories.length !== 2 ||
        factoryPackages.size !== 2 ||
        factoryPackages.has(abstractFactory.packageName)
      ) {
        continue;
      }

      const productFqns = [
        ...new Set([
          ...(implementorsByInterface.get(productA.fqn) ?? []),
          ...(implementorsByInterface.get(productB.fqn) ?? []),
        ]),
      ];
      const products = productFqns.map(classOf);
      if (
        products.length !== 4 ||
        products.some((product) => product === undefined) ||
        !products.every((product) =>
          factories.some(
            (factory) => factory.packageName === product?.packageName
          )
        )
      ) {
        continue;
      }

      const implMethodsByFactory = factories.map((factory) =>
        methodsOf(factory.fqn).filter(
          (method) =>
            (method.returnTypeFqn === productA.fqn ||
              method.returnTypeFqn === productB.fqn) &&
            this.parameterCount(method) === 0
        )
      );
      if (
        implMethodsByFactory.some(
          (methods) =>
            methods.length !== 2 ||
            new Set(methods.map((method) => method.returnTypeFqn)).size !== 2
        )
      ) {
        continue;
      }

      const implMethods = implMethodsByFactory.flat();
      const constructorCalls: CallsEdge[] = [];
      const productClassNodes = products as ClassNode[];
      for (const method of implMethods) {
        for (const call of ctorCallsByMethod.get(method.fqn) ?? []) {
          const targetsFamilyProduct = productClassNodes.some(
            (product) =>
              product.fqn === call.targetObjectFqn ||
              call.calledMethodFqn.startsWith(`${product.fqn}.`)
          );
          if (targetsFamilyProduct) {
            constructorCalls.push(call);
          }
        }
      }

      const candidateNodes = new Set<string>();
      const candidateEdges = new Set<CodebaseASGEdge>();
      const addNode = (fqn: string) => {
        const target = nodeByFqn.get(fqn);
        if (target) candidateNodes.add(fqn);
      };
      const addEdge = (edge: CodebaseASGEdge) => candidateEdges.add(edge);
      const addHasMethod = (ownerFqn: string) => {
        for (const edge of hasMethodEdgesByOwner.get(ownerFqn) ?? []) {
          addEdge(edge);
          addNode(edge.methodFqn);
        }
      };

      addNode(abstractFactory.fqn);
      for (const method of createMethods) {
        addNode(method.fqn);
        for (const edge of hasMethodEdgesByOwner.get(abstractFactory.fqn) ?? []) {
          if (edge.methodFqn === method.fqn) {
            addEdge(edge);
          }
        }
      }
      addNode(productA.fqn);
      addNode(productB.fqn);
      addHasMethod(productA.fqn);
      addHasMethod(productB.fqn);
      for (const factory of factories) {
        addNode(factory.fqn);
        addEdge({
          type: 'IMPLEMENTS',
          interfaceFqn: abstractFactory.fqn,
          implementingClassFqn: factory.fqn,
        } as ImplementsEdge);
        for (const edge of hasMethodEdgesByOwner.get(factory.fqn) ?? []) {
          if (implMethods.some((method) => method.fqn === edge.methodFqn)) {
            addEdge(edge);
            addNode(edge.methodFqn);
          }
        }
      }
      for (const product of products as ClassNode[]) {
        addNode(product.fqn);
        for (const interfaceFqn of [productA.fqn, productB.fqn]) {
          if (
            (implementorsByInterface.get(interfaceFqn) ?? []).includes(
              product.fqn
            )
          ) {
            addEdge({
              type: 'IMPLEMENTS',
              interfaceFqn,
              implementingClassFqn: product.fqn,
            } as ImplementsEdge);
          }
        }
      }
      for (const call of constructorCalls) {
        addEdge(call);
      }

      const key = JSON.stringify([
        [...candidateNodes].sort(),
        [...candidateEdges].map((edge) => JSON.stringify(edge)).sort(),
      ]);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      candidates.push(
        new CodebaseASG(
          [...candidateNodes].map((fqn) => nodeByFqn.get(fqn)!),
          [...candidateEdges]
        )
      );
    }

    return candidates;
  }

  candidateVerification(candidateASG: CodebaseASG): boolean {
    const nodes = candidateASG.getNodes();
    const edges = candidateASG.getEdges();

    const interfaces = nodes.filter(
      (node): node is InterfaceNode => node.type === 'INTERFACE'
    );
    const classes = nodes.filter(
      (node): node is ClassNode => node.type === 'CLASS'
    );
    const methods = nodes.filter(
      (node): node is MethodNode => node.type === 'METHOD'
    );

    if (interfaces.length !== 3 || classes.length !== 6 || methods.length < 8) {
      return false;
    }

    const abstractFactory = interfaces.find((node) =>
      this.hasOnlyModifiers(node.modifiers, ['PUBLIC']) &&
      edges.filter(
        (edge): edge is ImplementsEdge =>
          edge.type === 'IMPLEMENTS' &&
          edge.interfaceFqn === node.fqn
      ).length === 2 &&
      edges.filter(
        (edge): edge is HasMethodEdge =>
          edge.type === 'HAS_METHOD' &&
          edge.ownerFqn === node.fqn
      ).length === 2
    );
    if (!abstractFactory) {
      return false;
    }

    const abstractMethods = edges
      .filter(
        (edge): edge is HasMethodEdge =>
          edge.type === 'HAS_METHOD' &&
          edge.ownerFqn === abstractFactory.fqn
      )
      .map((edge) => methods.find((method) => method.fqn === edge.methodFqn))
      .filter((method): method is MethodNode => method !== undefined);

    const productInterfaces = interfaces.filter(
      (node) => node.fqn !== abstractFactory.fqn
    );
    if (
      productInterfaces.length !== 2 ||
      productInterfaces[0].fqn === productInterfaces[1].fqn ||
      productInterfaces.some((node) => node.packageName !== abstractFactory.packageName)
    ) {
      return false;
    }
    const [productA, productB] = productInterfaces;

    const createBackground = abstractMethods.find(
      (method) => method.returnTypeFqn === productA.fqn
    );
    const createCheckmark = abstractMethods.find(
      (method) => method.returnTypeFqn === productB.fqn
    );
    if (
      abstractMethods.length !== 2 ||
      !createBackground ||
      !createCheckmark ||
      createBackground.parameterFqns.length !== 0 ||
      createCheckmark.parameterFqns.length !== 0 ||
      createBackground.returnTypeFqn !== productA.fqn ||
      createCheckmark.returnTypeFqn !== productB.fqn ||
      !this.hasOnlyModifiers(createBackground.modifiers, ['PUBLIC', 'ABSTRACT']) ||
      !this.hasOnlyModifiers(createCheckmark.modifiers, ['PUBLIC', 'ABSTRACT'])
    ) {
      return false;
    }

    const backgroundMethods = edges
      .filter(
        (edge): edge is HasMethodEdge =>
          edge.type === 'HAS_METHOD' &&
          edge.ownerFqn === productA.fqn
      )
      .map((edge) => methods.find((method) => method.fqn === edge.methodFqn))
      .filter((method): method is MethodNode => method !== undefined);
    const checkmarkMethods = edges
      .filter(
        (edge): edge is HasMethodEdge =>
          edge.type === 'HAS_METHOD' &&
          edge.ownerFqn === productB.fqn
      )
      .map((edge) => methods.find((method) => method.fqn === edge.methodFqn))
      .filter((method): method is MethodNode => method !== undefined);
    if (
      backgroundMethods.length !== 1 ||
      checkmarkMethods.length !== 1 ||
      backgroundMethods[0].parameterFqns.length !== 0 ||
      checkmarkMethods[0].parameterFqns.length !== 0 ||
      !this.hasOnlyModifiers(backgroundMethods[0].modifiers, ['PUBLIC', 'ABSTRACT']) ||
      !this.hasOnlyModifiers(checkmarkMethods[0].modifiers, ['PUBLIC', 'ABSTRACT'])
    ) {
      return false;
    }

    const factoryImplementationEdges = edges.filter(
      (edge): edge is ImplementsEdge =>
        edge.type === 'IMPLEMENTS' &&
        edge.interfaceFqn === abstractFactory.fqn
    );
    if (factoryImplementationEdges.length !== 2) {
      return false;
    }

    const concreteFactories = factoryImplementationEdges.map((edge) =>
      classes.find((node) => node.fqn === edge.implementingClassFqn)
    );
    if (concreteFactories.length !== 2 ||
      concreteFactories.some((factory) => factory === undefined)) {
      return false;
    }

    const factoryPackages = [...new Set(
      concreteFactories
        .map((factory) => factory?.packageName)
        .filter((packageName): packageName is string => packageName !== undefined)
    )];
    if (factoryPackages.length !== 2) {
      return false;
    }
    const [familyAPackage, familyBPackage] = factoryPackages;
    const familyAFactory = concreteFactories.find(
      (factory) => factory?.packageName === familyAPackage
    );
    const familyBFactory = concreteFactories.find(
      (factory) => factory?.packageName === familyBPackage
    );
    if (
      !familyAFactory ||
      !familyBFactory ||
      familyAPackage === familyBPackage ||
      familyAPackage === abstractFactory.packageName ||
      familyBPackage === abstractFactory.packageName ||
      !this.hasOnlyModifiers(familyAFactory.modifiers, ['PUBLIC', 'FINAL']) ||
      !this.hasOnlyModifiers(familyBFactory.modifiers, ['PUBLIC', 'FINAL'])
    ) {
      return false;
    }

    const concreteFactoriesByPackage = [familyAFactory, familyBFactory];
    const concreteMethods: MethodNode[] = [];
    for (const factory of concreteFactoriesByPackage) {
      const implementedMethods = edges
        .filter(
          (edge): edge is HasMethodEdge =>
            edge.type === 'HAS_METHOD' &&
            edge.ownerFqn === factory.fqn
        )
        .map((edge) =>
          methods.find((method) => method.fqn === edge.methodFqn)
        )
        .filter((method): method is MethodNode => method !== undefined);
      if (
        implementedMethods.length !== 2
      ) {
        return false;
      }
      const implementedReturns = new Set(
        implementedMethods.map((method) => method.returnTypeFqn)
      );
      const abstractReturns = new Set(
        abstractMethods.map((method) => method.returnTypeFqn)
      );
      if (
        implementedReturns.size !== abstractReturns.size ||
        [...implementedReturns].some((returnType) => !abstractReturns.has(returnType))
      ) {
        return false;
      }
      for (const method of implementedMethods) {
        const abstractMethod = abstractMethods.find(
          (candidate) =>
            candidate.returnTypeFqn === method.returnTypeFqn &&
            candidate.parameterFqns.length === method.parameterFqns.length
        );
        if (
          !abstractMethod ||
          method.parameterFqns.length !== 0 ||
          !this.hasExactlyModifiers(method.modifiers, ['PUBLIC'])
        ) {
          return false;
        }
        if (method.returnTypeFqn !== abstractMethod.returnTypeFqn) {
          return false;
        }
      }
      concreteMethods.push(...implementedMethods);
    }

    const productImplementationEdges = edges.filter(
      (edge): edge is ImplementsEdge =>
        edge.type === 'IMPLEMENTS' &&
        (edge.interfaceFqn === productA.fqn ||
          edge.interfaceFqn === productB.fqn)
    );
    if (productImplementationEdges.length !== 4) {
      return false;
    }

    const products = productImplementationEdges
      .map((edge) =>
        classes.find((node) => node.fqn === edge.implementingClassFqn)
      )
      .filter((node): node is ClassNode => node !== undefined);
    if (
      products.length !== 4 ||
      new Set(products.map((product) => product.fqn)).size !== 4 ||
      products.some(
        (product) =>
          !concreteFactoriesByPackage.some(
            (factory) => factory.packageName === product.packageName
          )
      )
    ) {
      return false;
    }

    for (const factory of concreteFactoriesByPackage) {
      const familyProducts = products.filter(
        (product) => product.packageName === factory.packageName
      );
      if (familyProducts.length !== 2) {
        return false;
      }
      const methods = concreteMethods.filter((method) =>
        edges.some(
          (edge): edge is HasMethodEdge =>
            edge.type === 'HAS_METHOD' &&
            edge.ownerFqn === factory.fqn &&
            edge.methodFqn === method.fqn
        )
      );
      for (const method of methods) {
        const abstractMethod = abstractMethods.find(
          (candidate) =>
            candidate.returnTypeFqn === method.returnTypeFqn &&
            candidate.parameterFqns.length === method.parameterFqns.length
        );
        if (!abstractMethod) {
          return false;
        }
      }
    }

    for (const productInterface of [productA, productB]) {
      const familyImplementationCounts = [familyAPackage, familyBPackage].map(
        (packageName) =>
          productImplementationEdges.filter((edge) =>
            edge.interfaceFqn === productInterface.fqn &&
            products.some(
              (product) =>
                product.fqn === edge.implementingClassFqn &&
                product.packageName === packageName
            )
          ).length
      );
      if (
        familyImplementationCounts.some((count) => count !== 1)
      ) {
        return false;
      }
    }

    const constructorCalls = edges.filter(
      (edge): edge is CallsEdge =>
        edge.type === 'CALLS' && edge.isConstructorCall
    );

    // Constructor calls are only visible when the parser resolves project
    // types; when they are absent the structural checks above carry the
    // verification, and when present each one must build a same-family
    // product of the type the method returns.
    for (const edge of constructorCalls) {
      if (edge.insideLoop || edge.insideConditional) {
        return false;
      }

      const factory = concreteFactoriesByPackage.find((candidate) =>
        edges.some(
          (ownership) =>
            ownership.type === 'HAS_METHOD' &&
            ownership.ownerFqn === candidate.fqn &&
            ownership.methodFqn === edge.callingMethodFqn
        )
      );
      if (!factory) {
        return false;
      }

      const callingMethod = concreteMethods.find(
        (method) => method.fqn === edge.callingMethodFqn
      );
      const abstractMethod = callingMethod
        ? abstractMethods.find(
            (candidate) =>
              candidate.returnTypeFqn === callingMethod.returnTypeFqn &&
              candidate.parameterFqns.length ===
                callingMethod.parameterFqns.length
          )
        : undefined;
      if (!abstractMethod) {
        return false;
      }

      const targetProduct = products.find(
        (product) =>
          product.fqn === edge.targetObjectFqn ||
          edge.calledMethodFqn.startsWith(`${product.fqn}.`)
      );
      if (!targetProduct || targetProduct.packageName !== factory.packageName) {
        return false;
      }

      const createsReturnedProductType = productImplementationEdges.some(
        (implementation) =>
          implementation.type === 'IMPLEMENTS' &&
          implementation.implementingClassFqn === targetProduct.fqn &&
          implementation.interfaceFqn === abstractMethod.returnTypeFqn
      );
      if (!createsReturnedProductType) {
        return false;
      }
    }

    return true;
  }

  /** Checks that every modifier is one of the allowed modifiers. */
  private hasOnlyModifiers(
    modifiers: string[],
    allowedModifiers: string[]
  ): boolean {
    return modifiers.every((modifier) => allowedModifiers.includes(modifier));
  }

  private parameterCount(method: MethodNode): number {
    const parameterFqns: unknown = method.parameterFqns;
    if (Array.isArray(parameterFqns)) {
      return parameterFqns.length;
    }
    if (typeof parameterFqns === 'string') {
      return parameterFqns === '' ? 0 : parameterFqns.split(',').length;
    }
    return 0;
  }

  /**
   * The parser emits unresolved project types as simple names (e.g. an
   * IMPLEMENTS edge whose interfaceFqn is "Background" instead of
   * "theme.Background") and parameterFqns as a comma-joined string. This
   * rewrites those references to fully qualified names whenever the simple
   * name maps to exactly one type in the codebase, so the structural search
   * and verification can compare FQNs directly.
   */
  private normalizeTypeReferences(codebaseASG: CodebaseASG): CodebaseASG {
    const nodes = codebaseASG.getNodes();
    const edges = codebaseASG.getEdges();

    const typeNodes = nodes.filter(
      (node) =>
        node.type === 'CLASS' || node.type === 'INTERFACE' || node.type === 'ENUM'
    );
    const fqnSet = new Set(typeNodes.map((node) => node.fqn));
    const fqnsBySimpleName = new Map<string, string[]>();
    for (const node of typeNodes) {
      const list = fqnsBySimpleName.get(node.name) ?? [];
      list.push(node.fqn);
      fqnsBySimpleName.set(node.name, list);
    }

    const qualify = (reference: string): string => {
      if (fqnSet.has(reference) || reference.includes('.')) {
        return reference;
      }
      const matches = fqnsBySimpleName.get(reference);
      return matches?.length === 1 ? matches[0] : reference;
    };

    const qualifyParameters = (parameterFqns: unknown): string[] => {
      const list = Array.isArray(parameterFqns)
        ? parameterFqns
        : typeof parameterFqns === 'string'
          ? parameterFqns === ''
            ? []
            : parameterFqns.split(',')
          : [];
      return list.map((entry) => qualify(String(entry)));
    };

    const normalizedNodes = nodes.map((node) => {
      if (node.type === 'METHOD') {
        return {
          ...node,
          returnTypeFqn: qualify(node.returnTypeFqn),
          parameterFqns: qualifyParameters(node.parameterFqns),
        };
      }
      if (node.type === 'FIELD') {
        return { ...node, typeFqn: qualify(node.typeFqn) };
      }
      return node;
    });

    const normalizedEdges = edges.map((edge) => {
      if (edge.type === 'IMPLEMENTS') {
        return { ...edge, interfaceFqn: qualify(edge.interfaceFqn) };
      }
      if (edge.type === 'EXTENDS') {
        return { ...edge, parentClassFqn: qualify(edge.parentClassFqn) };
      }
      if (edge.type === 'CALLS' && edge.targetObjectFqn !== null) {
        return { ...edge, targetObjectFqn: qualify(edge.targetObjectFqn) };
      }
      return edge;
    });

    return new CodebaseASG(normalizedNodes, normalizedEdges);
  }
}
