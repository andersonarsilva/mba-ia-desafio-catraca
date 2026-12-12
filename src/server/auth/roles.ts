import type { UserRole } from "@prisma/client";

export const ROLE_HOME: Record<UserRole, string> = {
  participant: "/",
  organizer: "/organizer",
};
