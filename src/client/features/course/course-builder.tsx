"use client";
import { useArrivalFocus } from "../../components/arrival-focus.ts";
import { Shell } from "../../components/shell.tsx";
import { StepStack } from "../../components/step-stack.tsx";
import type { StackStep } from "../../components/step-stack.tsx";
import { useCourseBuilder } from "./hooks/use-course-builder.ts";
import { EntryPanel } from "./entry/entry-panel.tsx";
import { EditorWorkspace } from "./editor/editor-workspace.tsx";
import { DeliveryPanel } from "./delivery-panel.tsx";
import { PromptDialog } from "./dialogs/prompt-dialog.tsx";
import { ImportProposalDialog } from "./dialogs/import-proposal-dialog.tsx";
import { AgentProposalDialog } from "./dialogs/agent-proposal-dialog.tsx";
import { CourseReviewDialog } from "./dialogs/course-review-dialog.tsx";
import { SavedProjectsDialog } from "./dialogs/saved-projects-dialog.tsx";
import { StatusMessages } from "./status-messages.tsx";
import { plural } from "./entry/upload-parts.tsx";
import { leaveProject } from "./helpers.ts";

/** O título e a dica do primeiro passo: os do desenho aprovado para a entrada por arquivos; os outros caminhos mantêm o título que já tinham. */
const ENTRY_COPY = {
  files: [
    "Que material vamos usar?",
    "Só a matriz é obrigatória. Tarefas e quizzes entram se você tiver.",
  ],
  quizzes: ["Criar quizzes", undefined],
  manual: ["Criar disciplina", undefined],
  json: ["Importar JSON", undefined],
} as const;

/** Where the focus lands when the step changes: the entry title, the first title of the open page, the backup title. */
function arrivalTarget(step: number): HTMLElement | null {
  const title = ".step-open[data-current] .step-title";
  if (step === 0) return document.querySelector<HTMLElement>(title);
  if (step === 1)
    return (
      document.querySelector<HTMLElement>(".editor-content h2") ??
      document.querySelector<HTMLElement>(".editor-heading h1")
    );
  return document.querySelector<HTMLElement>(title);
}

