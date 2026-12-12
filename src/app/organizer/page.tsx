import Link from "next/link";
import { getEnv } from "@/config/env";
import { requireRole } from "@/server/auth/current-user";
import { EVENT_STATUS_LABELS, formatEventDateTime } from "@/server/events/labels";
import { listEventsByOrganizer } from "@/server/events/repository";

export default async function OrganizerHomePage() {
  const organizer = await requireRole("organizer", "/organizer");
  const events = await listEventsByOrganizer(organizer.id);
  const timeZone = getEnv().APP_TIMEZONE;

  return (
    <main>
      <div className="page-heading">
        <h1>Meus eventos</h1>
        <Link href="/organizer/events/new" className="button">
          Novo evento
        </Link>
      </div>
      {events.length === 0 ? (
        <p className="empty-state">Nenhum evento criado</p>
      ) : (
        <table className="event-list">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">Data e hora</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="visually-hidden">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id}>
                <td>{event.name}</td>
                <td>{formatEventDateTime(event.startsAt, timeZone)}</td>
                <td>{EVENT_STATUS_LABELS[event.status]}</td>
                <td>
                  <Link href={`/organizer/events/${event.id}`}>Gerenciar</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
