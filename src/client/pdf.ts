/**
 * O leitor de PDF (pdf.js), carregado só quando alguém precisa dele: ler o texto de um PDF antes do envio e mostrar um
 * PDF na janela "Ver". O trabalhador (o arquivo que faz a leitura fora da tela) é servido de public/ e tem de ser da
 * mesma versão do pacote: tests/client/pdf-worker.test.ts confere.
 */
export async function loadPdf() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}
