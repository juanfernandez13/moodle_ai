"use client";
// PROTÓTIPO, descartável. Versão A, "Uma página por vez": abas de caderno no alto, uma folha, uma pergunta por página.
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  TriangleAlert,
} from "lucide-react";
import { FILES, ISSUES, TOOLS, UNITS } from "./data.ts";
import type { Flow, StepId } from "./data.ts";
import {
  CourseList,
  DateInputs,
  DatesTable,
  DownloadCard,
  LoginFields,
  SheetDrop,
  StudentsTable,
} from "./parts.tsx";

function count(kind: string): string {
  const total = FILES.filter((file) => file.kind === kind).length;
  return total === 1 ? "1 arquivo" : `${total} arquivos`;
}

function MaterialA() {
  return (
    <ul className="pa-lines">
      <li>
        <span className="pa-label">Matriz</span>
        <span>Matriz - Confeitaria.docx</span>
        <button type="button" className="pt-ghost">
          Trocar
        </button>
      </li>
      <li>
        <span className="pa-label">Tarefas</span>
        <span>{count("Tarefa")}</span>
        <button type="button" className="pt-ghost">
          Adicionar
        </button>
      </li>
      <li>
        <span className="pa-label">Quizzes</span>
        <span>{count("Quiz")}</span>
        <button type="button" className="pt-ghost">
          Adicionar
        </button>
      </li>
      <li>
        <span className="pa-label">IA</span>
        <span>Gemini</span>
        <button type="button" className="pt-ghost">
          Trocar
        </button>
      </li>
    </ul>
  );
}

function ReviewA() {
  const [open, setOpen] = useState("u2");
  const [onlyIssues, setOnlyIssues] = useState(false);
  const units = onlyIssues
    ? UNITS.filter((unit) => unit.activities.some((activity) => activity.issue))
    : UNITS;
  return (
    <>
      <p className="pa-alert">
        <TriangleAlert size={16} aria-hidden="true" />
        {ISSUES.length} pendências
        <button
          type="button"
          className="pt-ghost"
          onClick={() => setOnlyIssues(!onlyIssues)}
        >
          {onlyIssues ? "Ver tudo" : "Ver só as pendências"}
        </button>
      </p>
      <ul className="pa-lines">
        {units.map((unit) => {
          const expanded = open === unit.id;
          const flagged = unit.activities.some((activity) => activity.issue);
          return (
            <li key={unit.id} className="pa-unit">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? "" : unit.id)}
              >
                {expanded ? (
                  <ChevronDown size={16} aria-hidden="true" />
                ) : (
                  <ChevronRight size={16} aria-hidden="true" />
                )}
                Unidade {UNITS.indexOf(unit) + 1} · {unit.title}
                {flagged ? <span className="pa-flag">pendência</span> : null}
                <span className="pa-count">
                  {unit.activities.length === 1
                    ? "1 atividade"
                    : `${unit.activities.length} atividades`}
                </span>
              </button>
              {expanded ? (
                <ul className="pa-acts">
                  {unit.activities
                    .filter((activity) => !onlyIssues || activity.issue)
                    .map((activity) => (
                      <li key={activity.id}>
                        <span className="pt-kind">{activity.kind}</span>
                        <span>{activity.name}</span>
                        <span
                          className="pa-detail"
                          data-issue={activity.issue ? "" : undefined}
                        >
                          {activity.issue ?? activity.detail}
                        </span>
                        <button type="button" className="pt-ghost">
                          {activity.issue ? "Corrigir" : "Editar"}
                        </button>
                      </li>
                    ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function BodyA({ id }: { id: StepId }) {
  switch (id) {
    case "material":
      return <MaterialA />;
    case "revisar":
      return <ReviewA />;
    case "baixar":
      return <DownloadCard />;
    case "planilha":
      return <SheetDrop />;
    case "conferir-alunos":
      return <StudentsTable />;
    case "enviar":
    case "entrar":
      return <LoginFields />;
    case "escolher":
      return <CourseList />;
    case "novas-datas":
      return <DateInputs />;
    case "conferir-datas":
      return <DatesTable />;
  }
}

export function VariantA({ flow }: { flow: Flow }) {
  const { tool, step, index } = flow;
  return (
    <div className="pa">
      <header className="pa-top">
        <span className="pa-brand">
          <img src="/brand-owl-mark.svg" alt="" width={22} height={22} />
          Moodle IA
        </span>
        <nav className="pa-tabs" aria-label="Ferramentas">
          {TOOLS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={item.id === tool.id ? "page" : undefined}
              onClick={() => flow.go(item.id)}
            >
              {item.goal}
            </button>
          ))}
        </nav>
      </header>
      <main className="pa-sheet">
        <p className="pa-page">
          {tool.goal} · página {index + 1} de {tool.steps.length}
        </p>
        <h1>{step.title}</h1>
        <p className="pa-hint">{step.hint}</p>
        <div className="pa-body">
          <BodyA id={step.id} />
        </div>
        <footer className="pa-foot">
          <button
            type="button"
            className="pa-back"
            disabled={index === 0}
            onClick={flow.back}
          >
            <ArrowLeft size={16} aria-hidden="true" /> Voltar
          </button>
          <button type="button" className="pa-main" onClick={flow.next}>
            {step.action} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </footer>
      </main>
    </div>
  );
}
