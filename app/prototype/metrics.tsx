"use client";
// PROTÓTIPO, descartável. Aba "Ver métricas" da versão D (pedido de 30/11/2026): escolher a disciplina e ver como vai
// a turma. Números de mentira, calculados da turma fictícia em data.ts para ficarem coerentes entre si.
import { useState } from "react";
import type { CSSProperties } from "react";
import {
  ArrowDownUp,
  ClipboardList,
  Clock,
  Download,
  RefreshCw,
  Search,
  Star,
  UserX,
  Users,
  CircleCheck,
  ExternalLink,
} from "lucide-react";
import { Dropdown } from "../../src/client/components/dropdown.tsx";
import {
  CATALOG,
  courseLink,
  METRIC_ACTIVITIES,
  METRIC_STUDENTS,
  METRIC_WEEK,
} from "./data.ts";
import type { MetricStudent } from "./data.ts";
import { Segmented } from "./d-steps.tsx";

const ACTIVITIES = METRIC_ACTIVITIES.length;

function grade(value: number | null): string {
  return value === null ? "—" : value.toFixed(1).replace(".", ",");
}
function lastSeen(days: number | null): string {
  if (days === null) return "nunca entrou";
  if (days === 0) return "hoje";
  if (days === 1) return "ontem";
  return `há ${days} dias`;
}
function duration(minutes: number): string {
  if (minutes === 0) return "—";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
}
function away(student: MetricStudent, limit: number): boolean {
  return student.last === null || student.last > limit;
}
function percent(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 100) : 0;
}

