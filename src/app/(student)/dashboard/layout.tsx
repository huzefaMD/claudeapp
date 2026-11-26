import { Suspense } from "react";
import { AppShell } from "@/components/ui/app-shell";
import { getStudent } from "@/lib/student";

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await getStudent();
  return (
    <AppShell title="Student" name={user.name} nav={[{ href: "/dashboard", label: "My courses" }]}>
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
