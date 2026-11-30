import type {
  CourseMetrics,
  MetricsActivity,
  MetricsStudent,
} from "../../../shared/metrics.ts";

const DAY = 86_400;

/** "7,4"; sem nota, um traço. */
export function gradeText(value: number | null): string {
  return value === null ? "—" : value.toFixed(1).replace(".", ",");
}

/** Dias inteiros desde o último acesso; null = nunca. */
export function daysSince(student: MetricsStudent): number | null {
  return student.lastAccess === null ? null : Math.floor(student.lastAccess / DAY);
}

export function lastSeenText(student: MetricsStudent): string {
  const days = daysSince(student);
  if (days === null) return "nunca";
  if (days === 0) return "hoje";
  if (days === 1) return "ontem";
  return `há ${days} dias`;
}

/** Sem acessar: nunca entrou, ou o último acesso passou de `limit` dias. */
export function isAway(student: MetricsStudent, limit: number): boolean {
  return student.lastAccess === null || student.lastAccess > limit * DAY;
}

export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** As cinco faixas de "Último acesso". */
export function accessBuckets(students: MetricsStudent[]) {
  const counts = [0, 0, 0, 0, 0];
  for (const student of students) {
    const days = daysSince(student);
    const index =
      days === null ? 4 : days < 1 ? 0 : days <= 7 ? 1 : days <= 15 ? 2 : 3;
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return [
    { label: "Hoje", value: counts[0] ?? 0 },
    { label: "1 a 7 dias", value: counts[1] ?? 0 },
    { label: "8 a 15 dias", value: counts[2] ?? 0 },
    { label: "Mais de 15", value: counts[3] ?? 0, low: true },
    { label: "Nunca", value: counts[4] ?? 0, low: true },
  ];
}

/** O histograma das notas: 0 a 2, 2 a 4, 4 a 6, 6 a 8 e 8 a 10 (o 10 entra na última). */
export function gradeBuckets(students: MetricsStudent[]) {
  const labels = ["0 a 2", "2 a 4", "4 a 6", "6 a 8", "8 a 10"];
  const counts = [0, 0, 0, 0, 0];
  for (const student of students) {
    if (student.grade === null) continue;
    const index = Math.min(4, Math.max(0, Math.floor(student.grade / 2)));
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return labels.map((label, index) => ({
    label,
    value: counts[index] ?? 0,
    low: index < 3,
  }));
}

export function meanGrade(students: MetricsStudent[]): number | null {
  const graded = students.filter((student) => student.grade !== null);
  if (graded.length === 0) return null;
  return (
    graded.reduce((sum, student) => sum + (student.grade ?? 0), 0) /
    graded.length
  );
}

/** Concluídas de todos os alunos sobre o possível; null quando a conclusão está desligada ou não há o que dividir. */
export function completionPercent(metrics: CourseMetrics): number | null {
  const total = metrics.completionActivities;
  // Um aluno que o Moodle não deixou identificar com certeza (completed null) fica de fora da conta, não vira zero.
  const known = metrics.students.filter((student) => student.completed !== null);
  if (total === null || total <= 0 || known.length === 0) return null;
  const done = known.reduce(
    (sum, student) => sum + Math.min(total, student.completed ?? 0),
    0,
  );
  return percent(done, known.length * total);
}

export function kindText(activity: MetricsActivity): string {
  return activity.kind === "quiz" ? "Questionário" : "Tarefa";
}

/** Hora do dia em que o servidor leu o Moodle ("14:32"). */
export function readTime(readAt: string): string {
  const date = new Date(readAt);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** Uma célula de planilha: a que começa com = + - @ tab ou CR ganha um apóstrofo (fórmula não roda), e o que tem ; " ou quebra de linha vai entre aspas. */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** O arquivo da planilha: UTF-8 com BOM, separador ";" (o Excel em português abre direto). */
export function buildCsv(sections: (string | number)[][][]): string {
  const lines: string[] = [];
  sections.forEach((rows, index) => {
    if (index > 0) lines.push("");
    for (const row of rows) lines.push(row.map(csvCell).join(";"));
  });
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function downloadCsv(name: string, text: string): void {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
