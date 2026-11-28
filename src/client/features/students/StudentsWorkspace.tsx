"use client";
import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Shell } from "../../components/shell.tsx";
import { StepStack } from "../../components/step-stack.tsx";
import type { StackStep } from "../../components/step-stack.tsx";
import { useStudentsWorkflow } from "./hooks/use-students-workflow.ts";
import type { StudentStage } from "./hooks/use-students-workflow.ts";
import { StudentModeToggle } from "./StudentModeToggle.tsx";
import type { StudentEntry } from "./StudentModeToggle.tsx";
import { StudentImport } from "./StudentImport.tsx";
import { StudentReview } from "./StudentReview.tsx";
import { StudentSend } from "./StudentSend.tsx";

export function StudentsWorkspace() {
  const {
    busy,
    error,
    stage,
    setStage,
    source,
    csv,
    remote,
    connection,
    validation
  } = useStudentsWorkflow();
  const [entry, setEntry] = useState<StudentEntry>("file");
  // Each step opens at its top, whatever the one before had scrolled to.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [stage]);
  // On a phone the message sits above a long list: bring it into view.
  useEffect(() => {
    if (error) window.scrollTo({ top: 0 });
  }, [error]);
  const rows = source.rows.length;
  const students = `${rows} ${rows === 1 ? "aluno" : "alunos"}`;
  const issues = validation.issues.length;
  // Cada passo feito volta com um clique, se ainda há o que mostrar nele: os de adiante só abrem pelo botão do passo.
  const reachable: Record<StudentStage, boolean> = {
    1: true,
    2: rows > 0,
    3: csv.previews.length > 0,
  };
  const state = (own: StudentStage): StackStep["state"] =>
    own === stage ? "current" : own < stage ? "done" : "todo";
  const go = (own: StudentStage) =>
    own < stage && reachable[own] ? () => setStage(own) : undefined;
  const steps: StackStep[] = [
    {
      id: "sheet",
      name: "Planilha",
      state: state(1),
      title: "Quem são os alunos?",
      hint: entry === "file" ? "Envie a planilha da turma, em Excel ou CSV." : undefined,
      summary: source.file ? `${students} · ${source.file.name}` : students,
      onGo: go(1),
      // A planilha e o que foi digitado à mão ficam montados enquanto os outros passos estão abertos.
      keepMounted: true,
      body: (
        <>
          <StudentModeToggle
            visible={stage === 1}
            entry={entry}
            onChange={setEntry}
          />
          <StudentImport
            visible={stage === 1}
            entry={entry}
            file={source.file}
            matrix={source.matrix}
            sheets={source.sheets}
            sheet={source.sheet}
            mapping={source.mapping}
            mappingOpen={source.mappingOpen}
            busy={busy}
            rowCount={source.rows.length}
            onImport={source.parse}
            onExample={source.example}
            onManual={source.fromManual}
            onToggleMapping={source.toggleMapping}
            onSheetChange={source.changeSheet}
            onMappingChange={source.setMapping}
            onApplyMapping={source.applyMapping}
            onContinue={() => setStage(2)}
          />
        </>
      ),
    },
    {
      id: "review",
      name: "Conferir",
      state: state(2),
      summary: issues > 0 ? `${students} · ${issues} ${issues === 1 ? "pendência" : "pendências"}` : students,
      onGo: go(2),
      // O título e a dica deste passo são do próprio passo (Conferir N alunos, Corrija o que estiver em vermelho).
      body:
        rows > 0 && stage === 2 ? (
          <StudentReview
            rows={source.rows}
            validation={validation}
            options={csv.options}
            destinations={csv.destinations}
            busy={busy}
            onRowChange={source.changeRow}
            onOptionsChange={csv.changeOptions}
            onDestinationsChange={csv.changeDestinations}
            onPrepare={csv.prepare}
            onBack={() => setStage(1)}
          />
        ) : undefined,
    },
    {
      id: "send",
      name: "Enviar",
      state: state(3),
      onGo: go(3),
      keepMounted: true,
      body: (
        <StudentSend
          visible={stage === 3}
          busy={busy}
          csv={csv}
          remote={remote}
          connection={connection}
          onBack={() => setStage(2)}
        />
      ),
    },
  ];
  return (
    <Shell active="students">
      <main className="step-page tool-panel students-panel">
        <h1 className="visually-hidden">Cadastrar alunos</h1>
        {error && (
          <div className="status-banner error-banner" role="alert">
            <AlertCircle size={20} aria-hidden="true" />
            <span className="preserve-text">{error}</span>
          </div>
        )}
        <StepStack label="Etapas do cadastro" steps={steps} />
      </main>
    </Shell>
  );
}
