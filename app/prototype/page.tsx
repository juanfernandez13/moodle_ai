// PROTÓTIPO, descartável: "Três versões do fluxo inteiro, trocadas por ?variant=, na rota provisória /prototype."
// Aberto também no site (pedido do usuário em 30/11/2026), só com dados de mentira e fora dos buscadores.
// A versão escolhida é reescrita nas telas de verdade.
import type { Metadata } from "next";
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
  const { variant, font } = await searchParams;
  return (
    <Prototype
      variant={typeof variant === "string" ? variant.toUpperCase() : ""}
      font={typeof font === "string" ? font.toLowerCase() : ""}
    />
  );
}
