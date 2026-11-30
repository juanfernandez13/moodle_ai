"use client";
// PROTÓTIPO, descartável. Versão C, "Tudo numa página": os passos empilhados na folha, números na margem do caderno;
// o que já foi feito vira uma linha, o que falta fica apagado.
import { Check } from "lucide-react";
import { FILES, TOOLS, UNITS } from "./data.ts";
import type { FileKind, Flow, StepId } from "./data.ts";
import {
  CourseList,
  DateInputs,
  DatesTable,
  DownloadCard,
  LoginFields,
  SheetDrop,
  StudentsTable,
} from "./parts.tsx";

const KINDS: { kind: FileKind; title: string }[] = [
  { kind: "Matriz", title: "Matriz" },
  { kind: "Tarefa", title: "Tarefas" },
  { kind: "Quiz", title: "Quizzes" },
];

function MaterialC() {
  return (
    <div className="pc-tiles">
      {KINDS.map(({ kind, title }) => {
        const files = FILES.filter((file) => file.kind === kind);
        return (
          <article key={kind} className="pc-tile">
            <h3>{title}</h3>
            <ul>
              {files.map((file) => (
                <li key={file.name}>{file.name}</li>
              ))}
            </ul>
            <button type="button" className="pt-ghost">
              {kind === "Matriz" ? "Trocar" : "Adicionar"}
            </button>
          </article>
        );
      })}
      <article className="pc-tile">
        <h3>IA</h3>
        <select defaultValue="Gemini" aria-label="IA">
          <option>Gemini</option>
          <option>Sem IA</option>
        </select>
      </article>
    </div>
  );
}

function ReviewC() {
  return (
    <div className="pc-grid">
      {UNITS.map((unit, index) => (
        <article key={unit.id} className="pc-unit">
          <h3>
            <span>Unidade {index + 1}</span>
            {unit.title}
          </h3>
          <ul>
            {unit.activities.map((activity) => (
              <li key={activity.id} data-issue={activity.issue ? "" : undefined}>
                <span className="pt-kind">{activity.kind}</span>
                <strong>{activity.name}</strong>
                <span>{activity.issue ?? activity.detail}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="pt-ghost">
            Adicionar atividade
          </button>
        </article>
      ))}
    </div>
  );
}

export function BodyC({ id }: { id: StepId }) {
  switch (id) {
    case "material":
      return <MaterialC />;
    case "revisar":
      return <ReviewC />;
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

export function VariantC({ flow }: { flow: Flow }) {
  const { tool, index } = flow;
  return (
    <div className="pc">
      <header className="pc-top">
        <span className="pc-brand">Moodle IA</span>
        <nav aria-label="Ferramentas">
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
      <main className="pc-page">
        <h1>{tool.goal}</h1>
        <ol className="pc-steps">
          {tool.steps.map((entry, position) => {
            const state =
              position < index ? "done" : position === index ? "now" : "later";
            return (
              <li key={entry.id} data-state={state}>
                <span className="pc-num">
                  {state === "done" ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    position + 1
                  )}
                </span>
                {state === "now" ? (
                  <section className="pc-open">
                    <h2>{entry.title}</h2>
                    <p>{entry.hint}</p>
                    <BodyC id={entry.id} />
                    <div className="pc-actions">
                      <button
                        type="button"
                        className="pc-primary"
                        onClick={flow.next}
                      >
                        {entry.action}
                      </button>
                    </div>
                  </section>
                ) : (
                  <div className="pc-line">
                    <strong>{entry.name}</strong>
                    {state === "done" ? (
                      <>
                        <span>{entry.summary}</span>
                        <button
                          type="button"
                          className="pt-ghost"
                          onClick={() => flow.go(tool.id, position)}
                        >
                          Alterar
                        </button>
                      </>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </main>
    </div>
  );
}