export function CourseBuilder() {
  const course = useCourseBuilder();
  // 0 entry, 1 editor, 2 backup generated. Also what the page turn follows.
  const step = !course.project ? 0 : course.artifact ? 2 : 1;
  // Only the file ready to download is brought into view: on a phone its title lies far below the first screen.
  useArrivalFocus(step, arrivalTarget, (arrived) => arrived === 2);
  // "Alterar" no primeiro passo e "Voltar" do editor fazem o mesmo: a disciplina fica salva e a entrada volta.
  function back() {
    leaveProject(course.setProject, course.setError, course.setMessage);
  }
  const [entryTitle, entryHint] = ENTRY_COPY[course.entry];
  const project = course.project;
  const files = project?.sources.length ?? 0;
  // Os três passos da disciplina. O editor é uma tela de colunas: ele fica aberto no segundo passo (sem cartão em volta) e
  // continua à vista quando o arquivo está pronto, como antes; o terceiro passo abre embaixo dele.
  const steps: StackStep[] = [
    {
      id: "material",
      // Sem arquivos não há "Material": criar manualmente começa pelos dados.
      name:
        (project === null ? course.entry === "manual" : files === 0)
          ? "Dados"
          : "Material",
      state: step === 0 ? "current" : "done",
      title: entryTitle,
      hint: entryHint,
      summary:
        project === null
        ? undefined
        : files > 0
          ? `${files} ${plural(files, "arquivo", "arquivos")}`
          : project.draft.metadata.fullName || "Disciplina sem nome",
      onGo: project === null ? undefined : back,
      body: project === null ? (
        <EntryPanel
          entry={course.entry}
          setEntry={course.setEntry}
          setError={course.setError}
          setSelectedFiles={course.setSelectedFiles}
          selectedFiles={course.selectedFiles}
          provider={course.provider}
          setProvider={course.setProvider}
          keys={course.keys}
          setKeys={course.setKeys}
          aiProblem={course.aiProblem}
          pasteText={course.pasteText}
          setPasteText={course.setPasteText}
          busy={course.busy}
          controller={course.controller}
          importDocuments={course.importDocuments}
          name={course.name}
          firstSection={course.firstSection}
          openProject={course.openProject}
          setName={course.setName}
          setFirstSection={course.setFirstSection}
          jsonText={course.jsonText}
          setJsonText={course.setJsonText}
          importJson={course.importJson}
          example={course.example}
          setShowPrompt={course.setShowPrompt}
          setShowProjects={course.setShowProjects}
          projects={course.projects}
          proposalTrigger={course.proposalTrigger}
          portableInput={course.portableInput}
        />
      ) : undefined,
    },
    {
      id: "review",
      name: "Revisar",
      state: step === 0 ? "todo" : step === 1 ? "current" : "done",
      keepOpen: true,
      bare: true,
      body: project ? (
        <EditorWorkspace
          setProject={course.setProject}
          setError={course.setError}
          setMessage={course.setMessage}
          project={project}
          saveState={course.saveState}
          busy={course.busy}
          portable={course.portable}
          setShowReview={course.setShowReview}
          setValidatedRevision={course.setValidatedRevision}
          issues={course.issues}
          view={course.view}
          setView={course.setView}
          setActivityId={course.setActivityId}
          commands={course.commands}
          setShowProjects={course.setShowProjects}
          section={course.section}
          coursePane={course.coursePane}
          setCoursePane={course.setCoursePane}
          issueFocus={course.issueFocus}
          activity={course.activity}
          setActivityPages={course.setActivityPages}
          visibleActivities={course.visibleActivities}
          activityPage={course.activityPage}
          allActivities={course.allActivities}
          missingTarget={course.missingTarget}
          setMissingTarget={course.setMissingTarget}
          addFiles={course.addFiles}
          lastCopy={course.lastCopy}
          showIssue={course.showIssue}
          fileReady={course.artifact !== null}
        />
      ) : undefined,
    },
    {
      id: "download",
      name: "Baixar",
      state: step === 2 ? "current" : "todo",
      title: "Pronto para o Moodle",
      hint: "Baixe o arquivo e restaure no Moodle.",
      body:
        course.artifact && project ? (
          <DeliveryPanel artifact={course.artifact} project={project} />
        ) : undefined,
    },
  ];
  return (
    <Shell>
      {/* O seletor de arquivo abre pelos botões "Abrir cópia salva" e "Importar cópia portátil": o campo em si fica fora do leitor de tela. */}
      <input
        ref={course.portableInput}
        type="file"
        className="visually-hidden"
        tabIndex={-1}
        accept=".moodleai,.zip"
        aria-hidden="true"
        onChange={(event) => {
          void course.portable(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <StatusMessages
        error={course.error}
        message={course.message}
        setError={course.setError}
        setMessage={course.setMessage}
        busy={course.busy}
        controller={course.controller}
      />
      <main className="step-page">
        {/* Voltar do arquivo pronto ao editor (abrir a disciplina de novo) não vira a página: o editor já estava na tela. */}
        <StepStack
          label="Etapas"
          steps={steps}
          skipTurn={(turn) => turn.from === 2 && turn.to === 1}
        />
      </main>
      {course.showPrompt && <PromptDialog
        setShowPrompt={course.setShowPrompt}
        prompt={course.prompt}
        setMessage={course.setMessage}
      />}
      {course.proposal && <ImportProposalDialog
        proposalTrigger={course.proposalTrigger}
        setProposal={course.setProposal}
        proposal={course.proposal}
        project={course.project}
        openProject={course.openProject}
      />}
      {course.agentProposal && <AgentProposalDialog
        setAgentProposal={course.setAgentProposal}
        agentProposal={course.agentProposal}
        project={course.project}
        setError={course.setError}
        commands={course.commands}
      />}
      {course.showReview && course.project && <CourseReviewDialog
        setShowReview={course.setShowReview}
        project={course.project}
        allActivities={course.allActivities}
        issues={course.issues}
        showIssue={course.showIssue}
        busy={course.busy}
        exportMbz={course.exportMbz}
      />}
      {course.showProjects && <SavedProjectsDialog
        setShowProjects={course.setShowProjects}
        projects={course.projects}
        project={course.project}
        openSaved={course.openSaved}
        removeSaved={course.removeSaved}
        proposalTrigger={course.proposalTrigger}
        portableInput={course.portableInput}
      />}
    </Shell>
  );
}
