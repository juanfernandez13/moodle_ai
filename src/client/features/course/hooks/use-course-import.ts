"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
import { validateDraft } from "../../../../domain/course/index.ts";
import { createProject, validateProject } from "../../../project.ts";
import type { ProjectFile } from "../../../project.ts";
import { fromBase64 } from "../../../download.ts";
import type { AiProviderId } from "../../../../shared/ai-providers.ts";
import { checkUploadLimits } from "../../../../shared/upload-limits.ts";
import { captureProvenance, importProvenanceSchema, sourcePreviewSchema } from "../../../provenance.ts";
import type { CourseTransfers } from "./use-course-transfers.ts";
import type { CourseDialogs } from "./use-course-dialogs.ts";
import {
  apiFile,
  safeIssue,
  projectIssues,
  issueLines,
  nameSources,
} from "../helpers.ts";
import { workspaceSession } from "../workspace-session.ts";
import type { ReadFiles } from "../read-files.ts";

/** Um aviso escrito para a pessoa: é o único tipo de erro cujo texto vai para a tela. */
class Notice extends Error {}
const TRY_AGAIN = "Não deu certo. O que você escolheu continua aqui. Tente de novo.";
/** O que dizer quando o servidor responde algo que não é a resposta da aplicação (uma página de erro, um corte). */
function serverTrouble(status: number): string {
  if (status === 413)
    return "Os arquivos juntos são grandes demais para um envio. Envie menos arquivos de cada vez.";
  if (status === 504 || status === 408)
    return "A leitura demorou demais e foi interrompida. Tente de novo, com menos arquivos.";
  if (status === 429)
    return "Muitos pedidos em pouco tempo. Espere um minuto e tente de novo.";
  return "O servidor não respondeu direito. Espere um pouco e tente de novo.";
}

type Options = Pick<
  CourseTransfers,
  "setBusy" | "controller"
>
  & Pick<
    CourseDialogs,
    "setProposal" | "proposalTrigger"
  >
  & {
    setError: (message: string) => void;
    setMessage: (message: string) => void
  };

/** As IAs que a entrada oferece (src/shared/ai-providers.ts). "Sem IA" é o mesmo que Criar manualmente e não aparece mais. */
export type AiProvider = AiProviderId;
/**
 * Chave, modelo e endereço digitados nesta aba; cada um pode ficar em branco, e então vale o do servidor ou o padrão (o
 * endereço fica em branco quando é o da própria IA). Vive só na memória da aba: nunca vai para o armazenamento do navegador.
 */
export interface TabKey {
  apiKey: string;
  model: string;
  baseUrl: string;
}
export type TabKeys = Partial<Record<AiProvider, TabKey>>;
/** As abas da entrada. */
export type EntryMode = "files" | "manual" | "json" | "quizzes";
/** Os arquivos escolhidos em cada área. */
export interface SelectedFiles {
  planning: File[];
  tasks: File[];
  quizzes: File[];
}
/** O que a IA respondeu sobre a chave: "invalid" (não funcionou) ou "missing" (a IA escolhida está sem chave). */
export type AiProblem = "" | "invalid" | "missing";
/** Respostas do servidor que são sobre a chave, não sobre o documento: o aviso fica no cartão da IA. */
const KEY_PROBLEMS: Record<string, Exclude<AiProblem, "">> = {
  provider_authentication: "invalid",
  provider_unconfigured: "missing",
};

// "Tópicos ou semanas" não é mais perguntado: a IA descobre pelo documento e a pessoa muda no Caderno.
// A API ainda pede um perfil, então vai sempre o padrão.
const DEFAULT_PROFILE = "docx-topicos-v1" as const;

