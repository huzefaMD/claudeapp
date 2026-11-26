import { Suspense } from "react";
import { AppShell } from "@/components/ui/app-shell";
import { getStudent } from "@/lib/student";

const NAV = [
  { href: "/dashboard", label: "My courses" },
  { href: "/dashboard/announcements", label: "Announcements" },
  { href: "/dashboard/certificates", label: "Certificates" },
];

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await getStudent();
  return (
    <AppShell title="Student" name={user.name} nav={NAV}>
      {children}
    </AppShell>
  );
}

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-muted" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
