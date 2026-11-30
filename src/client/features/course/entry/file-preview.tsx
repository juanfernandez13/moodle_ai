"use client";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Minus,
  Plus,
  TriangleAlert,
} from "lucide-react";
import { Modal } from "../../../components/modal.tsx";
import { formatBytes } from "../../../download.ts";
import { loadPdf } from "../../../pdf.ts";
import { FormatIcon } from "./format-icon.tsx";

type View =
  | { kind: "loading" }
  /** Word: o texto e as figuras convertidos para uma página, num quadro sem scripts. */
  | { kind: "page"; html: string }
  | { kind: "text"; text: string }
  | { kind: "error" };

// Só o começo de um texto enorme: a janela é para conferir se é o arquivo certo, não para ler tudo.
const MAX_TEXT = 200_000;
// Cor do palco quando não dá para ler a do tema (o mesmo cinza claro de entry.css).
const FALLBACK_STAGE = "#e3e7e5";

/**
 * A folha do Word: o palco cinza (a cor do tema, lida da tela) com uma folha branca no meio, como uma página. A folha
 * é branca com texto escuro nos dois temas, é um documento. O quadro não tem scripts (sandbox), então isto é só estilo.
 */
function pageStyle(stage: string): string {
  return (
    `html{background:${stage}}` +
    "body{box-sizing:border-box;max-width:794px;margin:24px auto;padding:72px 80px;" +
    "background:#fff;color:#1d2a24;font:15px/1.65 'Segoe UI',system-ui,-apple-system,sans-serif;" +
    "overflow-wrap:anywhere;box-shadow:0 2px 14px rgba(0,0,0,.22)}" +
    "h1,h2,h3,h4,h5,h6{margin:1.4em 0 .5em;line-height:1.3;font-weight:700;color:#14231c}" +
    "h1{margin-top:0;font-size:1.75em;padding-bottom:.35em;border-bottom:1px solid #cfd8d3}" +
    "h2{font-size:1.4em}h3{font-size:1.2em}h4{font-size:1.05em}h5,h6{font-size:1em}" +
    "h1.doc-title{text-align:center;border-bottom:0;font-size:2em}" +
    "p.doc-subtitle{text-align:center;color:#51605a;font-size:1.15em}" +
    "p{margin:0 0 .85em}" +
    "ul,ol{margin:0 0 .85em;padding-left:1.7em}li{margin:.25em 0}li>p{margin-bottom:.25em}" +
    "a{color:#1f5fae}strong,b{font-weight:700}" +
    "blockquote{margin:1em 0;padding:.2em 0 .2em 1em;border-left:3px solid #b9c4be;color:#4a5750}" +
    "img{max-width:100%;height:auto}" +
    "table{border-collapse:collapse;width:100%;margin:1em 0}" +
    "td,th{border:1px solid #b2beb8;padding:6px 10px;vertical-align:top;text-align:left}" +
    "th,thead td{background:#eef2ef;font-weight:700}" +
    "td p,th p{margin:0 0 .4em}td p:last-child,th p:last-child{margin:0}" +
    "@media(max-width:640px){body{margin:0;padding:28px 18px;box-shadow:none}}"
  );
}

/** Nomes de estilo do Word (inglês e português) que o mammoth não conhece sozinho viram os títulos e a citação da página. */
const STYLE_MAP = [
  "p[style-name='Title'] => h1.doc-title:fresh",
  "p[style-name='Título'] => h1.doc-title:fresh",
  "p[style-name='Subtitle'] => p.doc-subtitle:fresh",
  "p[style-name='Subtítulo'] => p.doc-subtitle:fresh",
  "p[style-name='Título 1'] => h1:fresh",
  "p[style-name='Título 2'] => h2:fresh",
  "p[style-name='Título 3'] => h3:fresh",
  "p[style-name='Título 4'] => h4:fresh",
  "p[style-name='Quote'] => blockquote:fresh",
  "p[style-name='Citação'] => blockquote:fresh",
];

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/* --- PDF: uma página por vez, desenhada numa tela (canvas) com o pdf.js --- */
const ZOOM_STEP = 20;
const ZOOM_MIN = 50;
const ZOOM_MAX = 300;
// Teto de pontos da tela: com zoom alto e tela de alta densidade, passar disso trava o navegador.
const MAX_PIXELS = 16_000_000;