export function useCourseImport({
  setBusy,
  controller,
  setProposal,
  proposalTrigger,
  setError,
  setMessage
}: Options) {
  const [entry, setEntry] = useState<EntryMode>(() => workspaceSession.entry);
  const [name, setName] = useState("");
  const [firstSection, setFirstSection] = useState("Unidade 1");
  const [jsonText, setJsonText] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<SelectedFiles>(
    () => workspaceSession.files,
  );
  const profile = DEFAULT_PROFILE;
  // null: ainda não há IA escolhida. A entrada escolhe sozinha a primeira que já tem chave, se houver.
  const [provider, setProvider] = useState<AiProvider | null>(
    () => workspaceSession.provider,
  );
  // A chave vale para esta aba: sobrevive a uma troca de tela dentro do app (Alunos, Datas e de volta), some ao
  // recarregar ou fechar a aba e nunca vai para o armazenamento do navegador.
  const [keys, setKeys] = useState<TabKeys>(() => workspaceSession.keys);
  useEffect(() => {
    workspaceSession.keys = keys;
    workspaceSession.provider = provider;
  }, [keys, provider]);
  const [aiProblem, setAiProblem] = useState<AiProblem>("");
  // Trocou a IA ou a chave: o aviso da chave antiga não vale mais.
  useEffect(() => {
    setAiProblem("");
  }, [provider, keys]);
  const [pasteText, setPasteText] = useState(() => workspaceSession.pasteText);
  // O que foi escolhido fica guardado na aba: trocar de ferramenta e voltar encontra tudo como estava.
  useEffect(() => {
    workspaceSession.files = selectedFiles;
    workspaceSession.entry = entry;
    workspaceSession.pasteText = pasteText;
  }, [selectedFiles, entry, pasteText]);
  function importJson(trigger: HTMLElement) {
    proposalTrigger.current = trigger;
    try {
      const value: unknown = JSON.parse(jsonText);
      const result = validateDraft(value);
      if (!result.valid) {
        setError(issueLines(result.issues));
        return;
      }
      const next = createProject();
      next.draft = result.draft;
      setProposal({ project: next, issues: projectIssues(next), preview: [] });
    } catch {
      setError("JSON inválido. Confira vírgulas, aspas e a versão da disciplina.");
    }
  }
  /**
   * course: a Matriz (e os anexos) viram uma disciplina. quizzes: só os quizzes, para mesclar numa disciplina que já
   * existe no Moodle.
   */
  async function importDocuments(
    textOnly = false,
    trigger?: HTMLElement,
    mode: "course" | "quizzes" = "course",
  ) {
    proposalTrigger.current =
      trigger ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    setError("");
    setMessage("");
    setAiProblem("");
    const quizzesOnly = mode === "quizzes" && !textOnly;
    if (quizzesOnly && selectedFiles.quizzes.length === 0) {
      setError("Envie os quizzes.");
      return;
    }
    if (!textOnly && !quizzesOnly && selectedFiles.planning.length === 0) {
      setError("Envie a Matriz ou crie a disciplina manualmente.");
      return;
    }
    if (textOnly && !pasteText.trim()) {
      setError("Cole o texto da Matriz antes de enviar.");
      return;
    }
    if (!provider) {
      setError("Escolha uma IA.");
      return;
    }
    // Só quizzes: a Matriz e as tarefas que estiverem escolhidas ficam de fora do envio.
    const sent = quizzesOnly
      ? selectedFiles.quizzes
      : [
          ...selectedFiles.planning,
          ...selectedFiles.tasks,
          ...selectedFiles.quizzes,
        ];
    if (!textOnly) {
      const problem = checkUploadLimits(sent);
      if (problem) {
        setError(problem);
        return;
      }
    }
    const abort = new AbortController();
    controller.current = abort;
    setBusy("import");
    // Só vai a chave (ou o modelo) adicionada nesta aba; ela vale mais que a do servidor. Sem ela, vale a configuração do servidor.
    const tabKey = keys[provider];
    const typedKey = tabKey?.apiKey.trim() ?? "";
    const typedModel = tabKey?.model.trim() ?? "";
    // O endereço só vai quando a pessoa o trocou (ou, na Outra IA, o digitou): em branco, vale o da IA ou o do servidor.
    const typedBaseUrl = tabKey?.baseUrl.trim() ?? "";
    try {
      let response: Response;
      // Os arquivos são lidos aqui, no navegador: para o servidor vai só o conteúdo. Os arquivos e as figuras ficam
      // com a tela, que os guarda no projeto.
      let read: ReadFiles | null = null;
      if (textOnly)
        response = await fetch("/api/interpret", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: pasteText,
            profile,
            provider,
            ...(typedKey ? { apiKey: typedKey } : {}),
            ...(typedModel ? { model: typedModel } : {}),
            ...(typedBaseUrl ? { baseUrl: typedBaseUrl } : {}),
          }),
          signal: abort.signal,
        });
      else {
        const { readFiles, ReadProblem } = await import("../read-files.ts");
        try {
          read = await readFiles(sent, abort.signal);
        } catch (failure) {
          if (failure instanceof ReadProblem) throw new Notice(failure.message);
          throw failure;
        }
        response = await fetch("/api/import/extracted", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documents: read.payload.documents,
            ...(quizzesOnly ? { mode: "quizzes" } : {}),
            profile,
            provider,
            ...(typedKey ? { apiKey: typedKey } : {}),
            ...(typedModel ? { model: typedModel } : {}),
            ...(typedBaseUrl ? { baseUrl: typedBaseUrl } : {}),
          }),
          signal: abort.signal,
        });
      }
      // Uma página de erro do servidor não é JSON: a pessoa lê uma frase, nunca o texto do erro de leitura.
      let value: unknown;
      try {
        value = JSON.parse(await response.text());
      } catch {
        throw new Notice(serverTrouble(response.status));
      }
      const parsed = z
        .object({
          ok: z.boolean(),
          issues: z.array(safeIssue),
          draft: z.unknown().optional(),
          assets: z.array(apiFile).optional(),
          sources: z.array(apiFile).optional(),
          provenance: importProvenanceSchema.optional(),
          preview: z.array(sourcePreviewSchema).optional(),
        })
        .safeParse(value);
      if (!parsed.success) throw new Notice(serverTrouble(response.status));
      const envelope = parsed.data;
      // Os avisos sobre um arquivo passam a dizer o nome dele, em vez do lugar escrito para a máquina.
      const issues = nameSources(
        envelope.issues,
        new Map([
          ...(envelope.preview ?? []).map(
            (entry) => [entry.sourceId, entry.name] as const,
          ),
          ...(read?.sources ?? []).map((file) => [file.id, file.name] as const),
        ]),
      );
      if (!response.ok || !envelope.ok) {
        // A chave recusada tem lugar próprio, no cartão da IA, com o botão para trocá-la; o resto vai para o aviso do alto.
        const keyProblem = issues
          .map((issue) => KEY_PROBLEMS[issue.code])
          .find(Boolean);
        if (keyProblem) {
          setAiProblem(keyProblem);
          return;
        }
        setError(
          issueLines(issues) ||
            "Não reconhecemos este documento. Tente outro arquivo.",
        );
        return;
      }
      const draft = validateDraft(envelope.draft);
      if (!draft.valid)
        throw new Notice("A IA devolveu uma disciplina incompleta. Tente de novo.");
      const convert = (file: z.infer<typeof apiFile>): ProjectFile => ({
        id: file.id,
        name: file.name,
        mediaType: file.mediaType,
        bytes: fromBase64(file.base64),
      });
      const next = createProject();
      next.draft = draft.draft;
      next.assets = read?.assets ?? (envelope.assets ?? []).map(convert);
      next.sources = read?.sources ?? (envelope.sources ?? []).map(convert);
      next.profiles.importProfile = profile;
      next.profiles.provider = provider;
      if (!envelope.provenance || !envelope.preview)
        throw new Notice("A IA devolveu uma disciplina incompleta. Tente de novo.");
      next.provenance = captureProvenance(
        next.draft,
        envelope.provenance,
        envelope.preview,
      );
      validateProject(next);
      setProposal({
        project: next,
        issues: [
          ...issues,
          // As figuras continuam na disciplina; só não couberam no pedido, e a IA as colocou pelo texto em volta.
          ...(read && read.payload.imagesLeftOut > 0
            ? [
                {
                  code: "images_not_shown",
                  path: "$",
                  severity: "warning" as const,
                  message:
                    "As figuras eram grandes demais para a IA ver. Confira se cada uma ficou no lugar certo.",
                },
              ]
            : []),
        ],
        preview: (envelope.preview ?? []).map((entry) => ({
          name: entry.name,
          blocks: entry.blocks,
        })),
      });
    } catch (failure) {
      setError(
        abort.signal.aborted
          ? "Envio cancelado. Seus arquivos foram mantidos."
          : failure instanceof Notice
            ? failure.message
            : // Sem rede, erro do navegador ou algo que não previmos: uma frase só, nunca o texto técnico.
              TRY_AGAIN,
      );
    } finally {
      setBusy(null);
      controller.current = null;
    }
  }
  return {
    entry,
    setEntry,
    name,
    setName,
    firstSection,
    setFirstSection,
    jsonText,
    setJsonText,
    selectedFiles,
    setSelectedFiles,
    profile,
    provider,
    setProvider,
    keys,
    setKeys,
    aiProblem,
    pasteText,
    setPasteText,
    importJson,
    importDocuments,
  };
}
