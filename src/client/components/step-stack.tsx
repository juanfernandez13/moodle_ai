"use client";
import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { turnClass, usePageTurn } from "./page-turn.tsx";
import type { Turn } from "./page-turn.tsx";

/** A step that changes while the page is still opening is not an arrival (the same rule as page-turn.tsx). */
const QUIET_MS = 1200;

export type StackStep = {
  id: string;
  /** The short name on the one-line version of the step ("Material", "Conferir"). */
  name: string;
  state: "done" | "current" | "todo";
  /** The question that heads the open step. */
  title?: string | undefined;
  /** One line under the title. */
  hint?: string | undefined;
  /** What a finished step says on its line, beside "Alterar". */
  summary?: string | undefined;
  /** Only a finished step can take the person back: with it the line has "Alterar", without it the line is plain text. */
  onGo?: (() => void) | undefined;
  /** What the open step shows. Left out, the step has no body (a step that is not reachable yet). */
  body?: ReactNode;
  /** The body stays mounted (hidden) while the step is closed: for a step that keeps what the person typed. */
  keepMounted?: boolean;
  /** A finished step whose body is still on screen (the course editor stays open under the file ready to download). */
  keepOpen?: boolean;
  /** No card around the body: the body is a screen of its own (the course editor). */
  bare?: boolean;
};

/**
 * The numbered steps stacked down the page, the same for the three tools (design: steps stacked, one open).
 * A finished step is one line with a short summary and an "Alterar" button, the current step is the open panel, and the
 * ones ahead are dimmed one-liners. Only the open step takes room; its title is the one heading of the step and takes the focus.
 *
 * When the open step changes the new panel rises a few pixels (the same usePageTurn as before: for half a second the new
 * panel ignores the pointer, so a double click on "Continuar" cannot press what the next step draws under the cursor).
 * The look is in app/styles/step-stack.css; the color of the number, the accent and the button is the tool's (data-tool).
 */
export function StepStack({
  steps,
  label,
  className,
  turnKey,
  skipTurn,
}: {
  steps: StackStep[];
  label: string;
  className?: string | undefined;
  /** What the turn follows when the open panel changes without the step changing (Dates: the review becomes the result). */
  turnKey?: number | undefined;
  /** A change of step that must not turn (the course going back from the download to the editor). */
  skipTurn?: ((turn: Turn) => boolean) | undefined;
}) {
  const base = useId();
  const current = steps.findIndex((step) => step.state === "current");
  const key = turnKey ?? current;
  const running = usePageTurn(key);
  const turn = running && !skipTurn?.(running) ? running : null;
  // When the open step changes the focus goes to its title: a screen reader says where the person is, and a keyboard does
  // not stay on a button that has just disappeared. A body with no title of its own (Students' review and send, the Dates
  // result) has its own heading, and that one takes the focus.
  const root = useRef<HTMLOListElement>(null);
  const seen = useRef(key);
  useEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    if (performance.now() < QUIET_MS) return;
    const open = root.current?.querySelector<HTMLElement>(
      ".step-open:not([hidden], .step-bare)[data-current] :is(.step-title, h2)",
    );
    if (!open || open.contains(document.activeElement)) return;
    open.tabIndex = -1;
    open.focus({ preventScroll: true });
  }, [key]);
  return (
    <ol
      ref={root}
      className={["step-stack", className].filter(Boolean).join(" ")}
      aria-label={label}
    >
      {steps.map((step, index) => {
        const current = step.state === "current";
        const open = current || (step.state === "done" && step.keepOpen === true);
        const mounted = open || step.keepMounted === true;
        const titleId = `${base}-${step.id}`;
        return (
          <li
            key={step.id}
            data-state={step.state}
            aria-current={current ? "step" : undefined}
          >
            <span className="step-num" aria-hidden="true">
              {step.state === "done" ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                index + 1
              )}
            </span>
            {mounted && (
              <section
                className={[
                  "step-open",
                  step.bare && "step-bare",
                  current && turnClass(turn),
                ]
                  .filter(Boolean)
                  .join(" ")}
                data-current={current || undefined}
                aria-labelledby={!step.bare && step.title ? titleId : undefined}
                aria-label={!step.bare && step.title ? undefined : step.name}
                hidden={!open}
              >
                {!step.bare && step.title && (
                  <header className="step-head">
                    {/* O título é o título de verdade do passo: quem fala e recebe o foco ao abrir. */}
                    <h2 className="step-title" id={titleId} tabIndex={-1}>
                      {step.title}
                    </h2>
                    {step.hint && <p className="step-hint">{step.hint}</p>}
                  </header>
                )}
                {step.body}
              </section>
            )}
            {!open && (
              <div className="step-line">
                <strong>
                  <span className="visually-hidden">Passo {index + 1}: </span>
                  {step.name}
                </strong>
                {step.state === "done" && (
                  <>
                    {step.summary && <span>{step.summary}</span>}
                    <span className="visually-hidden"> (concluído)</span>
                    {step.onGo && (
                      <button
                        type="button"
                        className="step-change"
                        onClick={step.onGo}
                      >
                        Alterar
                        <span className="visually-hidden"> {step.name}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
