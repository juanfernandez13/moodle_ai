// Runs one exported hook function of the client on its own, with plain-array state and the dependencies handed in.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import ts from "typescript";

export function publicFunction<T>(
  path: URL,
  name: string,
  dependencies: Record<string, unknown>,
): T {
  const source = readFileSync(path, "utf8");
  const ast = ts.createSourceFile(
    path.pathname,
    source,
    ts.ScriptTarget.ESNext,
    true,
  );
  const declaration = ast.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === name,
  );
  assert.ok(declaration, name);
  const compiled = ts
    .transpileModule(declaration.getText(ast), {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    })
    .outputText.replace(/^export /, "");
  return new Function(
    ...Object.keys(dependencies),
    `${compiled}; return ${name};`,
  )(...Object.values(dependencies)) as T;
}

export function stateFixture() {
  let cursor = 0;
  const states: unknown[] = [];
  function useState<T>(initial: T): [T, (next: T | ((value: T) => T)) => void] {
    const index = cursor++;
    if (!(index in states)) states[index] = initial;
    return [
      states[index] as T,
      (next) => {
        states[index] =
          typeof next === "function"
            ? (next as (value: T) => T)(states[index] as T)
            : next;
      },
    ];
  }
  return {
    hooks: {
      useState,
      useRef: <T>(initial: T) => useState({ current: initial })[0],
      useCallback: <T>(callback: T) => callback,
      useEffect() {},
    },
    render<T>(hook: () => T) {
      cursor = 0;
      return hook();
    },
  };
}
