// Mesma mensagem que o armazenamento devolve quando outra aba salvou uma versão mais nova do curso.
export const BLOCKED_SAVE_STATE =
  "Não salvo: Outra aba alterou este projeto. Reabra a versão salva ou exporte sua cópia antes de continuar.";

/** Texto de status ao enfileirar um salvamento: curso bloqueado continua "Não salvo", nunca vira "Salvando…". */
export function queuedSaveState(blocked: boolean): string {
  return blocked ? BLOCKED_SAVE_STATE : "Salvando neste navegador…";
}
