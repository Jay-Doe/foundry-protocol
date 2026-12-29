import { typescriptLanguage } from '@codemirror/lang-javascript';

export interface VariableInfo {
  name: string;
  kind: 'const' | 'let' | 'var';
  typeAnnotation: string | null;
  references: string[];
  operators: string[];
  exported: boolean;
}

export interface FunctionInfo {
  name: string;
  exported: boolean;
  paramTypes: string[];
  returnType: string | null;
  calls: string[];
}

export interface SourceInspection {
  syntaxErrors: number;
  defaultExportOperators: string[];
  defaultExportHasBinary: boolean;
  variables: VariableInfo[];
  functions: FunctionInfo[];
}

export function inspectTypeScript(source: string): SourceInspection {
  const tree = typescriptLanguage.parser.parse(source);
  let syntaxErrors = 0;
  const defaultExportOperators: string[] = [];
  let defaultExportHasBinary = false;
  const variables: VariableInfo[] = [];
  const functions: FunctionInfo[] = [];

  const text = (from: number, to: number) => source.slice(from, to).trim();

  tree.iterate({
    enter(node) {
      if (node.type.isError) syntaxErrors += 1;

      if (node.name === 'ExportDeclaration') {
        const snippet = text(node.from, node.to);
        if (/^export\s+default\b/.test(snippet)) {
          node.node.cursor().iterate(sub => {
            if (sub.name === 'BinaryExpression') defaultExportHasBinary = true;
            if (sub.name === 'ArithOp') defaultExportOperators.push(text(sub.from, sub.to));
          });
        }
      }

      if (node.name === 'VariableDeclaration') {
        const parent = node.node.parent;
        // Collect top-level or directly exported variable declarations.
        const isTopLevel = parent?.name === 'Script' || (parent?.name === 'ExportDeclaration' && parent.parent?.name === 'Script');
        if (!isTopLevel) return;
        const exported = parent?.name === 'ExportDeclaration';
        const declText = text(node.from, node.to);
        const kind: VariableInfo['kind'] = declText.startsWith('const ')
          ? 'const'
          : declText.startsWith('let ')
            ? 'let'
            : 'var';

        let name = '';
        let typeAnnotation: string | null = null;
        const references: string[] = [];
        const operators: string[] = [];
        let seenEquals = false;

        const cursor = node.node.cursor();
        cursor.iterate(sub => {
          if (sub.name === 'VariableDefinition' && !name) {
            name = text(sub.from, sub.to);
          } else if (sub.name === 'TypeAnnotation' && !seenEquals && typeAnnotation === null) {
            typeAnnotation = text(sub.from, sub.to).replace(/^:\s*/, '');
          } else if (sub.name === 'Equals') {
            seenEquals = true;
          } else if (seenEquals) {
            if (sub.name === 'VariableName') references.push(text(sub.from, sub.to));
            if (sub.name === 'ArithOp') operators.push(text(sub.from, sub.to));
          }
        });

        if (name) {
          variables.push({ name, kind, typeAnnotation, references, operators, exported });
        }
      }

      if (node.name === 'FunctionDeclaration') {
        const parent = node.node.parent;
        const isTopLevel = parent?.name === 'Script' || (parent?.name === 'ExportDeclaration' && parent.parent?.name === 'Script');
        if (!isTopLevel) return;
        const exported = parent?.name === 'ExportDeclaration';
        let name = '';
        const paramTypes: string[] = [];
        let returnType: string | null = null;
        const calls: string[] = [];

        const fnNode = node.node;
        const def = fnNode.getChild('VariableDefinition');
        if (def) name = text(def.from, def.to);

        const paramList = fnNode.getChild('ParamList');
        if (paramList) {
          paramList.cursor().iterate(sub => {
            if (sub.name === 'TypeAnnotation') {
              paramTypes.push(text(sub.from, sub.to).replace(/^:\s*/, ''));
            }
          });
        }

        const directReturn = fnNode.getChild('TypeAnnotation');
        if (directReturn) {
          returnType = text(directReturn.from, directReturn.to).replace(/^:\s*/, '');
        }

        const block = fnNode.getChild('Block');
        if (block) {
          block.cursor().iterate(sub => {
            if (sub.name === 'CallExpression') {
              const callee = sub.node.firstChild;
              if (callee) calls.push(text(callee.from, callee.to));
            }
          });
        }

        if (name) {
          functions.push({ name, exported, paramTypes, returnType, calls });
        }
      }
    },
  });

  return {
    syntaxErrors,
    defaultExportOperators,
    defaultExportHasBinary,
    variables,
    functions,
  };
}
