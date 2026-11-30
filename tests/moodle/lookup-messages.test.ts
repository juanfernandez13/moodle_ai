// As frases da busca de disciplina chegam em palavras simples, e uma busca trocada por outra não vira mensagem.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readMoodleCourses } from "../../src/client/features/moodle/helpers/moodle-api.ts";

async function withFetch<T>(answer: Response | Error, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}
const failure = (message: string, status = 502, code = "x") =>
  Response.json({ ok: false, issues: [{ code, message }] }, { status });

test("busca trocada por outra (409 search_replaced) é um cancelamento, não uma frase na tela", async () => {
  await withFetch(failure("Outra busca tomou o lugar desta. Digite de novo.", 409, "search_replaced"), async () => {
    await assert.rejects(readMoodleCourses("redes"), (error: Error) => error.name === "AbortError");
  });
});

test("frases técnicas do servidor viram frases curtas, sempre com o que fazer", async () => {
  for (const [server, plain] of [
    ["O Moodle tentou acessar um endereço fora da origem ou instalação configurada.", /não respondeu como esperado\. Tente de novo/],
    ["Use até 100 letras, sem símbolos de controle.", /só letras e números/],
    ["O prazo da solicitação ao Moodle foi esgotado.", /demorou demais\. Tente de novo/],
    ["A sessão Moodle expirou. Conecte novamente.", /Entre de novo/],
  ] as const)
    await withFetch(failure(server), async () => {
      await assert.rejects(readMoodleCourses("redes"), (error: Error) => plain.test(error.message), server);
    });
});

test("página de erro do host (504 em HTML) e falta de rede dão frases próprias", async () => {
  await withFetch(new Response("<html>Gateway Timeout</html>", { status: 504 }), async () => {
    await assert.rejects(readMoodleCourses("redes"), /demorou para responder\. Tente de novo/);
  });
  await withFetch(new TypeError("fetch failed"), async () => {
    await assert.rejects(readMoodleCourses("redes"), /Confira a internet e tente de novo/);
  });
});
