import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// O navegador carrega o trabalhador do pdf.js de public/. O pdf.js recusa um trabalhador de outra versão, e o erro só
// apareceria na tela de quem envia um PDF: aqui ele aparece ao atualizar o pacote sem copiar o arquivo de novo.
test("o trabalhador do pdf.js em public/ é o do pacote instalado", async () => {
  const [served, packaged] = await Promise.all([
    readFile(new URL("../../public/pdf.worker.min.mjs", import.meta.url)),
    readFile(
      new URL(
        "../../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs",
        import.meta.url,
      ),
    ),
  ]);
  assert.ok(
    served.equals(packaged),
    "Copie node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs para public/pdf.worker.min.mjs.",
  );
});
