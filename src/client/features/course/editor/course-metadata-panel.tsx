"use client";
import { useId } from "react";
import {
  RichEditor,
  RichTextHint,
} from "../../../components/content.tsx";
import {
  blocksFromPlain,
  hasRichBlocks,
  plainFromBlocks,
  shownPlain,
} from "../../../content-sync.ts";
import { PanelTabs, tabPanelProps } from "../../../components/panel-tabs.tsx";
import type { CourseProject } from "../../../project.ts";
import { richBlockFocus } from "../../../navigation.ts";
import { localFieldValue, localTimestamp } from "../../../dates.ts";
import type { CourseBuilderModel } from "../hooks/use-course-builder.ts";

type Props = Pick<
  CourseBuilderModel,
  "coursePane" | "setCoursePane" | "commands" | "issueFocus"
> & { project: CourseProject };

export function CourseMetadataPanel({
  coursePane,
  setCoursePane,
  project,
  commands,
  issueFocus,
}: Props) {
  const tabs = useId();
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Dados da disciplina</h2>
        </div>
      </div>
      <PanelTabs
        base={tabs}
        label="Dados da disciplina"
        tabs={[
          { id: "discipline", label: "Disciplina" },
          { id: "organization", label: "Organização" },
          { id: "teacher", label: "Professor" },
        ]}
        value={coursePane}
        onChange={setCoursePane}
      />
      <div {...tabPanelProps(tabs, "discipline", coursePane)}>
        <div className="field-grid">
          <label className="field">
            <span>Nome completo da disciplina</span>
            <input
              data-field="metadata.fullName"
              value={project.draft.metadata.fullName}
              onChange={(event) =>
                commands([
                  {
                    type: "set_metadata",
                    metadata: {
                      ...project.draft.metadata,
                      fullName: event.target.value,
                    },
                  },
                ])
              }
            />
          </label>
          <label className="field">
            <span>Nome curto</span>
            <input
              data-field="metadata.shortName"
              value={project.draft.metadata.shortName}
              onChange={(event) =>
                commands([
                  {
                    type: "set_metadata",
                    metadata: {
                      ...project.draft.metadata,
                      shortName: event.target.value,
                    },
                  },
                ])
              }
            />
          </label>
        </div>
        <label className="field">
          <span>Apresentação</span>
          <textarea
            data-field="metadata.summary"
            value={shownPlain(
              project.draft.metadata.summary,
              project.draft.metadata.summaryBlocks,
            )}
            readOnly={hasRichBlocks(project.draft.metadata.summaryBlocks)}
            onChange={(event) =>
              commands([
                {
                  type: "set_metadata",
                  metadata: {
                    ...project.draft.metadata,
                    summary: event.target.value,
                    summaryBlocks: blocksFromPlain(
                      event.target.value,
                      project.draft.metadata.summaryBlocks,
                    ),
                  },
                },
              ])
            }
          />
        </label>
        <RichTextHint blocks={project.draft.metadata.summaryBlocks} />
        <RichEditor
          key={`metadata-summary-${issueFocus?.request ?? 0}`}
          label="Apresentação"
          fallback={project.draft.metadata.summary}
          blocks={project.draft.metadata.summaryBlocks}
          focusBlock={richBlockFocus(
            issueFocus?.path,
            "metadata.summaryBlocks",
          )}
          focusPath={issueFocus?.path}
          assets={project.assets}
          onChange={(blocks) =>
            commands([
              {
                type: "set_metadata",
                metadata: {
                  ...project.draft.metadata,
                  summaryBlocks: blocks,
                  summary: plainFromBlocks(
                    blocks,
                    project.draft.metadata.summary,
                  ),
                },
              },
            ])
          }
        />
      </div>
      <div {...tabPanelProps(tabs, "organization", coursePane)}>
        <div className="field-grid">
          <label className="field">
            <span>Organização</span>
            <select
              data-field="metadata.organization"
              value={project.draft.metadata.organization}
              onChange={(event) =>
                commands([
                  {
                    type: "set_metadata",
                    metadata: {
                      ...project.draft.metadata,
                      organization: event.target.value as "topics" | "weeks",
                    },
                  },
                ])
              }
            >
              <option value="topics">Tópicos</option>
              <option value="weeks">Semanas</option>
            </select>
          </label>
          <label className="field">
            <span>Início da disciplina</span>
            <input
              type="datetime-local"
              data-field="metadata.startDate"
              value={localFieldValue(project.draft.metadata.startDate)}
              onChange={(event) => {
                const metadata = { ...project.draft.metadata };
                const timestamp = localTimestamp(event.target.value);
                if (timestamp) metadata.startDate = timestamp;
                else delete metadata.startDate;
                commands([{ type: "set_metadata", metadata }]);
              }}
            />
          </label>
          <label className="field">
            <span>Carga horária (opcional)</span>
            <input
              type="number"
              min="1"
              data-field="metadata.workloadHours"
              value={project.draft.metadata.workloadHours ?? ""}
              onChange={(event) => {
                const metadata = { ...project.draft.metadata };
                if (event.target.value)
                  metadata.workloadHours = Number(event.target.value);
                else delete metadata.workloadHours;
                commands([{ type: "set_metadata", metadata }]);
              }}
            />
          </label>
          <label className="field">
            <span>Semestre (opcional)</span>
            <input
              data-field="metadata.semester"
              value={project.draft.metadata.semester ?? ""}
              onChange={(event) => {
                const metadata = { ...project.draft.metadata };
                if (event.target.value) metadata.semester = event.target.value;
                else delete metadata.semester;
                commands([{ type: "set_metadata", metadata }]);
              }}
            />
          </label>
          <label className="field">
            <span>Turma (opcional)</span>
            <input
              data-field="metadata.className"
              value={project.draft.metadata.className ?? ""}
              onChange={(event) => {
                const metadata = { ...project.draft.metadata };
                if (event.target.value) metadata.className = event.target.value;
                else delete metadata.className;
                commands([{ type: "set_metadata", metadata }]);
              }}
            />
          </label>
        </div>
      </div>
      <div {...tabPanelProps(tabs, "teacher", coursePane)}>
        <h3>Professor ou tutor</h3>
        <div className="field-grid">
          {[
            ["name", "Nome"],
            ["email", "E-mail"],
            ["qualification", "Formação"],
          ].map(([key, label]) => (
            <label className="field" key={key}>
              <span>{label}</span>
              <input
                data-field={`metadata.teacher.${key}`}
                value={
                  project.draft.metadata.teacher?.[
                    key as "name" | "email" | "qualification"
                  ] ?? ""
                }
                onChange={(event) => {
                  const teacher = {
                    name: "",
                    ...project.draft.metadata.teacher,
                  };
                  if (event.target.value || key === "name")
                    teacher[key as "name" | "email" | "qualification"] =
                      event.target.value;
                  else delete teacher[key as "email" | "qualification"];
                  const metadata = { ...project.draft.metadata };
                  if (teacher.name || teacher.email || teacher.qualification)
                    metadata.teacher = teacher;
                  else delete metadata.teacher;
                  commands([{ type: "set_metadata", metadata }]);
                }}
              />
            </label>
          ))}
        </div>
      </div>
      <div className="notice">
        As unidades e atividades ficam na estrutura ao lado. Nenhuma avaliação
        ou regra institucional é acrescentada automaticamente.
      </div>
    </>
  );
}
