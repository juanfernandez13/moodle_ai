import type { ContentBlock } from "../domain/course/index.ts";
import { newId } from "./project.ts";

// O texto simples e os blocos descrevem o mesmo conteúdo. A exportação usa os blocos quando existem,
// então toda edição de um lado precisa chegar ao outro.
//
// Regra: sem imagens nem tabelas, o texto simples vira um bloco de texto por parágrafo (separados por
// linha em branco). Com imagem ou tabela, o texto simples NÃO edita os blocos: quem edita é o editor de
// blocos, e o campo de texto só mostra o que há neles.

/** Há imagem ou tabela entre os blocos? Então o texto simples não pode reescrevê-los. */
export function hasRichBlocks(
  blocks: readonly ContentBlock[] | undefined,
): boolean {
  return blocks?.some((block) => block.kind !== "text") ?? false;
}

/** Texto simples de uma lista de blocos: os blocos de texto de nível superior, um parágrafo cada. */
export function plainFromBlocks(
  blocks: readonly ContentBlock[] | undefined,
  previous: string,
): string {
  if (blocks === undefined) return previous;
  const texts = blocks.flatMap((block) =>
    block.kind === "text" ? [block.text] : [],
  );
  // Sem nenhum bloco de texto (só imagens e tabelas, ou lista vazia) o valor anterior fica guardado,
  // porque o campo obrigatório precisa de algum texto; ele não é mostrado como se fosse o conteúdo.
  return texts.length === 0 ? previous : texts.join("\n\n");
}

/** O que o campo de texto simples deve exibir: o conteúdo real (blocos) quando eles existem. */
export function shownPlain(
  plain: string,
  blocks: readonly ContentBlock[] | undefined,
): string {
  return blocks === undefined ? plain : plainFromBlocks(blocks, "");
}

/**
 * Aplica uma edição do texto simples aos blocos. Só reescreve quando os blocos são todos de texto:
 * um bloco por parágrafo, reaproveitando os ids pela posição (ids novos para os parágrafos a mais).
 * Com imagem ou tabela os blocos voltam como estavam; sem blocos (undefined), nada a fazer.
 */
export function blocksFromPlain(
  plain: string,
  blocks: readonly ContentBlock[] | undefined,
  makeId: () => string = () => newId("block"),
): ContentBlock[] | undefined {
  if (blocks === undefined) return undefined;
  if (hasRichBlocks(blocks)) return [...blocks];
  if (plainFromBlocks(blocks, "") === plain) return [...blocks];
  return plain.split("\n\n").map(
    (text, index): ContentBlock => ({
      id: blocks[index]?.id ?? makeId(),
      kind: "text",
      text,
    }),
  );
}
