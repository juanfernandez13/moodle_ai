/** Dois nomes são a mesma disciplina sem contar maiúsculas: "mat-101" e "MAT-101". */
const sameName = (one: string, other: string) =>
  one.toLocaleLowerCase("pt-BR") === other.toLocaleLowerCase("pt-BR");

/** Os nomes que ainda não estão na lista, sem repetir entre si (vale a primeira vez que cada um aparece). */
export function freshCourseNames(
  names: readonly string[],
  existing: readonly string[],
): string[] {
  const fresh: string[] = [];
  for (const name of names)
    if (![...existing, ...fresh].some((other) => sameName(other, name)))
      fresh.push(name);
  return fresh;
}

/**
 * Texto colado ou digitado no campo de disciplinas vira uma lista de nomes: vírgula, ponto e vírgula, quebra de linha
 * e tabulação (uma linha ou uma coluna copiada da planilha) separam; cada nome é aparado, os vazios saem e o mesmo
 * nome não entra duas vezes (vale a primeira vez).
 */
export function splitCourseNames(text: string): string[] {
  return freshCourseNames(
    text
      .split(/[,;\r\n\t]+/)
      .map((name) => name.trim())
      .filter(Boolean),
    [],
  );
}

/** Há mais de um nome no texto (ou um separador): digitar uma vírgula já fecha o nome anterior. */
export const hasCourseSeparator = (text: string) => /[,;\r\n\t]/.test(text);
