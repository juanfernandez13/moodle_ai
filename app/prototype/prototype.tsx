"use client";
// PROTÓTIPO, descartável. Versões do fluxo inteiro (Criar disciplina, Cadastrar alunos, Ajustar datas),
// trocadas por ?variant=A|B|C|D e pela barra flutuante; ?font= troca a fonte. Estado só em memória,
// dados de mentira, nada é enviado.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { TOOLS } from "./data.ts";
import type { Flow, ToolId } from "./data.ts";
import { VariantA } from "./variant-a.tsx";
import { VariantB } from "./variant-b.tsx";
import { VariantC } from "./variant-c.tsx";
import { VariantD } from "./variant-d.tsx";

const VARIANTS = [
  { key: "A", name: "Uma página por vez", font: "switzer" },
  { key: "B", name: "Fichário", font: "plex" },
  { key: "C", name: "Tudo numa página", font: "public" },
  // Switzer: escolha do usuário para a mistura (28/11/2026).
  { key: "D", name: "Mistura", font: "switzer" },
] as const;
type Key = (typeof VARIANTS)[number]["key"];

const FONTS = [
  { key: "switzer", name: "Switzer" },
  { key: "plex", name: "IBM Plex Sans" },
  { key: "public", name: "Public Sans" },
] as const;

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.matches("input, textarea, select") || target.isContentEditable)
  );
}

export function Prototype({
  variant,
  font,
}: {
  variant: string;
  font: string;
}) {
  const router = useRouter();
  const found = VARIANTS.findIndex((item) => item.key === variant);
  // Sem ?variant=, abre a mistura pedida pelo usuário.
  const position = found < 0 ? VARIANTS.length - 1 : found;
  const current = VARIANTS[position] ?? VARIANTS[0];
  const key: Key = current.key;
  // Sem ?font=, vale a fonte própria da versão.
  const fontPosition = Math.max(
    0,
    FONTS.findIndex((item) => item.key === (font || current.font)),
  );
  const activeFont = FONTS[fontPosition] ?? FONTS[0];

  const [toolId, setToolId] = useState<ToolId>("disciplina");
  const [index, setIndex] = useState(0);
  const toolPosition = Math.max(
    0,
    TOOLS.findIndex((item) => item.id === toolId),
  );
  const tool = TOOLS[toolPosition] ?? TOOLS[0];
  const step = tool?.steps[index] ?? tool?.steps[0];

  const cycle = useCallback(
    (offset: number) => {
      const next =
        VARIANTS[(position + offset + VARIANTS.length) % VARIANTS.length];
      if (!next) return;
      const keep = font ? `&font=${font}` : "";
      router.replace(`?variant=${next.key}${keep}`, { scroll: false });
    },
    [font, position, router],
  );
  const nextFont = useCallback(() => {
    const next = FONTS[(fontPosition + 1) % FONTS.length];
    if (next)
      router.replace(`?variant=${key}&font=${next.key}`, { scroll: false });
  }, [fontPosition, key, router]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (typing(event.target)) return;
      if (event.key === "ArrowLeft") cycle(-1);
      if (event.key === "ArrowRight") cycle(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cycle]);

  if (!tool || !step) return null;

  const flow: Flow = {
    tool,
    step,
    index,
    go: (id, to = 0) => {
      setToolId(id);
      setIndex(to);
    },
    // Depois do último passo de uma ferramenta, o fluxo segue para a próxima (disciplina, alunos, datas).
    next: () => {
      if (index < tool.steps.length - 1) return setIndex(index + 1);
      const following = TOOLS[(toolPosition + 1) % TOOLS.length];
      if (following) {
        setToolId(following.id);
        setIndex(0);
      }
    },
    back: () => setIndex(Math.max(0, index - 1)),
  };

  return (
    <div
      className={`application proto proto-${key.toLowerCase()}`}
      data-font={activeFont.key}
    >
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Public+Sans:wght@400;500;600&display=swap"
      />
      {key === "A" ? <VariantA flow={flow} /> : null}
      {key === "B" ? <VariantB flow={flow} /> : null}
      {key === "C" ? <VariantC flow={flow} /> : null}
      {key === "D" ? <VariantD flow={flow} /> : null}
      <div className="proto-switch" role="group" aria-label="Versões do protótipo">
        <button type="button" aria-label="Versão anterior" onClick={() => cycle(-1)}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span>
          <strong>
            {key} · {current.name}
          </strong>
          <small>
            {tool.goal} · passo {index + 1} de {tool.steps.length}
          </small>
        </span>
        <button type="button" aria-label="Próxima versão" onClick={() => cycle(1)}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button type="button" className="proto-font" onClick={nextFont}>
          Fonte: {activeFont.name}
        </button>
      </div>
    </div>
  );
}
