import { importExtracted } from "../../../../src/server/import/index.ts";
import { BodyError, readJsonBody } from "../../../../src/shared/http.ts";
import { checkImportRequestPolicy } from "../../../../src/server/import/request-policy.ts";
import { EXTRACTED_REQUEST_BYTES } from "../../../../src/shared/import/request-size.ts";

export const runtime = "nodejs";
// A IA pode ser chamada até três vezes (a resposta e duas correções), cada uma com até 60 s.
export const maxDuration = 300;

/**
 * A importação com os documentos já lidos pelo navegador. Os arquivos em si não vêm: num site publicado, um pedido não
 * passa de poucos megabytes, e os arquivos de uma disciplina passam disso com facilidade.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const rejected = checkImportRequestPolicy(request, "json");
    if (rejected) return rejected;
    const input = await readJsonBody(request, EXTRACTED_REQUEST_BYTES);
    const result = await importExtracted(input, { signal: request.signal });
    return Response.json(result, {
      status: result.ok ? 200 : 422,
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    const problem =
      error instanceof BodyError
        ? {
            code: error.code,
            message:
              error.code === "request_too_large"
                ? "Os documentos juntos são grandes demais para um envio. Divida a importação."
                : error.message,
          }
        : {
            code: "import_request_failed",
            message:
              "Não foi possível ler a importação. Confira os arquivos e tente novamente.",
          };
    return Response.json(
      { ok: false, issues: [{ ...problem, path: "$", severity: "error" }] },
      {
        status: problem.code === "request_too_large" ? 413 : 400,
        headers: { "cache-control": "no-store" },
      },
    );
  }
}
