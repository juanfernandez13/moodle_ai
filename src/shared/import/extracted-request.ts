import { EXTRACTED_REQUEST_BYTES } from "./request-size.ts";
import {
  ImportError,
  type ExtractedDocument,
  type ImportIssue,
} from "./types.ts";
import type { ContentBlock } from "../../domain/course/index.ts";

/** Um documento lido, como vai no pedido: sem o arquivo; as figuras com os bytes só quando cabem. */
export interface ExtractedPayloadDocument {
  id: string;
  name: string;
  mediaType: string;
  blocks: ContentBlock[];
  assets: {
    id: string;
    name: string;
    mediaType: string;
    size: number;
    base64?: string;
  }[];
  issues: ImportIssue[];
}
export interface ExtractedPayload {
  documents: ExtractedPayloadDocument[];
  /** Quantas figuras ficaram só como referência (a IA não as vê) por não caberem no pedido. */
  imagesLeftOut: number;
}

// O resto do pedido: perfil, IA, chave, modelo e endereço.
const OPTIONS_ROOM = 16 * 1024;
// Aspas, vírgula e o nome do campo de cada figura.
const IMAGE_FIELD_ROOM = 16;

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(binary);
}

/**
 * Monta o pedido dos documentos já lidos para caber num envio só. O texto vai sempre. As figuras vão todas ou
 * nenhuma: quando não cabem, a IA recebe só a referência de cada uma (a posição no texto continua lá) e a disciplina
 * guarda as figuras do mesmo jeito, porque elas nunca saem do navegador.
 */
export function packExtracted(
  documents: readonly ExtractedDocument[],
  limit = EXTRACTED_REQUEST_BYTES - OPTIONS_ROOM,
): ExtractedPayload {
  const bare: ExtractedPayloadDocument[] = documents.map((document) => ({
    id: document.id,
    name: document.name,
    mediaType: document.mediaType,
    blocks: document.blocks,
    assets: document.assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      mediaType: asset.mediaType,
      size: asset.size,
    })),
    issues: document.issues,
  }));
  const textBytes = new TextEncoder().encode(JSON.stringify(bare)).length;
  if (textBytes > limit)
    throw new ImportError(
      "request_too_large",
      "O texto dos documentos juntos é grande demais para um envio. Divida a importação.",
    );
  const images = documents.flatMap((document) =>
    document.assets.filter((asset) => asset.bytes !== undefined),
  );
  if (images.length === 0) return { documents: bare, imagesLeftOut: 0 };
  const imageBytes = images.reduce(
    (total, asset) => total + 4 * Math.ceil(asset.size / 3) + IMAGE_FIELD_ROOM,
    0,
  );
  if (textBytes + imageBytes > limit)
    return { documents: bare, imagesLeftOut: images.length };
  return {
    documents: bare.map((document, index) => ({
      ...document,
      assets: document.assets.map((asset, position) => {
        const bytes = documents[index]!.assets[position]!.bytes;
        return bytes ? { ...asset, base64: toBase64(bytes) } : asset;
      }),
    })),
    imagesLeftOut: 0,
  };
}
