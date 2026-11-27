import { Suspense } from "react";
import { ADMIN_NAV } from "@/lib/nav";
import { AppShell } from "@/components/ui/app-shell";
import { getAdmin } from "@/lib/admin";

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await getAdmin();
  return <AppShell title="Admin" name={user.name} nav={ADMIN_NAV}>{children}</AppShell>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-muted" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
