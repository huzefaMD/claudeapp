import type { Role } from "@prisma/client";

export const HOME_BY_ROLE: Record<Role, string> = {
  ADMIN: "/admin",
  TRAINER: "/trainer",
  STUDENT: "/dashboard",
};

// Path prefix -> role allowed to see it
export const PROTECTED_PREFIXES: [string, Role][] = [
  ["/admin", "ADMIN"],
  ["/trainer", "TRAINER"],
  ["/dashboard", "STUDENT"],
];
