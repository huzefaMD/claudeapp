import { Suspense } from "react";
import { AppShell } from "@/components/ui/app-shell";
import { getTrainer } from "@/lib/trainer";

const NAV = [
  { href: "/trainer", label: "Overview" },
  { href: "/trainer/batches", label: "Batches" },
  { href: "/trainer/reviews", label: "Project reviews" },
  { href: "/trainer/assignments", label: "Assignments" },
  { href: "/trainer/announcements", label: "Announcements" },
];

async function Shell({ children }: { children: React.ReactNode }) {
  const user = await getTrainer();
  return <AppShell title="Trainer" name={user.name} nav={NAV}>{children}</AppShell>;
}

export default function TrainerLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-muted" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
