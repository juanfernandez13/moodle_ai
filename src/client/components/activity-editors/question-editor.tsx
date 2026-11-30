"use client";
import { useId, useState } from "react";
import type { Question } from "../../../domain/course/index.ts";
import type { ProjectFile } from "../../project.ts";
import { RichEditor, RichTextHint } from "../content.tsx";
import {
  blocksFromPlain,
  hasRichBlocks,
  plainFromBlocks,
  shownPlain,
} from "../../content-sync.ts";
import { PanelTabs, tabPanelProps } from "../panel-tabs.tsx";
import { richBlockFocus } from "../../navigation.ts";
import { Trash2 } from "lucide-react";
import { OrderControls } from "./order-controls.tsx";
import { MultipleChoiceAnswers } from "./multiple-choice-answers.tsx";
import { MatchingAnswers } from "./matching-answers.tsx";
import { EssayAnswerSettings } from "./essay-answer-settings.tsx";

export function QuestionEditor({
  question,
  index,
  assets,
  onChange,
  onRemove,
  count,
  onMove,
  focusPath,
}: {
  question: Question;
  index: number;
  assets: ProjectFile[];
  onChange: (question: Question) => void;
  onRemove: () => void;
  count: number;
  onMove: (destination: number) => void;
  focusPath?: string | undefined;
}) {
  const [pane, setPane] = useState(
    focusPath && /\.(options|pairs|settings)/.test(focusPath)
      ? "answers"
      : focusPath?.includes("feedback")
        ? "feedback"
        : "statement",
  );
  const questionPath = focusPath?.match(/^(.*\.questions\[\d+\])/)?.[1] ?? "";
  const tabs = useId();
  return (
    <fieldset className="question-editor" id={`entity-${question.id}`}>
      <legend>
        Questão {index + 1}:{" "}
        {question.type === "multiple-choice"
          ? "Múltipla escolha"
          : question.type === "matching"
            ? "Associação"
            : "Discursiva"}
      </legend>
      <div className="button-row end">
        <OrderControls
          label={`questão ${index + 1}`}
          index={index}
          count={count}
          move={onMove}
        />
        <button className="text-button danger" type="button" onClick={onRemove}>
          <Trash2 size={16} aria-hidden="true" />
          Remover questão
        </button>
      </div>
      <PanelTabs
        base={tabs}
        compact
        label="Campos da questão"
        tabs={[
          { id: "statement", label: "Enunciado" },
          {
            id: "answers",
            label: question.type === "essay" ? "Resposta" : "Alternativas",
          },
          { id: "feedback", label: "Feedback" },
        ]}
        value={pane}
        onChange={setPane}
      />
      <div {...tabPanelProps(tabs, "statement", pane)}>
        <label className="field">
          <span>Enunciado</span>
          <textarea
            data-field="statement"
            value={shownPlain(question.statement, question.statementBlocks)}
            readOnly={hasRichBlocks(question.statementBlocks)}
            onChange={(event) =>
              onChange({
                ...question,
                statement: event.target.value,
                statementBlocks: blocksFromPlain(
                  event.target.value,
                  question.statementBlocks,
                ),
              })
            }
          />
        </label>
        <RichTextHint blocks={question.statementBlocks} />
        <RichEditor
          label="Enunciado"
          fallback={question.statement}
          blocks={question.statementBlocks}
          focusBlock={richBlockFocus(
            focusPath,
            `${questionPath}.statementBlocks`,
          )}
          focusPath={focusPath}
          assets={assets}
          onChange={(blocks) =>
            onChange({
              ...question,
              statementBlocks: blocks,
              statement: plainFromBlocks(blocks, question.statement),
            })
          }
        />
        <label className="field short">
          <span>Peso da questão</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            data-field="maxMark"
            value={question.maxMark ?? 1}
            onChange={(event) =>
              onChange({ ...question, maxMark: Number(event.target.value) })
            }
          />
        </label>
      </div>
      <div {...tabPanelProps(tabs, "feedback", pane)}>
        <label className="field">
          <span>Feedback geral</span>
          <textarea
            data-field="feedback"
            value={shownPlain(question.feedback, question.feedbackBlocks)}
            readOnly={hasRichBlocks(question.feedbackBlocks)}
            onChange={(event) =>
              onChange({
                ...question,
                feedback: event.target.value,
                feedbackBlocks: blocksFromPlain(
                  event.target.value,
                  question.feedbackBlocks,
                ),
              })
            }
          />
        </label>
        <RichTextHint blocks={question.feedbackBlocks} />
        <RichEditor
          label="Feedback"
          fallback={question.feedback}
          blocks={question.feedbackBlocks}
          focusBlock={richBlockFocus(
            focusPath,
            `${questionPath}.feedbackBlocks`,
          )}
          focusPath={focusPath}
          assets={assets}
          onChange={(blocks) =>
            onChange({
              ...question,
              feedbackBlocks: blocks,
              feedback: plainFromBlocks(blocks, question.feedback),
            })
          }
        />
      </div>
      <div {...tabPanelProps(tabs, "answers", pane)}>
        {question.type === "multiple-choice" && pane === "answers" && (
          <MultipleChoiceAnswers
            question={question}
            onChange={onChange}
            assets={assets}
            focusPath={focusPath}
            questionPath={questionPath}
          />
        )}
        {question.type === "matching" && pane === "answers" && (
          <MatchingAnswers
            question={question}
            onChange={onChange}
            assets={assets}
            focusPath={focusPath}
            questionPath={questionPath}
          />
        )}
        {question.type === "essay" && pane === "answers" && (
          <EssayAnswerSettings question={question} onChange={onChange} />
        )}
      </div>
    </fieldset>
  );
}
