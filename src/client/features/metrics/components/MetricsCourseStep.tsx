"use client";
import { useId } from "react";
import {
  ArrowRight,
  Check,
  ExternalLink,
  LoaderCircle,
  Search,
} from "lucide-react";
import type { MoodleCourse } from "../../moodle/types.ts";
import type { useCourseSearch } from "../../moodle/hooks/use-course-search.ts";
import { courseLink, plural } from "../../dates/helpers.ts";
import { DateBackLink } from "../../dates/components/DateBackLink.tsx";

/** Passo 2: um campo para achar a disciplina pelo número ou pelo nome breve (a mesma busca de "Ajustar datas"). */
export function MetricsCourseStep({
  search,
  moodleUrl,
  picked,
  onPick,
  onBack,
  onContinue,
}: {
  search: ReturnType<typeof useCourseSearch>;
  moodleUrl: string | undefined;
  picked: MoodleCourse | null;
  onPick(course: MoodleCourse): void;
  onBack(): void;
  onContinue(): void;
}) {
  const id = useId();
  const { text, change, results, state, error, retry } = search;
  return (
    <>
      <div className="dw-body dw-body-list">
        <div className="dw-choice" role="group" aria-label="Qual disciplina?">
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
          {state === "done" && results.length > 0 && (
            <div className="dw-courses">
              {results.map((course) => {
                const selected = course.id === picked?.id;
                const link = courseLink(moodleUrl, course.id);
                return (
                  <div key={course.id} className="dw-course-item">
                    <button
                      type="button"
                      className="dw-course"
                      aria-pressed={selected}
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
      </div>
      <div className="dw-actions">
        <DateBackLink onClick={onBack} />
        <button
          type="button"
          className="primary dw-primary"
          disabled={!picked}
          onClick={onContinue}
        >
          Ver métricas
          <ArrowRight size={22} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
