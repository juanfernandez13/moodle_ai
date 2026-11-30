import { z } from "zod";
import { moodleCourseSchema, moodleStatusSchema } from "../types.ts";
import type { MoodleCourse, MoodleStatus } from "../types.ts";

const NO_ANSWER =
  "Não deu para falar com o Moodle. Confira a internet e tente de novo.";
const SLOW_HOST = "O Moodle demorou para responder. Tente de novo.";
const ODD_ANSWER = "O Moodle não respondeu como esperado. Tente de novo.";

/** What the lookup's server sentences say, in the words a teacher would use and always with what to do next. */
const LOOKUP_PLAIN: Record<string, string> = {
  "O prazo da solicitação ao Moodle foi esgotado.":
    "O Moodle demorou demais. Tente de novo.",
  "Não foi possível comunicar com o Moodle.": NO_ANSWER,
  "O Moodle recusou a solicitação. Confira permissões e disponibilidade.":
    "O Moodle recusou. Tente de novo mais tarde.",
  "Não foi possível concluir a operação Moodle. Os detalhes privados permanecem no servidor.":
    ODD_ANSWER,
  "A resposta do Moodle excede o limite permitido.": ODD_ANSWER,
  "O Moodle tentou acessar um endereço fora da origem ou instalação configurada.":
    ODD_ANSWER,
  "O Moodle redirecionou para fora da origem ou instalação configurada.":
    ODD_ANSWER,
  "Use até 100 letras, sem símbolos de controle.":
    "Digite só letras e números, até 100.",
  "Digite o número ou o nome breve.": "Digite o número ou o nome breve.",
  "A sessão Moodle expirou. Conecte novamente.":
    "A conexão terminou. Entre de novo.",
  "Conecte sua sessão Moodle para continuar.":
    "A conexão terminou. Entre de novo.",
};

export function issuesMessage(value: unknown, fallback: string): string {
  const parsed = z
    .object({ issues: z.array(z.object({ message: z.string() })) })
    .safeParse(value);
  return parsed.success
    ? parsed.data.issues.map((issue) => issue.message).join("\n") || fallback
    : fallback;
}

/** A request that failed before any answer (no network) says so in plain words; a deliberate cancel stays a cancel. */
async function send(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch (failure) {
    if (init?.signal?.aborted) throw failure;
    throw new Error(NO_ANSWER);
  }
}

/** The host or a proxy in front of it answered with something that is not our JSON (a 504 page, for one). */
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new Error(
      [502, 503, 504].includes(response.status) ? SLOW_HOST : ODD_ANSWER,
    );
  }
}

export async function moodlePost(
  path: string,
  body: unknown,
): Promise<unknown> {
  const response = await send(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const value = await readJson(response);
  const envelope = z.object({ ok: z.boolean() }).safeParse(value);
  if (!response.ok || !envelope.success || !envelope.data.ok)
    throw new Error(
      issuesMessage(
        value,
        "A operação não foi concluída. Confira o estado antes de repetir.",
      ),
    );
  return value;
}

export async function readMoodleStatus(): Promise<MoodleStatus> {
  const response = await send("/api/moodle/status", { cache: "no-store" });
  const value = await readJson(response);
  const status = moodleStatusSchema.safeParse(value);
  if (!response.ok || !status.success)
    throw new Error(
      "A integração Moodle ainda não está disponível nesta instalação.",
    );
  return status.data;
}

/**
 * Looks one course up by its number or by a piece of its name (nome breve or full). Nothing is listed: the server makes
 * a single request to Moodle for this query, and the caller cancels it with the signal when the person types again.
 */
export async function readMoodleCourses(
  query: string,
  signal?: AbortSignal,
): Promise<MoodleCourse[]> {
  const response = await send(
    `/api/moodle/courses?q=${encodeURIComponent(query)}`,
    { cache: "no-store", ...(signal ? { signal } : {}) },
  );
  const value = await readJson(response);
  // Another lookup of the same login took this one's place (two tabs): not an error for the person, a silent cancel.
  const replaced = z
    .object({ issues: z.array(z.object({ code: z.string() })) })
    .safeParse(value);
  if (
    replaced.success &&
    replaced.data.issues.some((issue) => issue.code === "search_replaced")
  )
    throw new DOMException("Substituída por outra busca.", "AbortError");
  const courses = z
    .object({ ok: z.literal(true), courses: z.array(moodleCourseSchema) })
    .safeParse(value);
  if (!response.ok || !courses.success)
    throw new Error(
      issuesMessage(value, "Não foi possível procurar. Tente de novo.")
        .split("\n")
        .map((line) => LOOKUP_PLAIN[line.trim()] ?? line)
        .join("\n"),
    );
  return courses.data.courses;
}