function PdfViewer({ file }: { file: File }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // O desenho anterior só termina de verdade depois de cancelado: o próximo espera por ele (a mesma tela não pode ter dois).
  const settled = useRef<Promise<void>>(Promise.resolve());
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  /** Em % do ajuste à largura: 100% é a página inteira na largura do palco. */
  const [zoom, setZoom] = useState(100);
  /** A largura útil do palco (sem o respiro das bordas): a página se ajusta a ela. */
  const [room, setRoom] = useState(0);
  const pages = doc?.numPages ?? 0;

  useEffect(() => {
    let alive = true;
    let task: PDFDocumentLoadingTask | undefined;
    void (async () => {
      try {
        const pdfjs = await loadPdf();
        const data = new Uint8Array(await file.arrayBuffer());
        if (!alive) return;
        task = pdfjs.getDocument({ data });
        const loaded = await task.promise;
        if (alive) setDoc(loaded);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
      // Destrói o leitor e o documento: o trabalhador e a memória do arquivo são liberados ao fechar.
      void task?.destroy();
    };
  }, [file]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const style = getComputedStyle(stage);
      const inner =
        stage.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      setRoom(Math.max(0, Math.floor(inner)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!doc || !canvas || room === 0) return;
    let cancelled = false;
    let task: { promise: Promise<unknown>; cancel: () => void } | undefined;
    const before = settled.current;
    void (async () => {
      try {
        await before;
        const current = await doc.getPage(page);
        if (cancelled) return;
        const natural = current.getViewport({ scale: 1 });
        const scale = (room / natural.width) * (zoom / 100);
        const view = current.getViewport({ scale });
        let density = window.devicePixelRatio || 1;
        const pixels = view.width * view.height * density * density;
        if (pixels > MAX_PIXELS) density *= Math.sqrt(MAX_PIXELS / pixels);
        const sharp = current.getViewport({ scale: scale * density });
        canvas.width = Math.floor(sharp.width);
        canvas.height = Math.floor(sharp.height);
        canvas.style.width = `${Math.floor(view.width)}px`;
        canvas.style.height = `${Math.floor(view.height)}px`;
        task = current.render({ canvas, viewport: sharp });
        settled.current = task.promise.then(
          () => undefined,
          () => undefined,
        );
        await task.promise;
      } catch (error) {
        if (error instanceof Error && error.name === "RenderingCancelledException") return;
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, zoom, room]);

  const go = (to: number) => setPage(Math.min(Math.max(1, to), Math.max(1, pages)));
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!doc) return;
    // Página ampliada, mais larga que a área: as setas rolam para os lados, como em qualquer leitor.
    const stage = stageRef.current;
    if (stage && stage.scrollWidth > stage.clientWidth + 1) return;
    if (event.key === "ArrowLeft" && page > 1) {
      event.preventDefault();
      go(page - 1);
    } else if (event.key === "ArrowRight" && page < pages) {
      event.preventDefault();
      go(page + 1);
    }
  };

  return (
    <div className="entry-pdf" onKeyDown={onKeyDown}>
      <div className="entry-pdf-bar">
        <div className="entry-pdf-group">
          <button
            type="button"
            className="entry-pdf-btn"
            aria-label="Página anterior"
            disabled={!doc || page <= 1}
            onClick={() => go(page - 1)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span className="entry-pdf-label" aria-live="polite">
            {doc ? `${page} / ${pages}` : "…"}
          </span>
          <button
            type="button"
            className="entry-pdf-btn"
            aria-label="Próxima página"
            disabled={!doc || page >= pages}
            onClick={() => go(page + 1)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="entry-pdf-group">
          <button
            type="button"
            className="entry-pdf-btn"
            aria-label="Diminuir"
            disabled={!doc || zoom <= ZOOM_MIN}
            onClick={() => setZoom((value) => Math.max(ZOOM_MIN, value - ZOOM_STEP))}
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <span className="entry-pdf-label">{zoom}%</span>
          <button
            type="button"
            className="entry-pdf-btn"
            aria-label="Aumentar"
            disabled={!doc || zoom >= ZOOM_MAX}
            onClick={() => setZoom((value) => Math.min(ZOOM_MAX, value + ZOOM_STEP))}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {/* O palco rola (a página pode passar da largura com zoom): quem usa o teclado chega nele com Tab. */}
      <div className="entry-pdf-stage" ref={stageRef} tabIndex={0} role="group" aria-label="Página do arquivo">
        {!doc && !failed && (
          <p className="entry-note" role="status">
            <LoaderCircle className="spinner" size={18} aria-hidden="true" />
            Abrindo o arquivo…
          </p>
        )}
        {failed && (
          <p className="entry-error" role="alert">
            <TriangleAlert size={16} aria-hidden="true" />
            Não deu para mostrar este arquivo aqui. Ele ainda pode ser enviado.
          </p>
        )}
        <canvas
          ref={canvasRef}
          className="entry-pdf-canvas"
          role="img"
          aria-label={`Página ${page} de ${pages} de ${file.name}`}
          hidden={!doc || failed}
        />
      </div>
    </div>
  );
}

/**
 * "Ver": mostra o arquivo escolhido sem sair da tela, para a pessoa conferir se é o certo antes de enviar.
 * Tudo acontece no navegador: o arquivo não é enviado a lugar nenhum para ser mostrado.
 * O PDF é desenhado numa tela pelo pdf.js. O Word vira uma página dentro de um quadro isolado (sandbox, sem scripts):
 * nada do documento roda na aplicação.
 */
export function FilePreview({
  file,
  returnFocus,
  onClose,
}: {
  file: File;
  returnFocus: HTMLElement | null;
  onClose: () => void;
}) {
  const extension = extensionOf(file.name);
  const isPdf = extension === "pdf";
  const [view, setView] = useState<View>({ kind: "loading" });
  const [stage, setStage] = useState(FALLBACK_STAGE);
  const bodyRef = useRef<HTMLDivElement>(null);

  // A cor do palco do tema, já resolvida, para pintar o fundo do quadro do Word (que não enxerga as variáveis da tela).
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const color = getComputedStyle(body).backgroundColor;
    if (/^[a-z0-9(),.\s%/-]+$/i.test(color) && color !== "rgba(0, 0, 0, 0)") setStage(color);
  }, []);

  useEffect(() => {
    if (isPdf) return;
    let alive = true;
    void (async () => {
      try {
        if (extension === "txt") {
          const text = await file.text();
          if (alive) setView({ kind: "text", text: text.slice(0, MAX_TEXT) });
        } else {
          const mammoth = await import("mammoth");
          const result = await mammoth.convertToHtml(
            { arrayBuffer: await file.arrayBuffer() },
            { styleMap: STYLE_MAP },
          );
          if (alive) setView({ kind: "page", html: result.value });
        }
      } catch {
        if (alive) setView({ kind: "error" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [file, extension, isPdf]);

  return (
    <Modal
      title={file.name}
      className="file-window"
      badge={<FormatIcon name={file.name} />}
      meta={<span className="file-window-size">{formatBytes(file.size)}</span>}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <div
        className="entry-preview"
        ref={bodyRef}
        data-kind={isPdf ? "pdf" : view.kind}
      >
        {isPdf && <PdfViewer file={file} />}
        {!isPdf && view.kind === "loading" && (
          <p className="entry-note" role="status">
            <LoaderCircle className="spinner" size={18} aria-hidden="true" />
            Abrindo o arquivo…
          </p>
        )}
        {!isPdf && view.kind === "error" && (
          <p className="entry-error" role="alert">
            <TriangleAlert size={16} aria-hidden="true" />
            Não deu para mostrar este arquivo aqui. Ele ainda pode ser enviado.
          </p>
        )}
        {view.kind === "page" && (
          <iframe
            className="entry-preview-frame"
            title={file.name}
            sandbox=""
            srcDoc={`<!doctype html><meta charset="utf-8"><style>${pageStyle(stage)}</style>${view.html}`}
          />
        )}
        {view.kind === "text" && (
          <pre className="entry-preview-text" tabIndex={0}>
            {view.text}
          </pre>
        )}
      </div>
    </Modal>
  );
}
