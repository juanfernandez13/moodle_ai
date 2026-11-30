"use client";
import { useId } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  LoaderCircle,
  Search,
} from "lucide-react";
import type { MoodleCourse } from "../../../components/moodle-connection.tsx";
import type { useCourseSearch } from "../../moodle/hooks/use-course-search.ts";
import { courseLink, plural } from "../helpers.ts";
import type { CourseSummary } from "../types.ts";
import { DateBackLink } from "./DateBackLink.tsx";

/** Step 2: one field to find the course by its number or short name; choosing one reads its current dates and says what it found. */
export function DateCourseStep({
  search,
  moodleUrl,
  courseId,
  reading,
  summary,
  onPick,
  onRetryRead,
  onBack,
  onContinue,
}: {
  search: ReturnType<typeof useCourseSearch>;
  moodleUrl: string | undefined;
  courseId: number;
  reading: boolean;
  summary: CourseSummary | null;
  onPick(course: MoodleCourse): void;
  onRetryRead(): void;
  onBack(): void;
  onContinue(): void;
}) {
  const id = useId();
  const { text, change, results, state, error, retry } = search;
  const failed = courseId > 0 && !reading && !summary;
  return (
    <>
      <div className="dw-body dw-body-list">
        <div
          className="dw-choice"
          role="group"
          aria-label="Qual disciplina?"
          aria-describedby={`${id}-status`}
        >
          {/* Nada é buscado até a pessoa digitar: um número, ou ao menos três letras do nome breve ou do nome. */}
          <div className="dw-field dw-search">
            <label htmlFor={`${id}-search`}>Número ou nome breve</label>
            <div className="dw-search-box">
              <Search size={20} aria-hidden="true" />
              <input
                id={`${id}-search`}
                className="dw-input"
                type="search"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={100}
                value={text}
                aria-describedby={`${id}-find`}
                onChange={(event) => change(event.target.value)}
              />
            </div>
          </div>
          <div id={`${id}-find`} className="dw-find" aria-live="polite">
            {state === "searching" ? (
              <p className="dw-wait">
                <LoaderCircle className="spinner" size={22} aria-hidden="true" />
                Procurando…
              </p>
            ) : state === "failed" ? (
              <p className="dw-empty">
                {error}{" "}
                <button type="button" className="dw-link" onClick={retry}>
                  Tentar de novo
                </button>
              </p>
            ) : state === "done" && results.length === 0 ? (
              <p className="dw-empty">Não achei. Confira o número ou o nome breve.</p>
            ) : state === "done" ? (
              <span className="visually-hidden">
                {plural(results.length, "disciplina achada", "disciplinas achadas")}
              </span>
            ) : state === "idle" && text.trim() ? (
              <p className="dw-hint">Digite um número ou ao menos 3 letras.</p>
            ) : null}
          </div>
          {/* A lista é só a do texto que está no campo: enquanto se digita, a antiga some, para não se clicar nela por engano. */}
          {state === "done" && results.length > 0 && (
            <div className="dw-courses">
              {results.map((course) => {
                const selected = course.id === courseId;
                const link = courseLink(moodleUrl, course.id);
                return (
                  <div key={course.id} className="dw-course-item">
                    <button
                      type="button"
                      className="dw-course"
                      aria-pressed={selected}
                      aria-disabled={reading || undefined}
                      onClick={() => onPick(course)}
                    >
                      <span className="dw-mark" aria-hidden="true">
                        {selected && <Check size={18} strokeWidth={3.4} />}
                      </span>
                      <span className="dw-course-text">
                        <span className="dw-course-title">{course.title}</span>
                        <small>
                          {course.shortName && course.shortName !== course.title
                            ? `${course.shortName} · `
                            : ""}
                          Número {course.id}
                        </small>
                      </span>
                    </button>
                    {link && (
                      <a
                        className="dw-course-open"
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Abrir ${course.title} no Moodle`}
                        title="Abrir no Moodle"
                      >
                        <ExternalLink size={18} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {state === "done" && results.length >= 20 && (
            <p className="dw-hint">Há mais. Digite mais letras para achar a sua.</p>
          )}
        </div>
        <div className="dw-list-foot">
          <p id={`${id}-status`} className="dw-status" aria-live="polite">
            {reading ? (
              <>
                <LoaderCircle className="spinner" size={22} aria-hidden="true" />
                Lendo as datas…
              </>
            ) : summary ? (
              <>
                <CircleCheck size={22} aria-hidden="true" />
                {plural(summary.units, "unidade", "unidades")} ·{" "}
                {plural(summary.activities, "atividade", "atividades")}
              </>
            ) : failed ? (
              <>
                <CircleAlert size={22} aria-hidden="true" />
                Não foi possível ler.
                <button
                  type="button"
                  className="dw-link"
                  onClick={onRetryRead}
                >
                  Tentar de novo
                </button>
              </>
            ) : null}
          </p>
        </div>
      </div>
      <div className="dw-actions">
        <DateBackLink onClick={onBack} />
        <button
          type="button"
          className="primary dw-primary"
          disabled={!summary || reading}
          onClick={onContinue}
        >
          Continuar
          <ArrowRight size={22} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
