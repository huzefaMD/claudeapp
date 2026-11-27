import type { Role } from "@prisma/client";

type NavItem = { href: string; label: string };
const ACCOUNT: NavItem = { href: "/account", label: "Account" };

export const STUDENT_NAV: NavItem[] = [
  { href: "/dashboard", label: "My courses" },
  { href: "/dashboard/announcements", label: "Announcements" },
  { href: "/dashboard/certificates", label: "Certificates" },
  ACCOUNT,
];
export const TRAINER_NAV: NavItem[] = [
  { href: "/trainer", label: "Overview" },
  { href: "/trainer/batches", label: "Batches" },
  { href: "/trainer/reviews", label: "Project reviews" },
  { href: "/trainer/assignments", label: "Assignments" },
  { href: "/trainer/announcements", label: "Announcements" },
  ACCOUNT,
];
export const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/courses", label: "Courses" },
  { href: "/admin/batches", label: "Batches" },
  { href: "/admin/announcements", label: "Announcements" },
  { href: "/admin/certificates", label: "Certificates" },
  { href: "/admin/reports", label: "Reports" },
  ACCOUNT,
];

export const NAV_BY_ROLE: Record<Role, NavItem[]> = { STUDENT: STUDENT_NAV, TRAINER: TRAINER_NAV, ADMIN: ADMIN_NAV };
export const TITLE_BY_ROLE: Record<Role, string> = { STUDENT: "Student", TRAINER: "Trainer", ADMIN: "Admin" };
