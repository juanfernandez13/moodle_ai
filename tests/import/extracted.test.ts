import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { POST } from "../../app/api/import/extracted/route.ts";
import {
  extractDocument,
  importDocuments,
  importExtracted,
} from "../../src/server/import/index.ts";
import { packExtracted } from "../../src/shared/import/extracted-request.ts";
import { EXTRACTED_REQUEST_BYTES } from "../../src/shared/import/request-size.ts";
import { chatReply, chatRequest } from "./ai-fake.ts";

const fixture = (name: string) =>
  readFile(new URL(`../fixtures/import/${name}`, import.meta.url));
const textFile = {
  id: "source-1",
  name: "planejamento.txt",
  mediaType: "text/plain",
  bytes: new Uint8Array(await fixture("topics.txt")),
};
const docxFile = {
  id: "source-1",
  name: "topicos.docx",
  mediaType:
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  bytes: new Uint8Array(await fixture("topicos-com-imagens.docx")),
};
const options = { profile: "docx-topicos-v1", provider: "offline" } as const;

test("os documentos lidos fora dão a mesma disciplina que os arquivos enviados, sem devolver arquivos", async () => {
  for (const file of [textFile, docxFile]) {
    const sent = await importDocuments({ files: [file], ...options });
    const read = await importExtracted({
      documents: packExtracted([await extractDocument(file)]).documents,
      ...options,
    });
    assert.equal(sent.ok, true, file.name);
    assert.equal(read.ok, true, file.name);
    if (!sent.ok || !read.ok) return;
    assert.deepEqual(read.draft, sent.draft);
    assert.deepEqual(read.preview, sent.preview);
    assert.deepEqual(read.provenance, sent.provenance);
    // Os arquivos ficam com quem leu: a resposta não os repete.
    assert.deepEqual(read.sources, []);
    assert.deepEqual(read.assets, []);
    assert.equal(sent.sources.length, 1);
  }
});

test("as figuras vão para a IA quando cabem; sem caber, vai só a referência e a disciplina é a mesma", async () => {
  const document = await extractDocument(docxFile);
  assert.ok(document.assets.length > 0);
  const offline = await importDocuments({ files: [docxFile], ...options });
  assert.equal(offline.ok, true);
  if (!offline.ok) return;
  const reply = JSON.stringify({
    draft: offline.draft,
    fields: offline.provenance.fields,
  });
  const ask = async (payload: ReturnType<typeof packExtracted>) => {
    let content: unknown;
    const result = await importExtracted(
      {
        documents: payload.documents,
        profile: "docx-topicos-v1",
        provider: "gemini",
        apiKey: "MEMORY-SECRET",
        model: "test-model",
      },
      {
        fetch: async (_url, init) => {
          content = chatRequest(init).messages[1]!.content;
          return chatReply(reply);
        },
      },
    );
    return { result, content };
  };

  const whole = packExtracted([document]);
  assert.equal(whole.imagesLeftOut, 0);
  const seen = await ask(whole);
  assert.equal(seen.result.ok, true);
  assert.ok(Array.isArray(seen.content));
  assert.equal(
    (seen.content as { type: string }[]).filter(
      (part) => part.type === "image_url",
    ).length,
    document.assets.length,
  );

  // Um limite em que só o texto cabe.
  const textBytes = JSON.stringify(whole.documents).length;
  const imageBytes = document.assets.reduce(
    (total, asset) => total + asset.size,
    0,
  );
  const textOnly = packExtracted([document], textBytes - imageBytes);
  assert.equal(textOnly.imagesLeftOut, document.assets.length);
  assert.ok(
    textOnly.documents[0]!.assets.every((asset) => asset.base64 === undefined),
  );
  const unseen = await ask(textOnly);
  assert.equal(unseen.result.ok, true);
  assert.equal(typeof unseen.content, "string");
  assert.ok(String(unseen.content).includes(document.assets[0]!.id));
  if (seen.result.ok && unseen.result.ok)
    assert.deepEqual(unseen.result.draft, seen.result.draft);
});

test("o texto que não cabe num envio é recusado antes de sair", async () => {
  const document = await extractDocument(textFile);
  assert.throws(
    () => packExtracted([document], 100),
    (error: unknown) =>
      error instanceof Error && /grande demais/.test(error.message),
  );
});

test("pedido torto é recusado: figura com tamanho errado, identidade repetida, campo a mais", async () => {
  const payload = packExtracted([await extractDocument(docxFile)]);
  const wrongSize = structuredClone(payload.documents);
  wrongSize[0]!.assets[0]!.size += 1;
  const sized = await importExtracted({ documents: wrongSize, ...options });
  assert.equal(sized.ok, false);
  assert.equal(sized.issues[0]?.code, "invalid_import_input");

  const twice = await importExtracted({
    documents: [payload.documents[0], payload.documents[0]],
    ...options,
  });
  assert.equal(twice.ok, false);
  assert.equal(twice.issues[0]?.code, "duplicate_source_id");

  const extra = await importExtracted({
    documents: [{ ...payload.documents[0], bytes: "AAAA" }],
    ...options,
  });
  assert.equal(extra.ok, false);
  assert.equal(extra.issues[0]?.code, "unknown_field");
});

