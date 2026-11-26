import Link from "next/link";
import { logoutAction } from "@/app/(auth)/login/actions";

export function AppShell({
  title,
  name,
  nav = [],
  children,
}: {
  title: string;
  name: string;
  nav?: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-navy-900 px-6 py-4 text-white">
        <div className="flex items-center gap-6">
          <span className="font-bold">Huzef<span className="text-accent-cyan">AI</span> · {title}</span>
          <nav aria-label="Main" className="flex gap-4 text-sm">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="text-white/70 hover:text-white">{n.label}</Link>
            ))}
          </nav>
        </div>
        <form action={logoutAction} className="flex items-center gap-4 text-sm">
          <span className="text-white/70">{name}</span>
          <button className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">Sign out</button>
        </form>
      </header>
      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
