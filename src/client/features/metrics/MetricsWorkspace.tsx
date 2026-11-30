"use client";
import { useEffect, useState } from "react";
import { FlaskConical, LoaderCircle, LogIn } from "lucide-react";
import { OwlNotice } from "../../components/owl-notice.tsx";
import { Shell } from "../../components/shell.tsx";
import { StepStack } from "../../components/step-stack.tsx";
import type { StackStep } from "../../components/step-stack.tsx";
import { DateLoginStep } from "../dates/components/DateLoginStep.tsx";
import { DateBackLink } from "../dates/components/DateBackLink.tsx";
import { friendlyMessage, hostOf } from "../dates/helpers.ts";
import { MetricsBoard } from "./components/MetricsBoard.tsx";
import { MetricsCourseStep } from "./components/MetricsCourseStep.tsx";
import type { MetricsPane } from "./types.ts";
import { useMetricsWizard } from "./use-metrics-wizard.ts";

const COPY: Record<MetricsPane, { name: string; title?: string; hint?: string }> = {
  login: { name: "Entrar", title: "Entrar no Moodle" },
  course: {
    name: "Disciplina",
    title: "Qual disciplina?",
    hint: "Digite o número ou o nome breve da disciplina.",
  },
  board: { name: "Métricas", title: "Como vai a turma?" },
};

/** "Ver métricas": entrar, escolher a disciplina e ver como vai a turma. Só lê; nada é mudado no Moodle e nada fica guardado. */
export function MetricsWorkspace() {
  const wizard = useMetricsWizard();
  // O teste na tela é ferramenta de quem desenvolve: nunca na versão publicada, e só com "?teste" no endereço.
  const [testable, setTestable] = useState(false);
  useEffect(() => {
    setTestable(
      process.env.NODE_ENV !== "production" &&
        new URLSearchParams(window.location.search).has("teste"),
    );
  }, []);
  const { moodle, read, picked, demo } = wizard;
  const order: MetricsPane[] = demo ? ["board"] : ["login", "course", "board"];
  const current = order.indexOf(wizard.pane);

  const summaries: Partial<Record<MetricsPane, string>> = {
    login: [moodle.status?.name, hostOf(moodle.status?.connectedUrl)]
      .filter(Boolean)
      .join(" · "),
    course: picked ? `${picked.title} · Número ${picked.id}` : "",
  };

  function bodyOf(id: MetricsPane) {
    if (id === "login")
      return (
        <DateLoginStep
          moodle={moodle}
          expired={wizard.dropped}
          onContinue={() => wizard.setPane("course")}
          onLogout={wizard.signOut}
        />
      );
    if (id === "course")
      return (
        <MetricsCourseStep
          search={wizard.courseSearch}
          moodleUrl={moodle.status?.connectedUrl}
          picked={picked}
          onPick={wizard.pickCourse}
          onBack={() => wizard.setPane("login")}
          onContinue={wizard.showBoard}
        />
      );
    if (read.state === "done")
      return (
        <MetricsBoard
          key={read.courseId}
          metrics={read.metrics}
          courseTitle={picked?.title ?? ""}
          moodleUrl={moodle.status?.connectedUrl}
          refreshing={read.refreshing}
          onRefresh={wizard.refresh}
        />
      );
    if (read.state === "failed")
      return (
        <div className="dw-actions">
          <DateBackLink onClick={() => wizard.setPane("course")} />
          {!read.forbidden && (
            <button
              type="button"
              className="primary dw-primary"
              onClick={wizard.refresh}
            >
              Tentar de novo
            </button>
          )}
        </div>
      );
    return (
      <p className="dw-wait" role="status">
        <LoaderCircle className="spinner" size={22} aria-hidden="true" />
        Lendo a turma…
      </p>
    );
  }

  const steps: StackStep[] = order.map((id, index) => {
    const state =
      index < current ? "done" : index === current ? "current" : "todo";
    return {
      id,
      name: COPY[id].name,
      state,
      title: COPY[id].title,
      hint: COPY[id].hint,
      summary: summaries[id],
      onGo:
        state === "done" && (id === "login" || wizard.authenticated)
          ? () => wizard.goTo(id)
          : undefined,
      body: state === "current" ? bodyOf(id) : undefined,
    };
  });

  const message = friendlyMessage(wizard.message);
  return (
    <Shell active="metrics">
      <main className="step-page tool-panel dates-wizard metrics-tool">
        <h1 className="visually-hidden">Ver métricas</h1>
        {(demo || testable) && (
          <div className="dw-top">
            {demo ? (
              <div className="dw-title">
                <span className="dw-chip">
                  <FlaskConical size={18} aria-hidden="true" />
                  Só um teste
                </span>
                <button
                  type="button"
                  className="dw-link"
                  onClick={wizard.leaveDemo}
                >
                  <LogIn size={20} aria-hidden="true" />
                  Usar o Moodle
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="dw-link dw-mode"
                onClick={wizard.startDemo}
              >
                <FlaskConical size={20} aria-hidden="true" />
                Testar sem o Moodle
              </button>
            )}
          </div>
        )}
        {message && (
          <div role="alert">
            <OwlNotice tone="error">{message}</OwlNotice>
          </div>
        )}
        <StepStack label="Etapas" steps={steps} turnKey={current} />
      </main>
    </Shell>
  );
}