/** Ícone que abre a disciplina no Moodle numa aba nova (o mesmo de Datas no app). */
export function OpenInMoodle({
  id,
  name,
  label,
}: {
  id: number;
  name: string;
  label?: string;
}) {
  return (
    <a
      className="pm-open"
      href={courseLink(id)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Abrir ${name} no Moodle`}
      title="Abrir no Moodle"
    >
      <ExternalLink size={16} aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </a>
  );
}

/** Escolher a disciplina: uma só, por número, nome breve ou nome (a mesma busca de Datas). */
export function MetricCoursePick({
  value,
  onChange,
}: {
  value: string;
  onChange: (short: string) => void;
}) {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const found = CATALOG.filter((course) =>
    `${course.id} ${course.name} ${course.short}`.toLowerCase().includes(words),
  );
  return (
    <>
      <label className="pd-search">
        <Search size={16} aria-hidden="true" />
        <input
          value={query}
          placeholder="Número, nome breve ou nome da disciplina"
          aria-label="Buscar disciplina"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <ul className="pd-rows pd-pick" role="radiogroup" aria-label="Disciplina">
        {found.map((course) => (
          <li key={course.id}>
            <label>
              <input
                type="radio"
                name="pm-course"
                checked={value === course.short}
                onChange={() => onChange(course.short)}
              />
              <span className="pd-file-name">{course.name}</span>
              <span className="pd-short">{course.short}</span>
              <span className="pm-id">Número {course.id}</span>
            </label>
            <OpenInMoodle id={course.id} name={course.name} />
          </li>
        ))}
        {found.length === 0 ? (
          <li className="pd-empty">Nenhuma disciplina com esse nome.</li>
        ) : null}
      </ul>
    </>
  );
}

type View = "resumo" | "alunos" | "atividades";
type Filter = "todos" | "sumidos" | "pendentes";
type Sort = "nome" | "acesso" | "nota";

/** Barras verticais simples: quantidade em cima, rótulo embaixo. */
function Bars({
  items,
  label,
}: {
  items: { label: string; value: number; low?: boolean }[];
  label: string;
}) {
  const top = Math.max(1, ...items.map((item) => item.value));
  return (
    <ol className="pm-bars" aria-label={label}>
      {items.map((item) => (
        <li
          key={item.label}
          data-low={item.low ? "" : undefined}
          style={{ "--v": Math.max(0.03, item.value / top) } as CSSProperties}
        >
          <span className="pm-bar-col">
            <span className="pm-bar-value">{item.value}</span>
            <span className="pm-bar" />
          </span>
          <span className="pm-bar-label">{item.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Barrinha de progresso com o número ao lado ("4 de 6"). */
function Meter({ part, whole }: { part: number; whole: number }) {
  return (
    <span className="pm-meter">
      <span className="pm-meter-track">
        <span style={{ width: `${percent(part, whole)}%` }} />
      </span>
      <span className="pm-meter-text">
        {part} de {whole}
      </span>
    </span>
  );
}

export function MetricsBoard({ course }: { course: string }) {
  const picked = CATALOG.find((item) => item.short === course);
  const [view, setView] = useState<View>("resumo");
  const [filter, setFilter] = useState<Filter>("todos");
  const [limit, setLimit] = useState<"3" | "7" | "15">("7");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("nome");
  const [open, setOpen] = useState<string | null>(null);

  const days = Number(limit);
  const students = METRIC_STUDENTS;
  const graded = students.filter((student) => student.grade !== null);
  const average =
    graded.reduce((sum, student) => sum + (student.grade ?? 0), 0) /
    Math.max(1, graded.length);
  const gone = students.filter((student) => away(student, days));
  const pending = students.filter((student) => student.missing.length > 0);
  const missingTotal = students.reduce(
    (sum, student) => sum + student.missing.length,
    0,
  );
  const missingBy = (id: string) =>
    students.filter((student) => student.missing.includes(id));
  const lateActivities = METRIC_ACTIVITIES.filter(
    (activity) => missingBy(activity.id).length > 0,
  );
  const doneTotal = students.reduce((sum, student) => sum + student.done, 0);
  const completion = percent(doneTotal, students.length * ACTIVITIES);
  const meanMinutes = Math.round(
    students.reduce((sum, student) => sum + student.minutes, 0) /
      students.length,
  );
  const groups = new Set(students.map((student) => student.group)).size;

  const bins = [
    { label: "0 a 2", from: 0, to: 2 },
    { label: "2 a 4", from: 2, to: 4 },
    { label: "4 a 6", from: 4, to: 6 },
    { label: "6 a 8", from: 6, to: 8 },
    { label: "8 a 10", from: 8, to: 10.01 },
  ].map((bin) => ({
    label: bin.label,
    low: bin.to <= 6,
    value: graded.filter(
      (student) =>
        (student.grade ?? 0) >= bin.from && (student.grade ?? 0) < bin.to,
    ).length,
  }));

  // Quem precisa de atenção: sumiu, deve duas entregas ou mais, ou está abaixo de 5.
  const attention = students
    .filter(
      (student) =>
        away(student, days) ||
        student.missing.length >= 2 ||
        (student.grade !== null && student.grade < 5),
    )
    .sort((a, b) => (b.last ?? 999) - (a.last ?? 999));

  const shown = students
    .filter((student) =>
      filter === "sumidos"
        ? away(student, days)
        : filter === "pendentes"
          ? student.missing.length > 0
          : true,
    )
    .filter((student) =>
      student.name.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (sort === "acesso") return (b.last ?? 999) - (a.last ?? 999);
      if (sort === "nota") return (a.grade ?? -1) - (b.grade ?? -1);
      return a.name.localeCompare(b.name, "pt-BR");
    });

  function show(next: View, nextFilter?: Filter) {
    setView(next);
    if (nextFilter) setFilter(nextFilter);
  }
  const sortButton = (key: Sort, text: string) => (
    <button
      type="button"
      className="pm-sort"
      aria-pressed={sort === key}
      onClick={() => setSort(key)}
    >
      {text}
      <ArrowDownUp size={12} aria-hidden="true" />
    </button>
  );

  return (
    <div className="pm">
      <div className="pm-head">
        <h2>Como vai a turma?</h2>
        <span className="pm-course-id">
          <span className="pd-short">
            {course}
            {picked ? ` · Número ${picked.id}` : ""}
          </span>
          {picked ? <OpenInMoodle id={picked.id} name={picked.name} /> : null}
        </span>
        <Segmented
          label="O que ver"
          value={view}
          onChange={setView}
          options={[
            { id: "resumo", name: "Resumo" },
            { id: "alunos", name: "Alunos" },
            { id: "atividades", name: "Atividades" },
          ]}
        />
        <span className="pm-fresh">
          <button
            type="button"
            className="pt-ghost"
            aria-label="Atualizar"
            title="Atualizado agora. Clique para ler de novo."
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
          <button type="button" className="pt-ghost">
            <Download size={14} aria-hidden="true" /> Baixar planilha
          </button>
        </span>
      </div>

      <div className="pm-tiles">
        <button
          type="button"
          className="pm-tile"
          onClick={() => show("resumo")}
        >
          <span className="pm-tile-name">
            <Star size={15} aria-hidden="true" /> Nota média
          </span>
          <span className="pm-tile-value">
            {grade(average)}
            <small>de 10</small>
          </span>
          <span className="pm-tile-foot">
            {graded.length} de {students.length} com nota
          </span>
        </button>
        <button
          type="button"
          className="pm-tile"
          onClick={() => show("alunos", "todos")}
        >
          <span className="pm-tile-name">
            <Users size={15} aria-hidden="true" /> Alunos
          </span>
          <span className="pm-tile-value">{students.length}</span>
          <span className="pm-tile-foot">em {groups} polos</span>
        </button>
        <button
          type="button"
          className="pm-tile"
          data-tone={gone.length ? "warn" : undefined}
          onClick={() => show("alunos", "sumidos")}
        >
          <span className="pm-tile-name">
            <UserX size={15} aria-hidden="true" /> Sem acessar
          </span>
          <span className="pm-tile-value">{gone.length}</span>
          <span className="pm-tile-foot">há mais de {days} dias</span>
        </button>
        <button
          type="button"
          className="pm-tile"
          data-tone={missingTotal ? "warn" : undefined}
          onClick={() => show("atividades")}
        >
          <span className="pm-tile-name">
            <ClipboardList size={15} aria-hidden="true" /> Entregas pendentes
          </span>
          <span className="pm-tile-value">{missingTotal}</span>
          <span className="pm-tile-foot">
            em {lateActivities.length} atividades vencidas
          </span>
        </button>
        <button
          type="button"
          className="pm-tile"
          onClick={() => show("alunos", "todos")}
        >
          <span className="pm-tile-name">
            <CircleCheck size={15} aria-hidden="true" /> Atividades concluídas
          </span>
          <span className="pm-tile-value">
            {completion}
            <small>%</small>
          </span>
          <span className="pm-tile-foot pm-tile-meter">
            <span style={{ width: `${completion}%` }} />
          </span>
        </button>
      </div>

      <div className="pm-view" key={view}>
        {view === "resumo" ? (
          <div className="pm-summary">
            <section className="pd-panel">
              <div className="pd-panel-head">
                <h3>Notas da turma</h3>
                <span>média {grade(average)}</span>
              </div>
              <Bars items={bins} label="Quantos alunos em cada faixa de nota" />
            </section>
            <section className="pd-panel">
              <div className="pd-panel-head">
                <h3>Precisam de atenção</h3>
                <div className="pm-limit">
                  <span className="pd-note">Sem acessar há mais de</span>
                  <Dropdown
                    label="Sem acessar há mais de"
                    value={limit}
                    onChange={setLimit}
                    options={[
                      { value: "3", label: "3 dias" },
                      { value: "7", label: "7 dias" },
                      { value: "15", label: "15 dias" },
                    ]}
                  />
                </div>
              </div>
              <ul className="pm-people">
                {attention.map((student) => (
                  <li key={student.name}>
                    <span className="pm-person">{student.name}</span>
                    <span className="pm-tags">
                      {away(student, days) ? (
                        <span className="pm-tag" data-tone="warn">
                          {student.last === null
                            ? "nunca entrou"
                            : `${student.last} dias sem entrar`}
                        </span>
                      ) : null}
                      {student.missing.length ? (
                        <span className="pm-tag">
                          {student.missing.length === 1
                            ? "1 entrega"
                            : `${student.missing.length} entregas`}
                        </span>
                      ) : null}
                      {student.grade !== null && student.grade < 5 ? (
                        <span className="pm-tag">
                          nota {grade(student.grade)}
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="pd-panel">
              <div className="pd-panel-head">
                <h3>Acessos na semana</h3>
                <span>
                  <Clock size={13} aria-hidden="true" /> {duration(meanMinutes)}{" "}
                  por aluno
                </span>
              </div>
              <Bars
                items={METRIC_WEEK.map((day) => ({
                  label: day.day,
                  value: day.visits,
                }))}
                label="Acessos à disciplina em cada dia"
              />
            </section>
          </div>
        ) : null}

        {view === "alunos" ? (
          <div className="pm-list">
            <div className="pm-toolbar">
              <Segmented
                label="Quais alunos"
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "todos", name: `Todos · ${students.length}` },
                  { id: "sumidos", name: `Sem acessar · ${gone.length}` },
                  {
                    id: "pendentes",
                    name: `Com pendência · ${pending.length}`,
                  },
                ]}
              />
              <label className="pd-search pm-find">
                <Search size={15} aria-hidden="true" />
                <input
                  value={query}
                  placeholder="Procurar aluno"
                  aria-label="Procurar aluno"
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
            </div>
            <div className="pm-scroll">
              <table className="pt-table pm-table">
                <thead>
                  <tr>
                    <th>{sortButton("nome", "Aluno")}</th>
                    <th>Polo</th>
                    <th>{sortButton("acesso", "Último acesso")}</th>
                    <th>Tempo estimado</th>
                    <th>{sortButton("nota", "Nota")}</th>
                    <th>Concluídas</th>
                    <th>Pendências</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((student) => (
                    <tr key={student.name}>
                      <td>{student.name}</td>
                      <td className="pm-muted">{student.group}</td>
                      <td data-tone={away(student, days) ? "warn" : undefined}>
                        {lastSeen(student.last)}
                      </td>
                      <td className="pm-num">{duration(student.minutes)}</td>
                      <td
                        className="pm-num"
                        data-tone={
                          student.grade !== null && student.grade < 6
                            ? "warn"
                            : undefined
                        }
                      >
                        {grade(student.grade)}
                      </td>
                      <td>
                        <Meter part={student.done} whole={ACTIVITIES} />
                      </td>
                      <td>
                        {student.missing.length ? (
                          <span className="pm-tag">
                            {student.missing
                              .map(
                                (id) =>
                                  METRIC_ACTIVITIES.find(
                                    (activity) => activity.id === id,
                                  )?.name.split(" · ")[0],
                              )
                              .join(", ")}
                          </span>
                        ) : (
                          <span className="pm-muted">nenhuma</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {shown.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="pm-muted">
                        Ninguém aqui.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {view === "atividades" ? (
          <div className="pm-scroll">
            <table className="pt-table pm-table">
              <thead>
                <tr>
                  <th>Atividade</th>
                  <th>Prazo</th>
                  <th>Entregaram</th>
                  <th>Média</th>
                  <th>Faltam</th>
                </tr>
              </thead>
              <tbody>
                {METRIC_ACTIVITIES.map((activity) => {
                  const late = missingBy(activity.id);
                  const closed = activity.due !== null && activity.due < 0;
                  const sent = closed
                    ? students.length - late.length
                    : (activity.sent ?? 0);
                  return (
                    <tr key={activity.id}>
                      <td>
                        {activity.name}{" "}
                        <span className="pt-kind">{activity.kind}</span>
                      </td>
                      <td className="pm-muted">
                        {activity.due === null
                          ? "sem prazo"
                          : closed
                            ? `venceu há ${-activity.due} dias`
                            : `vence em ${activity.due} dias`}
                      </td>
                      <td>
                        <Meter part={sent} whole={students.length} />
                      </td>
                      <td className="pm-num">{grade(activity.average)}</td>
                      <td>
                        {late.length ? (
                          <div className="pm-late">
                            <button
                              type="button"
                              className="pt-ghost"
                              aria-expanded={open === activity.id}
                              onClick={() =>
                                setOpen(
                                  open === activity.id ? null : activity.id,
                                )
                              }
                            >
                              {late.length === 1
                                ? "1 aluno"
                                : `${late.length} alunos`}
                            </button>
                            {open === activity.id ? (
                              <span className="pm-muted">
                                {late.map((student) => student.name).join(", ")}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="pm-muted">
                            {closed ? "ninguém" : "ainda aberta"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}
