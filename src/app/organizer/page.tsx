import { requireRole } from "@/server/auth/current-user";

export default async function OrganizerHomePage() {
  await requireRole("organizer", "/organizer");

  return (
    <main>
      <h1>Meus eventos</h1>
      <p className="empty-state">Nenhum evento criado</p>
    </main>
  );
}
