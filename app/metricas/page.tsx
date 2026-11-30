import type { Metadata } from "next";
import { MetricsWorkspace } from "../../src/client/features/metrics/MetricsWorkspace.tsx";

export const metadata: Metadata = { title: "Ver métricas — Moodle IA" };

export default function MetricsPage() {
  return <MetricsWorkspace />;
}
