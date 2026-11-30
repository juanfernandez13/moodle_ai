import type { StudentOptions, StudentRow } from "../../../domain/students/index.ts";

/** What the server says when it no longer knows the preview (another instance, a restart): nothing was sent. */
export const STUDENTS_PREVIEW_LOST =
  "A prévia se perdeu. Clique em “Ver prévia” de novo.";

export const studentFields = [
  ["fullName", "Nome completo"], ["firstName", "Primeiro nome"],
  ["lastName", "Sobrenome"], ["email", "E-mail"], ["username", "Usuário"],
  ["cpf", "CPF"], ["course", "Disciplina"],
] as const;
/**
 * In the order of the review table: the CPF first (it is the login), then the name and the e-mail. The discipline is not
 * a column: it is one list for the whole class, above the table (as in the original app).
 */
export const editableStudentFields = ["cpf", "firstName", "lastName", "email", "username"] as const;
export type StudentEditField = typeof editableStudentFields[number];
export const studentFieldLabels: Record<StudentEditField, string> = {
  username: "usuário",
  firstName: "primeiro nome",
  lastName: "sobrenome",
  email: "e-mail",
  cpf: "CPF",
};

/** The columns of the example spreadsheet. The typed table, the template file and the example share them. */
export const manualStudentFields = [
  ["fullName", "Nome completo"],
  ["email", "E-mail"],
  ["cpf", "CPF"],
  ["course", "Disciplina"],
] as const;
export type ManualStudentField = typeof manualStudentFields[number][0];
export type ManualStudent = { id: number } & Record<ManualStudentField, string>;
export const studentSheetColumns: string[] = manualStudentFields.map(([, label]) => label);
/** One student can be typed per row; a longer class belongs in a spreadsheet. */
export const MANUAL_STUDENT_LIMIT = 200;
export const MANUAL_STUDENT_ROWS = 3;

export function createStudentExample() {
  return [
    [...studentSheetColumns],
    ["Ana Lima", "ana@example.org", "", "PROG-2026"],
    ["Bruno Costa", "bruno@", "", "PROG-2026"],
  ];
}

/** An empty spreadsheet with the example columns, in the Brazilian Excel format: semicolons and a BOM so accents open right. */
export function createStudentTemplate(): Uint8Array {
  return new TextEncoder().encode(`﻿${studentSheetColumns.join(";")}\r\n`);
}

export function emptyManualStudent(id: number): ManualStudent {
  return { id, fullName: "", email: "", cpf: "", course: "" };
}

/** Typed rows become the matrix the example uses: a header row and one row per student. Rows with nothing typed are ignored. */
export function manualStudentsToMatrix(students: readonly ManualStudent[]): string[][] {
  const filled = students.filter((student) =>
    manualStudentFields.some(([field]) => student[field].trim()),
  );
  return [
    [...studentSheetColumns],
    ...filled.map((student) =>
      manualStudentFields.map(([field]) => student[field].trim()),
    ),
  ];
}

/** The disciplines of the class as listed in the review: trimmed, without blanks or repeats. */
export function studentCourses(destinations: readonly string[]): string[] {
  return [...new Set(destinations.map((value) => value.trim()).filter(Boolean))];
}

/** The disciplines the spreadsheet itself names, in the order they first appear: the list of the review starts with them. */
export function sheetCourses(rows: readonly StudentRow[]): string[] {
  return studentCourses(rows.map((row) => row.course));
}

/**
 * The same students go to every discipline of the list, one file each (as in the original app); what a row says about
 * its own discipline only starts the list. The edited source stays intact.
 */
export function buildStudentBatches(rows: StudentRow[], options: StudentOptions, destinations: readonly string[]) {
  const courses = studentCourses(destinations);
  return options.enrol && courses.length
    ? courses.map((course) => rows.map((row) => ({ ...row, course })))
    : [rows];
}

/**
 * What the teacher reads when a spreadsheet is refused; the server messages that carry jargon are rewritten.
 * `lines` is how many rows the server found, which tells an empty file from one with unknown columns.
 */
export function friendlyParseMessage(
  issue: { code?: string; message: string },
  lines?: number,
): string {
  if (issue.code === "formula_cell")
    return "A planilha tem fórmulas. Copie como valores e tente de novo.";
  if (issue.message.startsWith("Cabeçalho não reconhecido"))
    return "Não reconhecemos as colunas. Escolha qual é qual.";
  if (issue.message.startsWith("Use até 10.000 alunos") && lines !== undefined && lines <= 1)
    return lines === 0
      ? "A planilha está vazia."
      : "Não encontramos alunos. Confira os títulos.";
  return issue.message;
}

/** The preview rows carry a sentence from the server; the table shows one word. */
export function previewStatusLabel(status: string): string {
  if (/pend[eê]ncia/i.test(status)) return "Pendência";
  if (/^revisado/i.test(status)) return "Pronto";
  return status;
}
