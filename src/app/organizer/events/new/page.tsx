import type { Metadata } from "next";
import { requireRole } from "@/server/auth/current-user";
import { readFormFlash } from "@/server/auth/read-flash";
import { EventForm } from "@/app/organizer/_components/event-form";

export const metadata: Metadata = { title: "Novo evento — Catraca" };

export default async function NewEventPage() {
  await requireRole("organizer", "/organizer/events/new");
  const { errors, values } = await readFormFlash();

  return (
    <main>
      <h1>Novo evento</h1>
      <EventForm action="/api/organizer/events" submitLabel="Salvar" values={values} errors={errors} />
    </main>
  );
}
