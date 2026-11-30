import { useEffect } from "react";

const KEY = "moodle-ia:endereco-do-moodle";
const USER_KEY = "moodle-ia:usuario-do-moodle";

/**
 * O endereço do Moodle e o usuário ficam guardados neste navegador para a pessoa não digitar de novo. A senha nunca é
 * guardada. Navegador sem armazenamento (modo privado restrito) simplesmente não lembra.
 */
function read(key: string): string {
  try {
    return localStorage.getItem(key)?.trim() ?? "";
  } catch {
    return "";
  }
}
function save(key: string, value: string): void {
  try {
    if (value.trim()) localStorage.setItem(key, value.trim());
  } catch {
    // Sem armazenamento: nada a fazer.
  }
}

export function readSavedMoodleUrl(): string {
  return read(KEY);
}
export function saveMoodleUrl(url: string): void {
  save(KEY, url);
}
export function readSavedMoodleUser(): string {
  return read(USER_KEY);
}
export function saveMoodleUser(username: string): void {
  save(USER_KEY, username);
}

/**
 * Liga os campos de entrada ao que está guardado: ao abrir, o endereço recebe o guardado (ou, sem ele, o que o
 * servidor sugere), enquanto a pessoa não tiver digitado, e o usuário recebe o guardado se o campo estiver vazio.
 * Quando a entrada dá certo, o endereço e o usuário usados passam a ser os guardados.
 */
export function useSavedMoodleUrl(options: {
  edited: boolean;
  suggested: string | undefined;
  connected: string | undefined;
  setUrl: (url: string) => void;
  username?: string;
  setUsername?: (username: string) => void;
}): void {
  const { edited, suggested, connected, setUrl, username, setUsername } = options;
  // Lido depois de a página montar: o servidor não conhece o que este navegador guardou.
  useEffect(() => {
    if (edited) return;
    const saved = readSavedMoodleUrl() || suggested;
    if (saved) setUrl(saved);
  }, [edited, suggested, setUrl]);
  useEffect(() => {
    if (!setUsername) return;
    const saved = readSavedMoodleUser();
    if (saved) setUsername(saved);
    // Só ao montar: depois disso, o campo é da pessoa.
  }, [setUsername]);
  useEffect(() => {
    if (!connected) return;
    saveMoodleUrl(connected);
    if (username) saveMoodleUser(username);
  }, [connected, username]);
}
