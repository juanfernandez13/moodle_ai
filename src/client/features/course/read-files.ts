import { ArchiveError } from "../../../shared/archive.ts";
import { extractDocument } from "../../../shared/import/documents.ts";
import {
  packExtracted,
  type ExtractedPayload,
} from "../../../shared/import/extracted-request.ts";
import {
  ImportError,
  type ExtractedDocument,
} from "../../../shared/import/types.ts";
import { loadPdf } from "../../pdf.ts";
import type { ProjectFile } from "../../project.ts";

/** Um problema que a pessoa pode resolver: o texto vai para a tela como está. */
export class ReadProblem extends Error {}

export interface ReadFiles {
  /** O que vai para o servidor: o texto dos documentos e, cabendo, as figuras. */
  payload: ExtractedPayload;
  /** Os arquivos escolhidos, para o projeto guardar. */
  sources: ProjectFile[];
  /** As figuras tiradas dos documentos, para o projeto guardar. */
  assets: ProjectFile[];
}

/**
 * Lê os arquivos aqui mesmo, no navegador, com o mesmo leitor do servidor. Assim os arquivos não precisam viajar: num
 * site publicado um pedido não passa de poucos megabytes, e os arquivos de uma disciplina passam disso com facilidade.
 */
export async function readFiles(
  files: readonly File[],
  signal: AbortSignal,
): Promise<ReadFiles> {
  // As figuras são identificadas por um resumo dos bytes, e o navegador só o calcula em endereço seguro (https ou
  // o próprio computador).
  if (!globalThis.crypto?.subtle)
    throw new ReadProblem(
      "Este endereço não é seguro para enviar arquivos. Abra o site pelo endereço com https.",
    );
  if (files.some((file) => /\.pdf$/i.test(file.name))) await loadPdf();
  const documents: (ExtractedDocument & { bytes: Uint8Array })[] = [];
  for (const [index, file] of files.entries()) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const read = await extractDocument(
        { id: `source-${index + 1}`, name: file.name, mediaType: file.type, bytes },
        signal,
      );
      documents.push({ ...read, bytes });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ReadProblem(
        error instanceof ImportError
          ? `${file.name}: ${error.message}`
          : // Um arquivo do Word é um pacote: quando o pacote está quebrado, a pessoa só precisa saber o que fazer.
            error instanceof ArchiveError
            ? `${file.name}: este arquivo do Word não abriu. Abra-o no Word, salve de novo e envie outra vez.`
            : `Não deu para ler ${file.name}. Confira se ele abre no seu computador.`,
      );
    }
  }
  let payload: ExtractedPayload;
  try {
    payload = packExtracted(documents);
  } catch (error) {
    throw new ReadProblem(
      error instanceof ImportError
        ? error.message
        : "Não deu para preparar os arquivos para o envio.",
    );
  }
  return {
    payload,
    sources: documents.map(({ id, name, mediaType, bytes }) => ({
      id,
      name,
      mediaType,
      bytes,
    })),
    assets: documents.flatMap((document) =>
      document.assets.flatMap(({ id, name, mediaType, bytes }) =>
        bytes ? [{ id, name, mediaType, bytes }] : [],
      ),
    ),
  };
}
