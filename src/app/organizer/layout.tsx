import type { ReactNode } from "react";
import { currentRequestPath, requireRole } from "@/server/auth/current-user";

export default async function OrganizerLayout({ children }: Readonly<{ children: ReactNode }>) {
  await requireRole("organizer", await currentRequestPath("/organizer"));
  return children;
}
