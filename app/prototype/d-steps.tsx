"use client";
// PROTÓTIPO, descartável. Passos de Alunos e Datas da versão D, espelhando o que o app original (CourseGen-AI) e o
// app novo oferecem: os mesmos alunos em várias disciplinas, busca de disciplina por nome ou nome breve, e três
// modos de datas. Textos tirados das telas de verdade quando existem.
import { useState } from "react";
import { Download, Plus, Search, TriangleAlert, X } from "lucide-react";
import { CATALOG, DATE_ROWS, STUDENTS, UNITS } from "./data.ts";
import { OpenInMoodle } from "./metrics.tsx";
import { DateInputs, LoginFields } from "./parts.tsx";

type Pick = { value: string[]; set: (next: string[]) => void };

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; name: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="pd-seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={option.id === value}
          onClick={() => onChange(option.id)}
        >
          {option.name}
        </button>
      ))}
    </div>
  );
}

/** Conferir alunos: uma lista de disciplinas para a turma inteira (todo aluno vai para todas) e a tabela editável. */
export function StudentsReviewD({ courses }: { courses: Pick }) {
  const [kind, setKind] = useState<"criar" | "atualizar">("criar");
  const [draft, setDraft] = useState("");
  function add() {
    const value = draft.trim();
    if (value && !courses.value.includes(value))
      courses.set([...courses.value, value]);
    setDraft("");
  }
  return (
    <>
      <div className="pd-two">
        <div className="pd-panel">
          <div className="pd-panel-head">
            <h3>{courses.value.length === 1 ? "Disciplina" : "Disciplinas"}</h3>
            <span>
              {courses.value.length === 0
                ? "Falta a disciplina."
                : `${STUDENTS.length} alunos em cada uma`}
            </span>
          </div>
          <ul className="pd-chips">
            {courses.value.map((course) => (
              <li key={course}>
                {course}
                <button
                  type="button"
                  aria-label={`Tirar ${course}`}
                  onClick={() =>
                    courses.set(courses.value.filter((item) => item !== course))
                  }
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
            <li className="pd-chip-add">
              <input
                value={draft}
                placeholder={
                  courses.value.length ? "Adicionar outra" : "Ex.: PROG-2026"
                }
                aria-label="Adicionar outra disciplina"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") add();
                }}
              />
              <button
                type="button"
                aria-label="Adicionar disciplina"
                onClick={add}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            </li>
          </ul>
        </div>
        <div className="pd-panel">
          <div className="pd-panel-head">
            <h3>Tipo de cadastro</h3>
          </div>
          <Segmented
            label="Tipo de cadastro"
            value={kind}
            onChange={setKind}
            options={[
              { id: "criar", name: "Criar novos usuários" },
              { id: "atualizar", name: "Atualizar existentes" },
            ]}
          />
        </div>
      </div>
      <table className="pt-table">
        <thead>
          <tr>
            <th>Linha</th>
            <th>CPF (usuário)</th>
            <th>Primeiro nome</th>
            <th>Sobrenome</th>
            <th>E-mail</th>
          </tr>
        </thead>
        <tbody>
          {STUDENTS.map((student, index) => {
            const [first = "", ...rest] = student.name.split(" ");
            return (
              <tr
                key={student.cpf}
                className={student.issue ? "pt-row-issue" : undefined}
              >
                <td>{index + 2}</td>
                <td>
                  {student.cpf}
                  {student.issue ? (
                    <span className="pt-issue">
                      <TriangleAlert size={13} aria-hidden="true" />{" "}
                      {student.issue}
                    </span>
                  ) : null}
                </td>
                <td>{first}</td>
                <td>{rest.join(" ")}</td>
                <td>{student.email}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

/** Enviar: uma planilha por disciplina para baixar, ou o cadastro direto no Moodle. */
export function StudentsSendD({ courses }: { courses: string[] }) {
  return (
    <div className="pd-two">
      <div className="pd-panel">
        <div className="pd-panel-head">
          <h3>
            {courses.length === 1 ? "Baixar planilha" : "Baixar planilhas"}
          </h3>
          <span>Guarde e envie depois.</span>
        </div>
        <ul className="pd-rows">
          {courses.map((course) => (
            <li key={course} className="pd-file-row">
              <span className="pd-short">{course}</span>
              <span className="pd-file-name">{STUDENTS.length} alunos</span>
              <button type="button" className="pt-ghost">
                <Download size={14} aria-hidden="true" /> Baixar
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="pd-panel">
        <div className="pd-panel-head">
          <h3>Enviar ao Moodle</h3>
          <span>A senha não é guardada.</span>
        </div>
        <LoginFields />
      </div>
    </div>
  );
}

/** Escolher a disciplina: digite o nome breve que você já sabe, ou pesquise pelo nome. Dá para marcar várias. */
export function CourseSearchD({ picked }: { picked: Pick }) {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const found = CATALOG.filter((course) =>
    `${course.name} ${course.short}`.toLowerCase().includes(words),
  );
  return (
    <>
      <label className="pd-search">
        <Search size={16} aria-hidden="true" />
        <input
          value={query}
          placeholder="Nome ou nome breve da disciplina"
          aria-label="Buscar disciplina"
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="pd-note">
          {picked.value.length === 0
            ? "Nenhuma escolhida"
            : picked.value.length === 1
              ? "1 escolhida"
              : `${picked.value.length} escolhidas`}
        </span>
      </label>
      <ul className="pd-rows pd-pick">
        {found.map((course) => {
          const checked = picked.value.includes(course.short);
          return (
            <li key={course.id}>
              <label>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    picked.set(
                      checked
                        ? picked.value.filter((item) => item !== course.short)
                        : [...picked.value, course.short],
                    )
                  }
                />
                <span className="pd-file-name">{course.name}</span>
                <span className="pd-short">{course.short}</span>
                <span className="pm-id">Número {course.id}</span>
              </label>
              <OpenInMoodle id={course.id} name={course.name} />
            </li>
          );
        })}
        {found.length === 0 ? (
          <li className="pd-empty">Nenhuma disciplina com esse nome.</li>
        ) : null}
      </ul>
    </>
  );
}

type DateMode = "sequencia" | "mesma" | "uma";

/** Novas datas: os modos do app original (mesma data para todas, uma depois da outra) e o ajuste unidade a unidade. */
export function DateModesD() {
  const [mode, setMode] = useState<DateMode>("sequencia");
  return (
    <>
      <div className="pd-mode-row">
        <Segmented
          label="Como as datas avançam"
          value={mode}
          onChange={setMode}
          options={[
            { id: "sequencia", name: "Uma depois da outra" },
            { id: "mesma", name: "Mesma data em todas" },
            { id: "uma", name: "Escolher uma a uma" },
          ]}
        />
        <div className="pd-scope">
          <label>
            Da unidade
            <input type="number" defaultValue={1} min={1} />
          </label>
          <label>
            até a
            <input type="number" defaultValue={UNITS.length} min={1} />
          </label>
        </div>
      </div>
      {mode === "sequencia" ? <DateInputs /> : null}
      {mode === "mesma" ? (
        <div className="pt-fields">
          <label className="pt-field">
            <span>Abre em</span>
            <input type="datetime-local" defaultValue="2027-03-02T08:00" />
          </label>
          <label className="pt-field">
            <span>Fecha em</span>
            <input type="datetime-local" defaultValue="2027-03-08T23:59" />
          </label>
        </div>
      ) : null}
      {mode === "uma" ? (
        <table className="pt-table pd-dates-edit">
          <thead>
            <tr>
              <th>Unidade</th>
              <th>Abre em</th>
              <th>Fecha em</th>
            </tr>
          </thead>
          <tbody>
            {UNITS.map((unit, index) => {
              const day = String(2 + index * 7).padStart(2, "0");
              const end = String(8 + index * 7).padStart(2, "0");
              return (
                <tr key={unit.id}>
                  <td>
                    Unidade {index + 1} · {unit.title}
                  </td>
                  <td>
                    <input
                      type="datetime-local"
                      aria-label={`Abre em, unidade ${index + 1}`}
                      defaultValue={`2027-03-${day}T08:00`}
                    />
                  </td>
                  <td>
                    <input
                      type="datetime-local"
                      aria-label={`Fecha em, unidade ${index + 1}`}
                      defaultValue={`2027-03-${end}T23:59`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      <p className="pd-note">Deixe um campo vazio para não mexer nele.</p>
    </>
  );
}

/** Conferir: antes e depois, com as disciplinas escolhidas no alto. */
export function DatesReviewD({ picked }: { picked: string[] }) {
  return (
    <>
      <ul className="pd-chips">
        {picked.map((course) => (
          <li key={course} className="pd-chip-plain">
            {course}
          </li>
        ))}
      </ul>
      <table className="pt-table">
        <thead>
          <tr>
            <th>Unidade ou atividade</th>
            <th>Antes</th>
            <th>Depois</th>
            <th>Situação</th>
          </tr>
        </thead>
        <tbody>
          {DATE_ROWS.map((row) => (
            <tr key={row.name}>
              <td>
                {row.name} <span className="pt-kind">{row.kind}</span>
              </td>
              <td className="pt-old">{row.before}</td>
              <td>{row.after}</td>
              <td>
                <span className="pd-status">vai mudar</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
