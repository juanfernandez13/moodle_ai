import { useEffect } from "react";

const KEY = "moodle-ia:endereco-do-moodle";

/**
 * O endereço do Moodle fica guardado neste navegador para a pessoa não digitar de novo. Só o endereço: usuário e
 * senha nunca são guardados. Navegador sem armazenamento (modo privado restrito) simplesmente não lembra.
 */
export function readSavedMoodleUrl(): string {
  try {
    return localStorage.getItem(KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}
export function saveMoodleUrl(url: string): void {
  try {
    if (url.trim()) localStorage.setItem(KEY, url.trim());
  } catch {
    // Sem armazenamento: nada a fazer.
  }
}

/**
 * Liga um campo de endereço ao que está guardado: ao abrir, o campo recebe o endereço guardado (ou, sem ele, o que o
 * servidor sugere), enquanto a pessoa não tiver digitado; e o endereço em que a entrada deu certo passa a ser o guardado.
 */
export function useSavedMoodleUrl(options: {
  edited: boolean;
  suggested: string | undefined;
  connected: string | undefined;
  setUrl: (url: string) => void;
}): void {
  const { edited, suggested, connected, setUrl } = options;
  // Lido depois de a página montar: o servidor não conhece o que este navegador guardou.
  useEffect(() => {
    if (edited) return;
    const saved = readSavedMoodleUrl() || suggested;
    if (saved) setUrl(saved);
  }, [edited, suggested, setUrl]);
  useEffect(() => {
    if (connected) saveMoodleUrl(connected);
  }, [connected]);
}
