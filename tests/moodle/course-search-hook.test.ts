// A busca de disciplina enquanto se digita: nada antes da hora, uma pausa antes de pedir, e o pedido velho não vence o novo.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { searchableQuery } from "../../src/client/features/moodle/helpers/course-query.ts";
import type { useCourseSearch } from "../../src/client/features/moodle/hooks/use-course-search.ts";
import type { MoodleCourse } from "../../src/client/features/moodle/types.ts";
import { publicFunction, stateFixture } from "./hook-harness.ts";

const path = new URL(
  "../../src/client/features/moodle/hooks/use-course-search.ts",
  import.meta.url,
);
type Search = (
  query: string,
  signal: AbortSignal,
) => Promise<MoodleCourse[] | null>;
function fixture(search: Search) {
  const state = stateFixture();
  const hook = publicFunction<typeof useCourseSearch>(path, "useCourseSearch", {
    ...state.hooks,
    searchableQuery,
  });
  return () => state.render(() => hook(search));
}
const course = (id: number, title: string): MoodleCourse => ({ id, title });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("o que vale uma busca: qualquer número, ou ao menos três letras", () => {
  for (const [typed, expected] of [
    ["", null],
    ["  ", null],
    ["re", null],
    ["--", null],
    ["12", "12"],
    [" 7 ", "7"],
    ["1234567890123", null],
    ["red", "red"],
    ["  Redes   de  Redes ", "Redes de Redes"],
    ["Álg", "Álg"],
    ["a\u0007bc", "a bc"],
    ["x".repeat(101), null],
  ] as const)
    assert.equal(searchableQuery(typed), expected, JSON.stringify(typed));
});

test("nada é pedido ao Moodle enquanto o texto não vale uma busca, nem ao abrir", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const calls: string[] = [];
    const render = fixture(async (query) => {
      calls.push(query);
      return [];
    });
    assert.equal(render().state, "idle");
    render().change("");
    render().change("re");
    mock.timers.tick(5000);
    assert.deepEqual(calls, []);
    assert.equal(render().state, "idle");
    assert.equal(render().text, "re");
  } finally {
    mock.timers.reset();
  }
});

test("o pedido espera uma pausa na digitação e só o último texto é pedido", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const calls: string[] = [];
    const render = fixture(async (query) => {
      calls.push(query);
      return [course(2, "Redes")];
    });
    render().change("red");
    mock.timers.tick(200);
    render().change("rede");
    mock.timers.tick(200);
    render().change("redes");
    assert.equal(render().state, "waiting");
    mock.timers.tick(349);
    assert.deepEqual(calls, []);
    mock.timers.tick(1);
    assert.deepEqual(calls, ["redes"]);
    assert.equal(render().state, "searching");
    await settle();
    assert.equal(render().state, "done");
    assert.deepEqual(render().results, [course(2, "Redes")]);
  } finally {
    mock.timers.reset();
  }
});

test("só há estado de procura com um pedido no ar, e um número vai direto", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let answer: ((value: MoodleCourse[]) => void) | undefined;
    const render = fixture(
      () =>
        new Promise<MoodleCourse[]>((resolve) => {
          answer = resolve;
        }),
    );
    render().change("7");
    assert.equal(render().state, "waiting");
    mock.timers.tick(350);
    assert.equal(render().state, "searching");
    answer!([]);
    await settle();
    assert.equal(render().state, "done");
    assert.deepEqual(render().results, []);
  } finally {
    mock.timers.reset();
  }
});

test("digitar de novo cancela o pedido em andamento e descarta a resposta atrasada dele", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const signals: AbortSignal[] = [];
    const answers: ((value: MoodleCourse[]) => void)[] = [];
    const render = fixture(
      (_query, signal) =>
        new Promise<MoodleCourse[]>((resolve) => {
          signals.push(signal);
          answers.push(resolve);
        }),
    );
    render().change("redes");
    mock.timers.tick(350);
    render().change("banco");
    assert.equal(signals[0]!.aborted, true);
    mock.timers.tick(350);
    assert.equal(signals.length, 2);
    // A resposta atrasada da primeira chega depois e não aparece.
    answers[0]!([course(2, "Redes")]);
    await settle();
    assert.deepEqual(render().results, []);
    assert.equal(render().state, "searching");
    answers[1]!([course(3, "Banco de dados")]);
    await settle();
    assert.deepEqual(render().results, [course(3, "Banco de dados")]);
    assert.equal(render().state, "done");
  } finally {
    mock.timers.reset();
  }
});

test("apagar o texto cancela tudo e limpa a lista", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const signals: AbortSignal[] = [];
    const render = fixture(async (_query, signal) => {
      signals.push(signal);
      return [course(2, "Redes")];
    });
    render().change("redes");
    mock.timers.tick(350);
    await settle();
    assert.equal(render().results.length, 1);
    render().change("redes 2");
    mock.timers.tick(350);
    render().change("");
    assert.equal(signals[1]!.aborted, true);
    assert.deepEqual(render().results, []);
    assert.equal(render().state, "idle");
  } finally {
    mock.timers.reset();
  }
});

test("falha mostra a frase e deixa tentar de novo", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let fail = true;
    const render = fixture(async () => {
      if (fail)
        throw new Error("O Moodle demorou para responder. Tente de novo.");
      return [course(2, "Redes")];
    });
    render().change("redes");
    mock.timers.tick(350);
    await settle();
    assert.equal(render().state, "failed");
    assert.equal(
      render().error,
      "O Moodle demorou para responder. Tente de novo.",
    );
    fail = false;
    render().retry();
    await settle();
    assert.equal(render().state, "done");
    assert.equal(render().error, "");
    assert.equal(render().results.length, 1);
  } finally {
    mock.timers.reset();
  }
});

test("resposta nula (a conexão mudou no caminho) não deixa nada na tela, e reset zera a busca", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let value: MoodleCourse[] | null = null;
    const render = fixture(async () => value);
    render().change("redes");
    mock.timers.tick(350);
    await settle();
    assert.equal(render().state, "idle");
    assert.deepEqual(render().results, []);
    value = [course(2, "Redes")];
    render().change("redes!");
    mock.timers.tick(350);
    await settle();
    assert.equal(render().results.length, 1);
    render().reset();
    assert.equal(render().text, "");
    assert.deepEqual(render().results, []);
    assert.equal(render().state, "idle");
  } finally {
    mock.timers.reset();
  }
});
