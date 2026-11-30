import { z } from "zod";
import { IMPORT_LIMITS } from "./types.ts";

/**
 * O conteúdo de um documento lido, bloco a bloco, como o leitor (documents.ts) o produz. Só a forma e um teto de
 * tamanho são conferidos aqui. Os limites da disciplina (tabela de até 100 linhas, texto de até 50 mil caracteres por
 * bloco) valem para o que vai para o Moodle, não para o documento de origem: um cronograma com 150 aulas é um
 * documento válido, e recusá-lo na leitura deixaria a pessoa sem saber o que fazer.
 */
const id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
const text = z.strictObject({
  id,
  kind: z.literal("text"),
  text: z.string().max(IMPORT_LIMITS.maxTextCharacters),
});
const image = z.strictObject({
  id,
  kind: z.literal("image"),
  attachmentId: id,
  alt: z.string().max(10_000),
});
const inline = z.discriminatedUnion("kind", [text, image]);
const table = z.strictObject({
  id,
  kind: z.literal("table"),
  rows: z
    .array(
      z
        .array(
          z.strictObject({
            blocks: z.array(inline).max(IMPORT_LIMITS.maxSourceBlocks),
          }),
        )
        .max(1000),
    )
    .max(10_000),
});
export const sourceBlockSchema = z.discriminatedUnion("kind", [
  text,
  image,
  table,
]);
