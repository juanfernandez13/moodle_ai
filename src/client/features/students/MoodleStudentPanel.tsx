"use client";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronDown, CloudUpload, Eye, Loader2, Send } from "lucide-react";
import { MoodleConnection } from "../../components/moodle-connection.tsx";
import type { MoodleCourse, useMoodle } from "../../components/moodle-connection.tsx";
import { useCourseSearch } from "../moodle/hooks/use-course-search.ts";
import type { StudentPreview } from "../../../domain/students/index.ts";
import { MoodleStudentConfirmation } from "./MoodleStudentConfirmation.tsx";
import { MoodleStudentResults } from "./MoodleStudentResults.tsx";
import type { MoodleStudentPreview, MoodleStudentResult } from "./schemas.ts";

export type MoodlePending = "preview" | "confirm" | null;

/**
 * The second way to finish: send to the teacher's Moodle. The card opens on the choice. What Moodle answers
 * (preview, then result) comes first; the connection and the preview button wait below it.
 */
export function MoodleStudentPanel({
  open,
  moodle,
  previews,
  previewIndex,
  busy,
  pending,
  unknownResult,
  hasPreview,
  onToggle,
  onDestinationsChange,
  onPreviewSelect,
  onPreview,
  children,
}: {
  open: boolean;
  moodle: ReturnType<typeof useMoodle>;
  previews: StudentPreview[];
  previewIndex: number;
  busy: boolean;
  pending: MoodlePending;
  unknownResult: boolean;
  hasPreview: boolean;
  onToggle: () => void;
  onDestinationsChange: (value: string) => void;
  onPreviewSelect: (index: number) => void;
  onPreview: () => Promise<void>;
  children?: ReactNode;
}) {
  const connected = Boolean(
    moodle.status?.authenticated && moodle.status.available,
  );
  // With a preview waiting for a decision, or a send under way, only that matters.
  const quiet = hasPreview || pending === "confirm";
  // The destination is the course's short name, which the search list does not carry: one lookup by number gets it.
  const search = useCourseSearch(moodle.searchCourses);
  const [note, setNote] = useState("");
  // Another account or another Moodle starts with an empty search.
  const sessionKey = connected ? `${moodle.status?.connectedUrl}|${moodle.status?.name}` : "";
  useEffect(() => {
    search.reset();
    cancelChoice();
    setNote("");
  }, [sessionKey]);
  const [choosing, setChoosing] = useState(false);
  const choice = useRef<{ ticket: number; controller: AbortController | null }>({
    ticket: 0,
    controller: null,
  });
  function cancelChoice() {
    choice.current.ticket++;
    choice.current.controller?.abort();
    choice.current.controller = null;
    setChoosing(false);
  }
  async function choose(course: MoodleCourse) {
    if (choosing) return;
    cancelChoice();
    const mine = choice.current.ticket;
    let shortName = course.shortName;
    if (!shortName) {
      const controller = new AbortController();
      choice.current.controller = controller;
      setChoosing(true);
      setNote("");
      try {
        const found = await moodle.searchCourses(String(course.id), controller.signal);
        // A newer pick, a new search or another connection: this answer belongs to nobody.
        if (mine !== choice.current.ticket || found === null) return;
        shortName = found.find((entry) => entry.id === course.id)?.shortName;
      } catch (failure) {
        if (mine !== choice.current.ticket) return;
        setChoosing(false);
        setNote(failure instanceof Error ? failure.message : "Tente de novo.");
        return;
      }
      setChoosing(false);
    }
    if (!shortName) {
      setNote("Você não pode alterar esta disciplina. Escolha outra.");
      return;
    }
    setNote("");
    search.reset();
    onDestinationsChange(shortName);
  }
  return (
    <section
      className={`stu-card stu-moodle${open ? " open" : ""}`}
      aria-label="Enviar ao Moodle"
    >
      <span className="stu-card-icon" aria-hidden="true">
        <CloudUpload size={32} />
      </span>
      {/* Aberto, o cartão trabalha com o botão de dentro ("Entrar", "Ver prévia"): este deixa de ser o principal. */}
      <button
        type="button"
        className={`${open ? "secondary" : "primary"} stu-big`}
        aria-expanded={open}
        aria-controls="student-moodle-body"
        onClick={onToggle}
      >
        <Send size={22} aria-hidden="true" />
        Enviar ao Moodle
        <ChevronDown size={20} className="stu-chevron" aria-hidden="true" />
      </button>
      <p className="stu-help">Cadastre direto no seu Moodle.</p>
      <div id="student-moodle-body" className="stu-moodle-body" hidden={!open}>
        {children}
        <div className="stu-moodle-controls" hidden={quiet}>
          <MoodleConnection moodle={moodle} />
          {connected && previews.length > 1 && (
            <label className="field">
              <span>Arquivo para enviar</span>
              <select
                value={previewIndex}
                onChange={(event) => {
                  onPreviewSelect(Number(event.target.value));
                }}
              >
                {previews.map((entry, index) => (
                  <option key={entry.hash} value={index}>
                    {entry.rows[0]?.course || `Arquivo ${index + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {connected && (
            <div className="field">
              <label htmlFor="student-course-search">
                <span>Disciplina do Moodle</span>
              </label>
              {/* Para onde os alunos vão: o nome breve que está no arquivo preparado. Sem isto, escolher uma
                  disciplina na busca não deixava nada à vista. */}
              {previews[previewIndex]?.rows[0]?.course && (
                <p className="field-help" aria-live="polite">
                  Os alunos vão para {previews[previewIndex]?.rows[0]?.course}. Para
                  trocar, procure outra.
                </p>
              )}
              <input
                id="student-course-search"
                type="search"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={100}
                placeholder="Número ou nome breve"
                value={search.text}
                onChange={(event) => {
                  cancelChoice();
                  setNote("");
                  search.change(event.target.value);
                }}
              />
              <div aria-live="polite">
                {search.state === "searching" ? (
                  <p className="field-help">Procurando…</p>
                ) : search.state === "failed" ? (
                  <p className="field-help">
                    {search.error}{" "}
                    <button type="button" className="secondary" onClick={search.retry}>
                      Tentar de novo
                    </button>
                  </p>
                ) : search.state === "done" && search.results.length === 0 ? (
                  <p className="field-help">
                    Não achei. Confira o número ou o nome breve.
                  </p>
                ) : null}
                {choosing ? (
                  <p className="field-help">Procurando…</p>
                ) : note ? (
                  <p className="field-help">{note}</p>
                ) : null}
              </div>
              {search.state === "done" && search.results.length > 0 && (
                <div className="button-row">
                  {search.results.map((course) => (
                    <button
                      key={course.id}
                      type="button"
                      className="secondary"
                      disabled={choosing}
                      onClick={() => {
                        void choose(course);
                      }}
                    >
                      {course.title}
                      {course.shortName ? ` (${course.shortName})` : ` — número ${course.id}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {connected && (
            <button
              type="button"
              className="primary"
              disabled={unknownResult || previews.length === 0}
              aria-disabled={busy ? true : undefined}
              onClick={() => {
                if (busy) return;
                void onPreview();
              }}
            >
              {pending === "preview" ? (
                <Loader2 size={20} className="spinner" aria-hidden="true" />
              ) : (
                <Eye size={20} aria-hidden="true" />
              )}
              {pending === "preview" ? "Buscando prévia…" : "Ver prévia"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** Preview, confirmation and results of the Moodle operation; they open inside the Moodle card. */
export function MoodleStudentOutput({
  authenticated,
  busy,
  sending,
  preview,
  results,
  unknownResult,
  onConfirm,
}: {
  authenticated: boolean;
  busy: boolean;
  sending: boolean;
  preview: MoodleStudentPreview | null;
  results: MoodleStudentResult[];
  unknownResult: boolean;
  onConfirm: () => Promise<void>;
}) {
  if (!preview && results.length === 0 && !unknownResult && !sending)
    return null;
  return (
    <div className="stu-output">
      {preview && (
        <MoodleStudentConfirmation
          preview={preview}
          busy={busy}
          authenticated={authenticated}
          onConfirm={onConfirm}
        />
      )}
      {sending && (
        <p className="stu-sending" role="status">
          <Loader2 size={22} className="spinner" aria-hidden="true" />
          Enviando ao Moodle…
        </p>
      )}
      {results.length > 0 && (
        <MoodleStudentResults results={results} />
      )}
      {unknownResult && (
        <p className="error-text stu-lock" role="alert">
          Não sabemos se terminou. Confira no Moodle antes de enviar de novo.
        </p>
      )}
    </div>
  );
}
