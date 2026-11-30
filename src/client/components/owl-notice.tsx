import type { ReactNode } from "react";
import { Check, TriangleAlert } from "lucide-react";

/**
 * O aviso na voz da coruja: a cabeça dela ao lado e o recado num balão. É o único jeito de a aplicação avisar
 * alguma coisa (um erro, algo que deu certo), nas três ferramentas. Quem usa põe o aviso dentro de uma região
 * role="alert" ou role="status": o balão em si não tem papel.
 */
export function OwlNotice({
  tone,
  children,
  onClose,
}: {
  /** error: algo não deu certo. done: deu certo. */
  tone: "error" | "done";
  children: ReactNode;
  onClose?: (() => void) | undefined;
}) {
  return (
    <div className="status-banner owl-notice" data-tone={tone}>
      <img
        className="owl-notice-face"
        src="/brand-owl-mark.svg"
        width={36}
        height={36}
        alt=""
        draggable={false}
      />
      {/* O desenho diz se deu certo ou não, além da cor da borda. */}
      {tone === "error" ? (
        <TriangleAlert className="owl-notice-sign" size={18} aria-hidden="true" />
      ) : (
        <Check className="owl-notice-sign" size={18} aria-hidden="true" />
      )}
      <span className="owl-notice-text preserve-text">{children}</span>
      {onClose && (
        <button
          type="button"
          className="text-button"
          aria-label="Fechar aviso"
          onClick={onClose}
        >
          Fechar
        </button>
      )}
    </div>
  );
}
