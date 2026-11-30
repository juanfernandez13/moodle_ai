import { test } from "node:test";
import assert from "node:assert/strict";
import type { ContentBlock } from "../../src/domain/course/index.ts";
import {
  blocksFromPlain,
  hasRichBlocks,
  plainFromBlocks,
  shownPlain,
} from "../../src/client/content-sync.ts";

const text = (id: string, value: string): ContentBlock => ({
  id,
  kind: "text",
  text: value,
});
const image: ContentBlock = {
  id: "img",
  kind: "image",
  attachmentId: "a1",
  alt: "",
};
const table: ContentBlock = {
  id: "tab",
  kind: "table",
  rows: [[{ blocks: [{ id: "c", kind: "text", text: "célula" }] }]],
};
const ids = () => {
  let n = 0;
  return () => `novo-${++n}`;
};

test("sem blocos, nada muda", () => {
  assert.equal(blocksFromPlain("texto", undefined), undefined);
  assert.equal(plainFromBlocks(undefined, "texto"), "texto");
});

test("lista vazia de blocos recebe o texto como blocos novos", () => {
  assert.deepEqual(blocksFromPlain("A\n\nB", [], ids()), [
    text("novo-1", "A"),
    text("novo-2", "B"),
  ]);
});

test("texto simples vem dos blocos de texto; sem texto, fica o anterior", () => {
  assert.equal(
    plainFromBlocks([text("t1", "A"), image, text("t2", "B")], "velho"),
    "A\n\nB",
  );
  assert.equal(plainFromBlocks([image, table], "velho"), "velho");
  assert.equal(plainFromBlocks([], "velho"), "velho");
});

test("texto simples já sincronizado devolve os mesmos blocos", () => {
  const blocks = [text("t1", "A\n\nB"), image];
  assert.deepEqual(blocksFromPlain("A\n\nB", blocks, ids()), blocks);
});

test("a) vários parágrafos num bloco só, com imagem depois: uma tecla não move a imagem", () => {
  const blocks = [text("t1", "P1\n\nP2"), image, text("t2", "P3")];
  assert.deepEqual(blocksFromPlain("P1\n\nP2x", blocks, ids()), blocks);
});

test("b) texto de tabela no texto simples não duplica a tabela", () => {
  const blocks = [text("t1", "P1"), table, text("t2", "P2")];
  assert.deepEqual(blocksFromPlain("P1\n\nT1\n\nP2x", blocks, ids()), blocks);
});

test("c) com imagem, apagar e redigitar a linha em branco não mexe em nada", () => {
  const blocks = [text("t1", "A"), image, text("t2", "B")];
  assert.deepEqual(blocksFromPlain("AB", blocks, ids()), blocks);
  assert.deepEqual(blocksFromPlain("A\n\nB", blocks, ids()), blocks);
});

test("só texto: um bloco por parágrafo, ids reaproveitados pela posição", () => {
  const blocks = [text("t1", "A"), text("t2", "B")];
  assert.deepEqual(blocksFromPlain("A\n\nB\n\nC", blocks, ids()), [
    text("t1", "A"),
    text("t2", "B"),
    text("novo-1", "C"),
  ]);
  assert.deepEqual(blocksFromPlain("só A", blocks, ids()), [
    text("t1", "só A"),
  ]);
  assert.deepEqual(blocksFromPlain("A\n\n\nB", [text("t1", "A\n\nB")], ids()), [
    text("t1", "A"),
    text("novo-1", "\nB"),
  ]);
  assert.deepEqual(blocksFromPlain("", [text("t1", "A")], ids()), [
    text("t1", ""),
  ]);
});

test("com imagem ou tabela o campo mostra só o texto dos blocos, sem o antigo", () => {
  assert.equal(hasRichBlocks([text("t1", "A")]), false);
  assert.equal(hasRichBlocks([image]), true);
  assert.equal(shownPlain("velho", [image]), "");
  assert.equal(shownPlain("velho", [text("t1", "A"), table]), "A");
  assert.equal(shownPlain("velho", undefined), "velho");
});
