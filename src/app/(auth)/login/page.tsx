import { Suspense } from "react";
import { LoginForm } from "./login-form";

const BANNERS: Record<string, { text: string; style: string }> = {
  inactive: { text: "Your account is suspended or no longer exists. Contact an administrator.", style: "bg-amber-100 text-amber-900" },
  password: { text: "Your password was changed, so you've been signed out. Sign in again.", style: "bg-amber-100 text-amber-900" },
  reset: { text: "Password updated. Sign in with your new password.", style: "bg-green-100 text-green-900" },
};

async function LoginContent({ searchParams }: { searchParams: Promise<{ callbackUrl?: string; reason?: string }> }) {
  const { callbackUrl, reason } = await searchParams;
  // Only allow same-site relative redirects
  const safe = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : undefined;
  return (
    <div className="w-full max-w-sm space-y-3">
      {reason && BANNERS[reason] && (
        <p role="status" className={`rounded-lg p-3 text-sm ${BANNERS[reason].style}`}>{BANNERS[reason].text}</p>
      )}
      <LoginForm callbackUrl={safe} />
    </div>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; reason?: string }>;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-navy-950 px-4 text-white">
      <Suspense fallback={<div className="h-80 w-full max-w-sm rounded-2xl bg-navy-800" />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
