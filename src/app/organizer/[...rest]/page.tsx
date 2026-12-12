import { notFound } from "next/navigation";
import { requireRole } from "@/server/auth/current-user";

/** Unknown organizer addresses must still pass the guard, so visitors are redirected instead of seeing a 404 [R13]. */
export default async function UnknownOrganizerPage({ params }: { params: Promise<{ rest: string[] }> }) {
  const { rest } = await params;
  await requireRole("organizer", `/organizer/${rest.map(encodeURIComponent).join("/")}`);
  notFound();
}