test("um erro da leitura que veio no pedido barra a importação, como no envio dos arquivos", async () => {
  const document = await extractDocument(textFile);
  const result = await importExtracted({
    documents: [
      {
        ...packExtracted([document]).documents[0]!,
        issues: [
          {
            code: "pdf_image_review",
            path: "sources.source-1",
            severity: "error",
            message: "Este PDF contém figuras.",
          },
        ],
      },
    ],
    ...options,
  });
  assert.equal(result.ok, false);
  assert.equal(result.issues[0]?.code, "pdf_image_review");
});

test("um documento de verdade não é recusado pelos limites da disciplina: tabela longa e muitos avisos", async () => {
  const document = packExtracted([await extractDocument(textFile)]).documents[0]!;
  const cell = (id: string) => ({ blocks: [{ id, kind: "text" as const, text: "aula" }] });
  const longTable = {
    id: "block-source-1-t",
    kind: "table" as const,
    // Um cronograma com 150 aulas, uma linha sem células (acontece em documentos do Word) e uma linha larga.
    rows: [
      ...Array.from({ length: 150 }, (_, row) => [cell(`c-${row}-a`), cell(`c-${row}-b`)]),
      [],
      Array.from({ length: 30 }, (_, column) => cell(`w-${column}`)),
    ],
  };
  const warnings = Array.from({ length: 800 }, () => ({
    code: "equation_review",
    path: "sources.source-1",
    severity: "warning" as const,
    message: "Uma fórmula foi extraída como texto.",
  }));
  const result = await importExtracted({
    documents: [{ ...document, blocks: [...document.blocks, longTable], issues: warnings }],
    ...options,
  });
  // A leitura sem IA pode não saber onde pôr a tabela, mas o pedido não é barrado como "campos inválidos".
  assert.ok(result.issues.every((problem) => problem.code !== "invalid_import_input"));
  assert.equal(result.preview?.[0]?.blocks.at(-1)?.kind, "table");
});

test("o pedido que a aplicação não entende volta com uma frase para a pessoa, sem o lugar técnico", async () => {
  const result = await importExtracted({ documents: [{ id: "source-1" }], ...options });
  assert.equal(result.ok, false);
  assert.ok(result.issues.length > 0);
  for (const problem of result.issues) {
    assert.equal(problem.path, "$");
    assert.match(problem.message, /Tente de novo/);
  }
});

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost/api/import/extracted", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost",
        ...headers,
      },
      body,
    }),
  );

test("rota: aceita JSON da mesma origem e responde sempre em JSON, também ao recusar", async () => {
  const payload = packExtracted([await extractDocument(textFile)]);
  const fine = await post(
    JSON.stringify({ documents: payload.documents, ...options }),
  );
  assert.equal(fine.status, 200);
  assert.equal((await fine.json()).ok, true);
  assert.equal(fine.headers.get("cache-control"), "no-store");

  const big = await post("x".repeat(EXTRACTED_REQUEST_BYTES + 1));
  assert.equal(big.status, 413);
  const refused = await big.json();
  assert.equal(refused.ok, false);
  assert.match(refused.issues[0].message, /grandes demais/);

  const form = await post("a=b", {
    "content-type": "multipart/form-data; boundary=x",
  });
  assert.equal(form.status, 415);
  const foreign = await post("{}", { origin: "https://outro.exemplo" });
  assert.equal(foreign.status, 403);
});

test("linhas longas de espaços não travam a leitura sem IA (o pedido não custa minutos de servidor)", async () => {
  const spaces = " ".repeat(100_000);
  const lines = [
    `par:${spaces}x`,
    `alternativa:${spaces}\nx`,
    `tópico 1:${spaces}\nx`,
    `tarefa:${spaces}\nx`,
    `questão mc:${spaces}\nx`,
  ];
  for (const text of lines) {
    const started = performance.now();
    await importExtracted({
      documents: [
        {
          id: "source-1",
          name: "planejamento.txt",
          mediaType: "text/plain",
          blocks: [{ id: "block-source-1-1", kind: "text", text }],
          assets: [],
          issues: [],
        },
      ],
      ...options,
    });
    const took = performance.now() - started;
    assert.ok(took < 1000, `${text.slice(0, 12)}… levou ${Math.round(took)} ms`);
  }
});

test("o par continua lido como antes: enunciado e resposta cortados no primeiro =>", async () => {
  const text = [
    "Disciplina: Planejamento fictício",
    "Código: PLN-01",
    "Tópico 1: Pares",
    "Quiz: Ligar",
    "Nota: 10",
    "Tentativas: 1",
    "Embaralhar: false",
    "Questão associativa: Ligue as colunas",
    "par:  Brasil   =>  Brasília ",
    "par: 2 + 2 => 4 => quatro",
  ].join("\n");
  const result = await importExtracted({
    documents: [
      {
        id: "source-1",
        name: "planejamento.txt",
        mediaType: "text/plain",
        blocks: text.split("\n").map((line, index) => ({
          id: `block-source-1-${index + 1}`,
          kind: "text" as const,
          text: line,
        })),
        assets: [],
        issues: [],
      },
    ],
    ...options,
  });
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  if (!result.ok) return;
  const question = result.draft.sections[0]!.activities[0]! as unknown as {
    questions: { pairs: { statement: string; answer: string }[] }[];
  };
  assert.deepEqual(
    question.questions[0]!.pairs.map(({ statement, answer }) => [statement, answer]),
    [
      ["Brasil", "Brasília"],
      ["2 + 2", "4 => quatro"],
    ],
  );
});
