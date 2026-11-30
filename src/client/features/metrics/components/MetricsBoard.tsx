"use client";
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import {
  ArrowDownUp,
  CircleCheck,
  ClipboardList,
  Download,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  Search,
  Star,
  UserX,
  Users,
} from "lucide-react";
import type { CourseMetrics } from "../../../../shared/metrics.ts";
import { Dropdown } from "../../../components/dropdown.tsx";
import { courseLink } from "../../dates/helpers.ts";
import {
  accessBuckets,
  buildCsv,
  completionPercent,
  downloadCsv,
  gradeBuckets,
  gradeText,
  isAway,
  kindText,
  lastSeenText,
  meanGrade,
  percent,
  plural,
  readTime,
} from "../helpers.ts";
import type { MetricsView, StudentFilter, StudentSort } from "../types.ts";

const COMPLETION_OFF = "A conclusão de atividades está desligada nesta disciplina";
const DAY = 86_400;
const NEVER = Number.MAX_SAFE_INTEGER;

/** Barras verticais simples: quantidade em cima, rótulo embaixo. */
function Bars({
  items,
  label,
}: {
  items: { label: string; value: number; low?: boolean | undefined }[];
  label: string;
}) {
  const top = Math.max(1, ...items.map((item) => item.value));
  return (
    <ol className="mt-bars" aria-label={label}>
      {items.map((item) => (
        <li
          key={item.label}
          data-low={item.low ? "" : undefined}
          style={{ "--v": Math.max(0.03, item.value / top) } as CSSProperties}
        >
          <span className="mt-bar-col">
            <span className="mt-bar-value">{item.value}</span>
            <span className="mt-bar" />
          </span>
          <span className="mt-bar-label">{item.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** Barrinha de progresso com o número ao lado ("4 de 6"). */
function Meter({ part, whole }: { part: number; whole: number }) {
  return (
    <span className="mt-meter">
      <span className="mt-meter-track">
        <span style={{ width: `${percent(part, whole)}%` }} />
      </span>
      <span className="mt-meter-text">
        {part} de {whole}
      </span>
    </span>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; name: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="mt-seg" role="radiogroup" aria-label={label}>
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

/** O quadro da turma: cinco números, e embaixo o resumo, a lista de alunos ou a de atividades. */
export function MetricsBoard({
  metrics,
  courseTitle,
  moodleUrl,
  refreshing,
  onRefresh,
}: {
  metrics: CourseMetrics;
  courseTitle: string;
  moodleUrl: string | undefined;
  refreshing: boolean;
  onRefresh(): void;
}) {
  const [view, setView] = useState<MetricsView>("resumo");
  const [filter, setFilter] = useState<StudentFilter>("todos");
  const [limit, setLimit] = useState<"3" | "7" | "15">("7");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<StudentSort>("nome");
  const [open, setOpen] = useState<number | null>(null);

  const days = Number(limit);
  const { students, activities } = metrics;
  const total = students.length;
  const withCompletion = metrics.completionActivities !== null;

  const data = useMemo(() => {
    const activityName = new Map(activities.map((a) => [a.cmid, a.name]));
    return {
      activityName,
      average: meanGrade(students),
      graded: students.filter((student) => student.grade !== null).length,
      groups: new Set(students.map((student) => student.group).filter(Boolean))
        .size,
      overdueTotal: activities.reduce((sum, a) => sum + a.overdue, 0),
      lateActivities: activities.filter((a) => a.overdue > 0).length,
      completion: completionPercent(metrics),
      gradeBins: gradeBuckets(students),
      accessBins: accessBuckets(students),
    };
  }, [metrics, students, activities]);

  const gone = students.filter((student) => isAway(student, days));
  const pending = students.filter((student) => student.missing.length > 0);
  const attention = students
    .filter(
      (student) =>
        isAway(student, days) ||
        student.missing.length > 0 ||
        (student.grade !== null && student.grade < 5),
    )
    .sort((a, b) => (b.lastAccess ?? NEVER) - (a.lastAccess ?? NEVER));

  const shown = students
    .filter((student) =>
      filter === "sumidos"
        ? isAway(student, days)
        : filter === "pendentes"
          ? student.missing.length > 0
          : true,
    )
    .filter((student) =>
      student.name.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (sort === "acesso")
        return (b.lastAccess ?? NEVER) - (a.lastAccess ?? NEVER);
      if (sort === "nota") return (a.grade ?? -1) - (b.grade ?? -1);
      return a.name.localeCompare(b.name, "pt-BR");
    });

  function show(next: MetricsView, nextFilter?: StudentFilter) {
    setView(next);
    if (nextFilter) setFilter(nextFilter);
  }
  const sortButton = (key: StudentSort, text: string) => (
    <button
      type="button"
      className="mt-sort"
      aria-pressed={sort === key}
      onClick={() => setSort(key)}
    >
      {text}
      <ArrowDownUp size={12} aria-hidden="true" />
    </button>
  );
  const missingNames = (ids: number[]) =>
    ids.map((id) => data.activityName.get(id) ?? "Atividade").join(", ");

  /** A planilha leva o que está na tela: os alunos como a lista os mostra e as atividades; sem e-mail e sem números internos. */
  function download() {
    const list =
      view === "alunos"
        ? shown
        : [...students].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const studentRows = [
      [
        "Aluno",
        "Grupo",
        "Último acesso",
        "Nota",
        ...(withCompletion ? ["Concluídas"] : []),
        "Pendências",
      ],
      ...list.map((student) => [
        student.name,
        student.group,
        lastSeenText(student),
        gradeText(student.grade),
        ...(withCompletion
          ? [student.completed === null ? "—" : `${student.completed} de ${metrics.completionActivities}`]
          : []),
        missingNames(student.missing),
      ]),
    ];
    const activityRows = [
      ["Atividade", "Tipo", "Prazo", "Média", "Entregaram", "Atrasadas"],
      ...activities.map((activity) => [
        activity.name,
        kindText(activity),
        activity.due || "—",
        gradeText(activity.average),
        `${activity.done} de ${total}`,
        activity.overdue,
      ]),
    ];
    downloadCsv(
      `metricas-${metrics.courseId}.csv`,
      buildCsv([studentRows, activityRows]),
    );
  }

  const link = courseLink(moodleUrl, metrics.courseId);
  const name = metrics.courseName || courseTitle;
  const time = readTime(metrics.readAt);

  return (
    <div className="mt-board">
      <div className="mt-head">
        <span className="mt-course">
          {name && (
            <span className="mt-course-name" title={name}>
              {name}
            </span>
          )}
          <span className="mt-course-id">
            {name ? "· " : ""}Número {metrics.courseId}
          </span>
          {link && (
            <a
              className="mt-open"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Abrir ${name || "a disciplina"} no Moodle`}
              title="Abrir no Moodle"
            >
              <ExternalLink size={16} aria-hidden="true" />
            </a>
          )}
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
        <span className="mt-fresh">
          <button
            type="button"
            className="mt-ghost mt-icon"
            aria-label="Ler de novo"
            title="Atualizado agora. Clique para ler de novo."
            aria-disabled={refreshing || undefined}
            onClick={() => {
              if (!refreshing) onRefresh();
            }}
          >
            {refreshing ? (
              <LoaderCircle className="spinner" size={16} aria-hidden="true" />
            ) : (
              <RefreshCw size={16} aria-hidden="true" />
            )}
          </button>
          {time && <span className="mt-time">Lido às {time}</span>}
          <button type="button" className="mt-ghost" onClick={download}>
            <Download size={16} aria-hidden="true" /> Baixar planilha
          </button>
        </span>
      </div>

      <div className="mt-tiles">
        <button type="button" className="mt-tile" onClick={() => show("resumo")}>
          <span className="mt-tile-name">
            <Star size={16} aria-hidden="true" /> Nota média
          </span>
          <span className="mt-tile-value">
            {gradeText(data.average)}
            {data.average !== null && <small>de 10</small>}
          </span>
          <span className="mt-tile-foot">
            {data.graded} de {total} com nota
          </span>
        </button>
        <button
          type="button"
          className="mt-tile"
          onClick={() => show("alunos", "todos")}
        >
          <span className="mt-tile-name">
            <Users size={16} aria-hidden="true" /> Alunos
          </span>
          <span className="mt-tile-value">{total}</span>
          <span className="mt-tile-foot">
            {data.groups > 0
              ? `em ${plural(data.groups, "grupo", "grupos")}`
              : " "}
          </span>
        </button>
        <button
          type="button"
          className="mt-tile"
          data-tone={gone.length ? "warn" : undefined}
          onClick={() => show("alunos", "sumidos")}
        >
          <span className="mt-tile-name">
            <UserX size={16} aria-hidden="true" /> Sem acessar
          </span>
          <span className="mt-tile-value">{gone.length}</span>
          <span className="mt-tile-foot">há mais de {days} dias</span>
        </button>
        <button
          type="button"
          className="mt-tile"
          data-tone={data.overdueTotal ? "warn" : undefined}
          onClick={() => show("atividades")}
        >
          <span className="mt-tile-name">
            <ClipboardList size={16} aria-hidden="true" /> Entregas pendentes
          </span>
          <span className="mt-tile-value">{data.overdueTotal}</span>
          <span className="mt-tile-foot">
            em{" "}
            {plural(
              data.lateActivities,
              "atividade vencida",
              "atividades vencidas",
            )}
          </span>
        </button>
        <button
          type="button"
          className="mt-tile"
          title={data.completion === null ? COMPLETION_OFF : undefined}
          onClick={() => show("alunos", "todos")}
        >
          <span className="mt-tile-name">
            <CircleCheck size={16} aria-hidden="true" /> Atividades concluídas
          </span>
          <span className="mt-tile-value">
            {data.completion === null ? "—" : data.completion}
            {data.completion !== null && <small>%</small>}
          </span>
          <span className="mt-tile-foot mt-tile-meter">
            {data.completion !== null && (
              <span style={{ width: `${data.completion}%` }} />
            )}
          </span>
        </button>
      </div>
      {metrics.notes.length > 0 && (
        <p className="mt-notes">{metrics.notes.join(" ")}</p>
      )}

      {total === 0 ? (
        <div className="mt-view">
          <p className="mt-empty">Esta disciplina ainda não tem alunos.</p>
        </div>
      ) : (
        <div className="mt-view" key={view}>
          {view === "resumo" && (
            <div className="mt-summary">
              <section className="mt-panel">
                <div className="mt-panel-head">
                  <h3>Notas da turma</h3>
                  <span>média {gradeText(data.average)}</span>
                </div>
                <Bars
                  items={data.gradeBins}
                  label="Quantos alunos em cada faixa de nota"
                />
              </section>
              <section className="mt-panel">
                <div className="mt-panel-head">
                  <h3>Precisam de atenção</h3>
                  <div className="mt-limit">
                    <span>Há mais de</span>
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
                {attention.length === 0 ? (
                  <p className="mt-empty">Ninguém precisa de atenção agora.</p>
                ) : (
                  <ul className="mt-people">
                    {attention.map((student) => (
                      <li key={student.id}>
                        <span className="mt-person">{student.name}</span>
                        <span className="mt-tags">
                          {isAway(student, days) && (
                            <span className="mt-tag" data-tone="warn">
                              {student.lastAccess === null
                                ? "nunca entrou"
                                : `${Math.floor(student.lastAccess / DAY)} dias sem entrar`}
                            </span>
                          )}
                          {student.missing.length > 0 && (
                            <span className="mt-tag">
                              {plural(
                                student.missing.length,
                                "entrega",
                                "entregas",
                              )}
                            </span>
                          )}
                          {student.grade !== null && student.grade < 5 && (
                            <span className="mt-tag">
                              nota {gradeText(student.grade)}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="mt-panel">
                <div className="mt-panel-head">
                  <h3>Último acesso</h3>
                  <span>{plural(total, "aluno", "alunos")}</span>
                </div>
                <Bars
                  items={data.accessBins}
                  label="Quantos alunos entraram há quanto tempo"
                />
              </section>
            </div>
          )}

          {view === "alunos" && (
            <div className="mt-list">
              <div className="mt-toolbar">
                <Segmented
                  label="Quais alunos"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { id: "todos", name: `Todos · ${total}` },
                    { id: "sumidos", name: `Sem acessar · ${gone.length}` },
                    {
                      id: "pendentes",
                      name: `Com pendência · ${pending.length}`,
                    },
                  ]}
                />
                <label className="mt-find">
                  <Search size={16} aria-hidden="true" />
                  <input
                    value={query}
                    placeholder="Procurar aluno"
                    aria-label="Procurar aluno"
                    maxLength={100}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
              </div>
              <div className="mt-scroll">
                <table className="mt-table">
                  <thead>
                    <tr>
                      <th>{sortButton("nome", "Aluno")}</th>
                      <th>Grupo</th>
                      <th>{sortButton("acesso", "Último acesso")}</th>
                      <th>{sortButton("nota", "Nota")}</th>
                      {withCompletion && <th>Concluídas</th>}
                      <th>Pendências</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((student) => (
                      <tr key={student.id}>
                        <td>{student.name}</td>
                        <td className="mt-muted">{student.group || "—"}</td>
                        <td
                          data-tone={isAway(student, days) ? "warn" : undefined}
                        >
                          {lastSeenText(student)}
                        </td>
                        <td
                          className="mt-num"
                          data-tone={
                            student.grade !== null && student.grade < 5
                              ? "warn"
                              : undefined
                          }
                        >
                          {gradeText(student.grade)}
                        </td>
                        {withCompletion && (
                          <td>
                            {student.completed === null ? (
                              "—"
                            ) : (
                              <Meter
                                part={Math.min(
                                  metrics.completionActivities ?? 0,
                                  student.completed,
                                )}
                                whole={metrics.completionActivities ?? 0}
                              />
                            )}
                          </td>
                        )}
                        <td>
                          {student.missing.length > 0 ? (
                            <span
                              className="mt-tag mt-tag-wide"
                              title={missingNames(student.missing)}
                            >
                              {missingNames(student.missing)}
                            </span>
                          ) : (
                            <span className="mt-muted">nenhuma</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {shown.length === 0 && (
                      <tr>
                        <td
                          colSpan={withCompletion ? 6 : 5}
                          className="mt-muted"
                        >
                          Ninguém aqui.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {view === "atividades" && (
            <div className="mt-scroll">
              {activities.length === 0 ? (
                <p className="mt-empty">
                  Esta disciplina ainda não tem tarefas nem questionários.
                </p>
              ) : (
                <table className="mt-table">
                  <thead>
                    <tr>
                      <th>Atividade</th>
                      <th>Tipo</th>
                      <th>Prazo</th>
                      <th>Média</th>
                      <th>Entregaram</th>
                      <th>Atrasadas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activities.map((activity) => {
                      const late = students.filter((student) =>
                        student.missing.includes(activity.cmid),
                      );
                      const count = late.length || activity.overdue;
                      return (
                        <tr key={activity.cmid}>
                          <td>{activity.name}</td>
                          <td>
                            <span className="mt-kind">{kindText(activity)}</span>
                          </td>
                          <td className="mt-muted mt-num">
                            {activity.due || "—"}
                          </td>
                          <td className="mt-num">{gradeText(activity.average)}</td>
                          <td>
                            <Meter
                              part={Math.min(activity.done, total)}
                              whole={total}
                            />
                          </td>
                          <td>
                            {count > 0 ? (
                              <div className="mt-late">
                                <button
                                  type="button"
                                  className="mt-ghost mt-small"
                                  aria-expanded={open === activity.cmid}
                                  onClick={() =>
                                    setOpen(
                                      open === activity.cmid
                                        ? null
                                        : activity.cmid,
                                    )
                                  }
                                >
                                  {plural(count, "aluno", "alunos")}
                                </button>
                                {open === activity.cmid && (
                                  <span className="mt-muted">
                                    {late
                                      .map((student) => student.name)
                                      .join(", ")}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="mt-muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
