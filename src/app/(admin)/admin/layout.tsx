import { Suspense } from "react";
import { AppShell } from "@/components/ui/app-shell";
import { getAdmin } from "@/lib/admin";

const NAV = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/courses", label: "Courses" },
  { href: "/admin/batches", label: "Batches" },
  { href: "/admin/announcements", label: "Announcements" },
  { href: "/admin/certificates", label: "Certificates" },
  { href: "/admin/reports", label: "Reports" },
];

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await getAdmin();
  return <AppShell title="Admin" name={user.name} nav={NAV}>{children}</AppShell>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-muted" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
