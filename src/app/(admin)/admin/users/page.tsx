import Link from "next/link";
import type { Prisma, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { getAdmin } from "@/lib/admin";
import { ActionForm } from "@/components/ui/action-form";
import { dangerBtn, fieldClass, ghostBtn } from "@/components/ui/styles";
import { changeRole, createUser, resetPassword, setUserStatus } from "./actions";

const ROLES: Role[] = ["ADMIN", "TRAINER", "STUDENT"];

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ role?: string; q?: string }> }) {
  const me = await getAdmin();
  const { role, q } = await searchParams;
  const where: Prisma.UserWhereInput = {
    ...(ROLES.includes(role as Role) ? { role: role as Role } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const users = await db.user.findMany({ where, orderBy: [{ role: "asc" }, { name: "asc" }], take: 200 });

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Users</h1>

      <section className="rounded-xl border border-black/10 bg-surface p-5" aria-label="Create user">
        <h2 className="mb-3 font-semibold">Create user</h2>
        <ActionForm action={createUser} submitLabel="Create user" className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Name<input name="name" required maxLength={100} className={fieldClass} /></label>
          <label className="text-sm">Email<input name="email" type="email" required className={fieldClass} /></label>
          <label className="text-sm">Role
            <select name="role" defaultValue="STUDENT" className={fieldClass}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
          </label>
          <label className="text-sm">Temporary password (min 10)<input name="password" type="text" required minLength={10} autoComplete="off" className={fieldClass} /></label>
        </ActionForm>
      </section>

      <section className="space-y-3" aria-label="User list">
        <form className="flex flex-wrap gap-2 text-sm" action="/admin/users">
          <input name="q" defaultValue={q} placeholder="Search name or email" className={`${fieldClass} max-w-xs`} />
          <select name="role" defaultValue={role ?? ""} aria-label="Filter by role" className={`${fieldClass} max-w-40`}>
            <option value="">All roles</option>{ROLES.map((r) => <option key={r}>{r}</option>)}
          </select>
          <button className={ghostBtn}>Filter</button>
          {(role || q) && <Link href="/admin/users" className="self-center text-brand-600 hover:underline">Clear</Link>}
        </form>

        <ul className="space-y-3">
          {users.map((u) => (
            <li key={u.id} className="space-y-3 rounded-xl border border-black/10 bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{u.name} {u.id === me.id && <span className="text-xs text-foreground/70">(you)</span>}</p>
                  <p className="text-sm text-foreground/70">{u.email}</p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2.5 py-1">{u.role.toLowerCase()}</span>
                  <span className={`rounded-full px-2.5 py-1 ${u.status === "ACTIVE" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>{u.status.toLowerCase()}</span>
                </div>
              </div>
              {u.id !== me.id && (
                <div className="flex flex-wrap items-end gap-4">
                  <ActionForm
                    action={setUserStatus.bind(null, u.id, u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}
                    submitLabel={u.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                    buttonClassName={u.status === "ACTIVE" ? dangerBtn : ghostBtn}
                    confirmMessage={u.status === "ACTIVE" ? `Suspend ${u.name}?` : undefined}
                  />
                  <ActionForm action={changeRole.bind(null, u.id)} submitLabel="Set role" buttonClassName={ghostBtn} className="flex items-end gap-2">
                    <select name="role" defaultValue={u.role} aria-label={`Role for ${u.name}`} className={`${fieldClass} w-32`}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
                  </ActionForm>
                  <ActionForm action={resetPassword.bind(null, u.id)} submitLabel="Reset password" buttonClassName={ghostBtn} className="flex items-end gap-2">
                    <input name="password" type="text" minLength={10} required autoComplete="off" placeholder="New password" aria-label={`New password for ${u.name}`} className={`${fieldClass} w-44`} />
                  </ActionForm>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
