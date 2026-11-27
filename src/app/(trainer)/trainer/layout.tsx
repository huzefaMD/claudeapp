import { Suspense } from "react";
import { TRAINER_NAV } from "@/lib/nav";
import { AppShell } from "@/components/ui/app-shell";
import { getTrainer } from "@/lib/trainer";

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await getTrainer();
  return <AppShell title="Trainer" name={user.name} nav={TRAINER_NAV}>{children}</AppShell>;
}

export default function TrainerLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-muted" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
