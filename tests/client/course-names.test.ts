import { test } from "node:test";
import assert from "node:assert/strict";
import {
  freshCourseNames,
  hasCourseSeparator,
  splitCourseNames,
} from "../../src/client/features/students/course-names.ts";

test("vírgula, ponto e vírgula e quebra de linha separam as disciplinas coladas", () => {
  assert.deepEqual(splitCourseNames("PROG-1, PROG-2;PROG-3\nPROG-4\r\nPROG-5"), [
    "PROG-1",
    "PROG-2",
    "PROG-3",
    "PROG-4",
    "PROG-5",
  ]);
});

test("os nomes saem aparados, sem vazios e sem repetidos (vale o primeiro)", () => {
  assert.deepEqual(splitCourseNames("  A ,, B ;\n\n A,  ; C  "), ["A", "B", "C"]);
  assert.deepEqual(splitCourseNames(" , ;\n "), []);
  assert.deepEqual(splitCourseNames(""), []);
});

test("um nome só continua um nome só, com os espaços de dentro", () => {
  assert.deepEqual(splitCourseNames("  Banco de Dados II "), ["Banco de Dados II"]);
});

test("só vírgula, ponto e vírgula e quebra de linha contam como separador", () => {
  assert.equal(hasCourseSeparator("A, B"), true);
  assert.equal(hasCourseSeparator("A;B"), true);
  assert.equal(hasCourseSeparator("A\nB"), true);
  assert.equal(hasCourseSeparator("Banco de Dados"), false);
});

test("uma linha ou coluna copiada da planilha (tabulação, CRLF) vira uma disciplina por célula", () => {
  assert.deepEqual(splitCourseNames("QUI-303\tFIS-202\r\nMAT-101"), [
    "QUI-303",
    "FIS-202",
    "MAT-101",
  ]);
  assert.equal(hasCourseSeparator("A\tB"), true);
});

test("a mesma disciplina com outra caixa não entra de novo, nem a que já está na lista", () => {
  assert.deepEqual(splitCourseNames("MAT-101, mat-101, Mat-101"), ["MAT-101"]);
  assert.deepEqual(freshCourseNames(["prog-1", "PROG-2"], ["PROG-1"]), ["PROG-2"]);
});
