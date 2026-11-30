"use client";
// PROTÓTIPO, descartável. Versão B, "Fichário": sumário fixo à esquerda com todos os passos, área de trabalho densa à direita.
import { useState } from "react";
import { Check, TriangleAlert, Upload } from "lucide-react";
import { FILES, TOOLS, UNITS } from "./data.ts";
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

function MaterialB() {
  return (
    <>
      <div className="pb-dropbar">
        <Upload size={18} aria-hidden="true" />
        Solte todos os arquivos aqui
        <button type="button" className="pt-ghost">
          Escolher arquivos
        </button>
        <label className="pb-ia">
          IA
          <select defaultValue="Gemini">
            <option>Gemini</option>
            <option>Sem IA</option>
          </select>
        </label>
      </div>
      <table className="pt-table">
        <thead>
          <tr>
            <th>Arquivo</th>
            <th>Tipo</th>
            <th>Tamanho</th>
            <th aria-label="Ações" />
          </tr>
        </thead>
        <tbody>
          {FILES.map((file) => (
            <tr key={file.name}>
              <td>{file.name}</td>
              <td>
                <select defaultValue={file.kind} aria-label={`Tipo de ${file.name}`}>
                  <option>Matriz</option>
                  <option>Tarefa</option>
                  <option>Quiz</option>
                </select>
              </td>
              <td>{file.size}</td>
              <td>
                <button type="button" className="pt-ghost">
                  Remover
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function ReviewB() {
  const [selected, setSelected] = useState("a5");
  const activity =
    UNITS.flatMap((unit) => unit.activities).find(
      (item) => item.id === selected,
    ) ?? UNITS[0]?.activities[0];
  return (
    <div className="pb-split">
      <nav className="pb-tree" aria-label="Unidades e atividades">
        {UNITS.map((unit, index) => (
          <div key={unit.id}>
            <h3>
              Unidade {index + 1} · {unit.title}
            </h3>
            <ul>
              {unit.activities.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={item.id === selected ? "true" : undefined}
                    onClick={() => setSelected(item.id)}
                  >
                    <span className="pt-kind">{item.kind}</span>
                    {item.name}
                    {item.issue ? (
                      <TriangleAlert size={14} aria-label="Com pendência" />
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      {activity ? (
        <section className="pb-detail">
          <h2>
            {activity.name} <span className="pt-kind">{activity.kind}</span>
          </h2>
          {activity.issue ? <p className="pb-warn">{activity.issue}</p> : null}
          <div className="pt-fields">
            <label className="pt-field pt-grow">
              <span>Nome</span>
              <input defaultValue={activity.name} key={`${activity.id}-n`} />
            </label>
            <label className="pt-field">
              <span>Abre em</span>
              <input type="date" defaultValue="2027-03-09" />
            </label>
            <label className="pt-field">
              <span>Entrega até</span>
              <input
                type="date"
                key={`${activity.id}-d`}
                defaultValue={activity.issue ? "" : "2027-03-15"}
              />
            </label>
          </div>
          <label className="pt-field">
            <span>Descrição</span>
            <textarea
              rows={5}
              key={`${activity.id}-t`}
              defaultValue={`${activity.name}: ${activity.detail}.`}
            />
          </label>
        </section>
      ) : null}
    </div>
  );
}

function BodyB({ id }: { id: StepId }) {
  switch (id) {
    case "material":
      return <MaterialB />;
    case "revisar":
      return <ReviewB />;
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

export function VariantB({ flow }: { flow: Flow }) {
  const { tool, step, index } = flow;
  return (
    <div className="pb">
      <aside className="pb-side">
        <span className="pb-brand">
          <img src="/brand-owl-mark.svg" alt="" width={20} height={20} />
          Moodle IA
        </span>
        {TOOLS.map((item) => (
          <section key={item.id}>
            <h2>{item.goal}</h2>
            <ol>
              {item.steps.map((entry, position) => {
                const current = item.id === tool.id && position === index;
                const done = item.id === tool.id && position < index;
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      aria-current={current ? "step" : undefined}
                      data-done={done ? "" : undefined}
                      onClick={() => flow.go(item.id, position)}
                    >
                      <span className="pb-mark">
                        {done ? (
                          <Check size={12} aria-hidden="true" />
                        ) : (
                          position + 1
                        )}
                      </span>
                      {entry.name}
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </aside>
      <main className="pb-main">
        <header className="pb-head">
          <div>
            <h1>{step.title}</h1>
            <p>{step.hint}</p>
          </div>
          <div className="pb-actions">
            {index > 0 ? (
              <button type="button" className="pt-ghost" onClick={flow.back}>
                Voltar
              </button>
            ) : null}
            <button type="button" className="pb-primary" onClick={flow.next}>
              {step.action}
            </button>
          </div>
        </header>
        <div className="pb-content">
          <BodyB id={step.id} />
        </div>
      </main>
    </div>
  );
}
