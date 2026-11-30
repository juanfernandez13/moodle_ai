// PROTÓTIPO, descartável: "Três versões do fluxo inteiro, trocadas por ?variant=, na rota provisória /prototype."
// Não existe em produção (404) e não deve ir para o main: a versão escolhida é reescrita nas telas de verdade.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Prototype } from "./prototype.tsx";
import "./prototype.css";

export const metadata: Metadata = {
  title: "PROTÓTIPO — Moodle IA",
  robots: { index: false, follow: false },
};

export default async function PrototypePage({
  searchParams,
}: {
  searchParams: Promise<{
    variant?: string | string[];
    font?: string | string[];
  }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { variant, font } = await searchParams;
  return (
    <Prototype
      variant={typeof variant === "string" ? variant.toUpperCase() : ""}
      font={typeof font === "string" ? font.toLowerCase() : ""}
    />
  );
}
