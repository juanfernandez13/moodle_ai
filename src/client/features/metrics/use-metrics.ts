"use client";
import { useRef, useState } from "react";
import type { CourseMetrics } from "../../../shared/metrics.ts";

export type MetricsRead =
  | { state: "idle" }
  | { state: "loading"; courseId: number }
  | { state: "done"; courseId: number; metrics: CourseMetrics; refreshing: boolean }
  /** forbidden: a pessoa não tem papel de professor ali; nenhum dado fica na tela. */
  | { state: "failed"; courseId: number; message: string; forbidden: boolean };

const NO_ANSWER =
  "Não deu para falar com o Moodle. Confira a internet e tente de novo.";
const ODD_ANSWER = "O Moodle não respondeu como esperado. Tente de novo.";

/** Uma resposta que serve de mapa: tem a forma de CourseMetrics o bastante para a tela não quebrar. */
function usable(value: unknown): value is CourseMetrics {
  if (!value || typeof value !== "object") return false;
  const metrics = value as Partial<CourseMetrics>;
  return (
    Array.isArray(metrics.students) &&
    Array.isArray(metrics.activities) &&
    Array.isArray(metrics.notes) &&
    typeof metrics.readAt === "string"
  );
}

function firstIssue(value: unknown): { code: string; message: string } {
  const issues = (value as { issues?: unknown } | null)?.issues;
  const lines = Array.isArray(issues)
    ? issues.filter(
        (issue): issue is { code?: unknown; message: string } =>
          !!issue && typeof (issue as { message?: unknown }).message === "string",
      )
    : [];
  return {
    code: typeof lines[0]?.code === "string" ? lines[0].code : "",
    message: lines.map((issue) => issue.message).join("\n"),
  };
}

/**
 * Lê as métricas de uma disciplina (GET /api/moodle/metrics). Uma leitura só vale enquanto for a última pedida: trocar de
 * disciplina ou de sessão (reset) joga fora o que estava vindo e o que estava na tela, para nunca sobrar número de outra turma.
 */
export function useMetrics(onSessionLost: () => void) {
  const [read, setRead] = useState<MetricsRead>({ state: "idle" });
  const ticket = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const lost = useRef(onSessionLost);
  lost.current = onSessionLost;

  function reset() {
    ticket.current++;
    controller.current?.abort();
    controller.current = null;
    setRead({ state: "idle" });
  }

  async function load(courseId: number) {
    ticket.current++;
    const mine = ticket.current;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    // Ler de novo a mesma disciplina mantém a tela até a resposta chegar; outra disciplina começa do zero.
    setRead((previous) =>
      previous.state === "done" && previous.courseId === courseId
        ? { ...previous, refreshing: true }
        : { state: "loading", courseId },
    );
    const fail = (message: string, forbidden = false) => {
      if (mine === ticket.current)
        setRead({ state: "failed", courseId, message, forbidden });
    };
    let response: Response;
    try {
      response = await fetch(
        `/api/moodle/metrics?courseId=${encodeURIComponent(String(courseId))}`,
        { cache: "no-store", signal: abort.signal },
      );
    } catch {
      if (!abort.signal.aborted) fail(NO_ANSWER);
      return;
    }
    let value: unknown;
    try {
      value = await response.json();
    } catch {
      if (mine === ticket.current) fail(ODD_ANSWER);
      return;
    }
    if (mine !== ticket.current) return;
    const body = value as { ok?: unknown; metrics?: unknown } | null;
    if (response.ok && body?.ok === true && usable(body.metrics)) {
      if (body.metrics.courseId !== courseId) return fail(ODD_ANSWER);
      setRead({ state: "done", courseId, metrics: body.metrics, refreshing: false });
      return;
    }
    const issue = firstIssue(value);
    const forbidden = response.status === 403 || issue.code === "metrics_forbidden";
    if (response.status === 401 || issue.code === "session_expired" || issue.code === "authentication_required") lost.current();
    fail(
      issue.message ||
        (forbidden
          ? "Você não tem permissão para ver as métricas desta disciplina."
          : "Não foi possível ler a turma. Tente de novo."),
      forbidden,
    );
  }

  /** O teste na tela: põe uma turma de mentira, sem falar com nada. */
  function show(metrics: CourseMetrics) {
    ticket.current++;
    controller.current?.abort();
    controller.current = null;
    setRead({ state: "done", courseId: metrics.courseId, metrics, refreshing: false });
  }

  return { read, load, reset, show };
}
