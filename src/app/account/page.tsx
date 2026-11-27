import { Suspense } from "react";
import { AppShell } from "@/components/ui/app-shell";
import { ActionForm } from "@/components/ui/action-form";
import { fieldClass } from "@/components/ui/styles";
import { requireRole } from "@/lib/guards";
import { NAV_BY_ROLE, TITLE_BY_ROLE } from "@/lib/nav";
import { changePassword, setEmailNotifications } from "./actions";

export const metadata = { title: "Account · HuzefAI" };

const card = "space-y-3 rounded-xl border border-black/10 bg-surface p-5";

async function Content() {
  const user = await requireRole("ADMIN", "TRAINER", "STUDENT");
  return (
    <AppShell title={TITLE_BY_ROLE[user.role]} name={user.name} nav={NAV_BY_ROLE[user.role]}>
      <div className="max-w-2xl space-y-6">
        <h1 className="text-2xl font-bold">Account</h1>

        <section className={card} aria-label="Profile">
          <h2 className="font-semibold">Profile</h2>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
            <dt className="text-foreground/70">Name</dt><dd>{user.name}</dd>
            <dt className="text-foreground/70">Email</dt><dd>{user.email}</dd>
            <dt className="text-foreground/70">Role</dt><dd>{user.role.toLowerCase()}</dd>
          </dl>
        </section>

        <section className={card} aria-label="Email notifications">
          <h2 className="font-semibold">Email notifications</h2>
          <p className="text-sm text-foreground/70">Get an email when something needs your attention (reviews, grades, announcements, certificates, new submissions). Everything also appears in the app.</p>
          <ActionForm action={setEmailNotifications} submitLabel="Save" resetOnSuccess={false}>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="enabled" defaultChecked={user.emailNotifications} className="h-4 w-4" />
              Email me my notifications
            </label>
          </ActionForm>
        </section>

        <section className={card} aria-label="Change password">
          <h2 className="font-semibold">Change password</h2>
          <p className="text-sm text-foreground/70">You&apos;ll be signed out everywhere and asked to sign in with the new password.</p>
          <ActionForm action={changePassword} submitLabel="Change password" className="grid max-w-sm gap-3">
            <label className="text-sm">Current password<input name="current" type="password" required autoComplete="current-password" className={fieldClass} /></label>
            <label className="text-sm">New password (min 10 characters)<input name="newPassword" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className={fieldClass} /></label>
            <label className="text-sm">Confirm new password<input name="confirm" type="password" required minLength={10} maxLength={128} autoComplete="new-password" className={fieldClass} /></label>
          </ActionForm>
        </section>
      </div>
    </AppShell>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-muted" />}>
      <Content />
    </Suspense>
  );
}
