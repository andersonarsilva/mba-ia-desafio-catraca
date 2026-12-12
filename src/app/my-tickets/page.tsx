import type { Metadata } from "next";
import { requireRole } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "Meus ingressos — Catraca" };

export default async function MyTicketsPage() {
  await requireRole("participant", "/my-tickets");

  return (
    <main>
      <h1>Meus ingressos</h1>
      <p className="empty-state">Você ainda não tem ingressos</p>
    </main>
  );
}
