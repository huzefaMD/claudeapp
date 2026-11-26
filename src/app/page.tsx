import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-navy-950 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <span className="text-xl font-bold tracking-tight">
          Huzef<span className="text-accent-cyan">AI</span>
        </span>
        <Link
          href="/login"
          className="rounded-lg bg-brand px-4 py-2 text-sm font-medium hover:bg-brand-600"
        >
          Sign in
        </Link>
      </header>
      <section className="mx-auto max-w-6xl px-6 py-24">
        <p className="mb-4 text-sm uppercase tracking-widest text-accent-cyan">
          Cloud · DevOps · AI
        </p>
        <h1 className="max-w-3xl text-5xl font-bold leading-tight">
          Learn by building real projects, reviewed by real trainers.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-white/70">
          HuzefAI is a student training platform for IT skills: structured
          courses, hands-on projects, assignments, and certificates.
        </p>
      </section>
    </main>
  );
}
