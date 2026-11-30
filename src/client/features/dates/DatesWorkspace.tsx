"use client";
import { useEffect, useState } from "react";
import { FlaskConical, LogIn } from "lucide-react";
import { OwlNotice } from "../../components/owl-notice.tsx";
import { Shell } from "../../components/shell.tsx";
import { StepStack } from "../../components/step-stack.tsx";
import type { StackStep } from "../../components/step-stack.tsx";
import { useDateWizard } from "./use-date-wizard.ts";
import { DateLoginStep } from "./components/DateLoginStep.tsx";
import { DateCourseStep } from "./components/DateCourseStep.tsx";
import { DateScheduleStep } from "./components/DateScheduleStep.tsx";
import { DateReviewStep } from "./components/DateReviewStep.tsx";
import { DateResultsPanel } from "./components/DateResultsPanel.tsx";
import { hostOf, plural } from "./helpers.ts";
import type { DatePane } from "./types.ts";

/** O nome curto de cada passo e o título do desenho aprovado (o que a pessoa vê no alto do passo aberto). */
const COPY: Record<DatePane, { name: string; title?: string; hint?: string }> = {
  login: { name: "Entrar", title: "Entrar no Moodle" },
  course: {
    name: "Disciplina",
    title: "Qual disciplina?",
    hint: "Digite o número ou o nome breve da disciplina.",
  },
  plan: { name: "Novas datas", title: "Novas datas" },
  preview: { name: "Conferir", title: "Confira as datas" },
  result: { name: "Conferir" },
};

/** "2027-03-02" vira "02/03": o dia e o mês bastam na linha do passo. */
function shortDate(iso: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[2]}/${match[1]}` : "";
}

/** "Ajustar datas": four steps on one page (login, course, new dates, review), or the two dates steps in test mode. */
export function DatesWorkspace() {
  const wizard = useDateWizard();
  // O modo de teste é ferramenta de quem desenvolve: nunca aparece na versão publicada e, no computador de quem
  // desenvolve, só quando o endereço da página traz "?teste". Sem isso a tela é a mesma que o professor vê.
  const [testable, setTestable] = useState(false);
  useEffect(() => {
    setTestable(
      process.env.NODE_ENV !== "production" &&
        new URLSearchParams(window.location.search).has("teste"),
    );
  }, []);
  const plan = wizard.demo ? wizard.preview?.plan : wizard.moodlePreview?.plan;
  const shown = wizard.shown === "preview" && !plan ? "plan" : wizard.shown;

  // O que cada passo feito conta na sua linha.
  const summaries: Partial<Record<DatePane, string>> = {
    // "Nome · endereço": quem entrou, como o Moodle o mostra, e onde. Sem o nome, só o endereço.
    login: [wizard.moodle.status?.name, hostOf(wizard.moodle.status?.connectedUrl)]
      .filter(Boolean)
      .join(" · "),
    course: wizard.courseTitle,
    plan: [
      shortDate(wizard.input.startDate) && `Início ${shortDate(wizard.input.startDate)}`,
      `${plural(wizard.input.daysPerUnit, "dia", "dias")} por unidade`,
    ]
      .filter(Boolean)
      .join(" · "),
  };
  function bodyOf(id: DatePane) {
    if (id === "login")
      return (
        <DateLoginStep
          moodle={wizard.moodle}
          expired={wizard.dropped}
          onContinue={() => wizard.setPane("course")}
          onLogout={wizard.signOut}
        />
      );
    if (id === "course")
      return (
        <DateCourseStep
          search={wizard.courseSearch}
          moodleUrl={wizard.moodle.status?.connectedUrl}
          courseId={wizard.courseId}
          reading={wizard.busy}
          summary={wizard.summary}
          onPick={wizard.pickCourse}
          onRetryRead={() => {
            void wizard.readTargets(wizard.courseId);
          }}
          onBack={() => wizard.setPane("login")}
          onContinue={() => wizard.setPane("plan")}
        />
      );
    // Sem prévia ainda, a conferência mostra o passo das datas (como antes).
    if (id === "plan" || shown === "plan")
      return (
        <DateScheduleStep
          input={wizard.input}
          demo={wizard.demo}
          demoUnits={wizard.demoUnits}
          busy={wizard.busy}
          locked={wizard.unknownResult}
          onChange={wizard.change}
          onDemoUnits={wizard.changeDemoUnits}
          onBack={() => wizard.setPane("course")}
          onNext={() => {
            void wizard.previewPlan();
          }}
        />
      );
    // O quarto passo é a conferência e, depois de aplicar, o resultado.
    if (shown === "result")
      return (
        <DateResultsPanel
          results={wizard.results}
          busy={wizard.busy}
          locked={wizard.unknownResult}
          onNext={wizard.chooseAnother}
          onBack={() => wizard.setPane("plan")}
        />
      );
    return plan ? (
      <DateReviewStep
        plan={plan}
        notices={wizard.demo ? [] : (wizard.moodlePreview?.notices ?? [])}
        courseTitle={wizard.courseTitle}
        demo={wizard.demo}
        busy={wizard.busy}
        onApply={() => {
          void wizard.confirmDates();
        }}
        onBack={() => wizard.setPane("plan")}
        onUseMoodle={wizard.leaveDemo}
      />
    ) : undefined;
  }
  const steps: StackStep[] = wizard.steps.map((step) => ({
    id: step.id,
    name: COPY[step.id].name,
    state: step.state,
    // Com o resultado na tela o título é o do próprio resultado (aplicadas, em parte, sem resposta).
    title: step.id === "preview" && shown === "result" ? undefined : COPY[step.id].title,
    hint: step.id === "preview" && shown === "result" ? undefined : COPY[step.id].hint,
    summary: summaries[step.id],
    onGo:
      step.state === "done" && step.enabled
        ? () => wizard.goTo(step.id)
        : undefined,
    body: step.state === "current" ? bodyOf(step.id) : undefined,
  }));

  return (
    <Shell active="dates">
      <main className="step-page tool-panel dates-wizard">
        <h1 className="visually-hidden">Ajustar datas</h1>
        {(wizard.demo || testable) && (
        <div className="dw-top">
          {wizard.demo && (
            <div className="dw-title">
              <span className="dw-chip">
                <FlaskConical size={18} aria-hidden="true" />
                Só um teste
              </span>
              {/* A saída do teste fica ao lado do aviso, não no lugar de "Testar sem o Moodle": com um clique duplo, o
                  segundo clique cairia no botão que acabou de trocar de nome e o teste terminaria antes de começar. */}
              <button
                type="button"
                className="dw-link"
                disabled={wizard.applying}
                onClick={wizard.leaveDemo}
              >
                <LogIn size={20} aria-hidden="true" />
                Usar o Moodle
              </button>
            </div>
          )}
          {!wizard.demo && testable && (
            <button
              type="button"
              className="dw-link dw-mode"
              disabled={wizard.applying}
              onClick={wizard.startDemo}
            >
              <FlaskConical size={20} aria-hidden="true" />
              Testar sem o Moodle
            </button>
          )}
        </div>
        )}
        {wizard.message && (
          <div role="alert">
            <OwlNotice tone="error">{wizard.message}</OwlNotice>
          </div>
        )}
        {/* O resultado é a mesma etapa da conferência, mas é outra tela: a troca também vira a página. */}
        <StepStack
          label="Etapas"
          steps={steps}
          turnKey={
            wizard.steps.findIndex((step) => step.state === "current") * 2 +
            (shown === "result" ? 1 : 0)
          }
        />
      </main>
    </Shell>
  );
}
