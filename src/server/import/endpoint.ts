import { AI_PRESETS, type AiPreset } from "../../shared/ai-providers.ts";
import { checkBaseUrl } from "./base-url.ts";
import {
  ImportError,
  type ImportDependencies,
  type ImportProvider,
} from "./types.ts";

/** Para onde, com que chave e com que modelo uma chamada de IA vai. É a mesma conta para importar e para testar. */
export interface Endpoint {
  preset: AiPreset;
  apiKey: string;
  model: string;
  /** O endereço completo de chat/completions. */
  url: string;
}

const withoutEndSlash = (value: string) => value.trim().replace(/\/+$/, "");
/**
 * O endereço que a tela mandou, ou nada quando ela não mandou ou mandou o próprio endereço padrão da IA (a tela mostra
 * o padrão escrito no campo, para a pessoa poder mudar; sem mudança, vale como se nada tivesse sido digitado).
 */
function typedBaseUrl(
  typed: string | undefined,
  presetUrl: string | null,
): string | undefined {
  const value = typed?.trim();
  if (!value) return undefined;
  if (presetUrl !== null && withoutEndSlash(value) === withoutEndSlash(presetUrl))
    return undefined;
  return value;
}

export function resolveEndpoint(
  provider: Exclude<ImportProvider, "offline">,
  dependencies: Pick<ImportDependencies, "apiKey" | "model" | "baseUrl">,
): Endpoint {
  const preset = AI_PRESETS[provider];
  const apiKey = (
    dependencies.apiKey ??
    process.env[preset.keyVariable] ??
    ""
  ).trim();
  if (!apiKey)
    throw new ImportError(
      "provider_unconfigured",
      `Configure uma chave ${preset.label} nesta sessão ou ${preset.keyVariable} no servidor. Você também pode criar a disciplina manualmente.`,
    );
  // Mesma leitura do GET /api/import/providers: linha em branco no ambiente vale como "sem modelo".
  const environmentModel = process.env[preset.modelVariable]?.trim();
  const model =
    dependencies.model ?? (environmentModel || preset.defaultModel || "");
  if (!model)
    throw new ImportError("invalid_model", "Informe o modelo desta IA.");
  if (!/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,199}$/.test(model))
    throw new ImportError(
      "invalid_model",
      "Informe um identificador de modelo válido.",
    );
  // De onde vem o endereço, nesta ordem: o digitado na tela, o da IA conhecida, o do servidor (só a "Outra IA" tem).
  // O da tela passa pela conferência de endereço; o do servidor vale sem ela (quem o escreveu administra o servidor).
  const typedUrl = typedBaseUrl(dependencies.baseUrl, preset.baseUrl);
  let baseUrl: string;
  if (typedUrl !== undefined) {
    // A chave do servidor só vai para o endereço do servidor. Com um endereço digitado, a chave tem de vir da mesma
    // tela: sem isso, qualquer pessoa apontaria a chamada para um endereço dela e receberia a chave do servidor.
    if (!dependencies.apiKey?.trim())
      throw new ImportError(
        "invalid_base_url",
        "Com outro endereço, informe também a chave nesta aba.",
      );
    const checked = checkBaseUrl(typedUrl);
    if (!checked.ok) throw new ImportError("invalid_base_url", checked.message);
    baseUrl = checked.url;
  } else if (preset.baseUrl !== null) baseUrl = preset.baseUrl;
  else {
    const environmentUrl = preset.baseUrlVariable
      ? process.env[preset.baseUrlVariable]?.trim()
      : undefined;
    if (!environmentUrl)
      throw new ImportError(
        "invalid_base_url",
        "Informe o endereço da IA. Exemplo: https://openrouter.ai/api/v1",
      );
    baseUrl = environmentUrl;
  }
  return {
    preset,
    apiKey,
    model,
    url: `${baseUrl.replace(/\/+$/, "")}/chat/completions`,
  };
}
