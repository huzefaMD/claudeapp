import { Suspense } from "react";
import { LoginForm } from "./login-form";

async function LoginContent({ searchParams }: { searchParams: Promise<{ callbackUrl?: string; reason?: string }> }) {
  const { callbackUrl, reason } = await searchParams;
  // Only allow same-site relative redirects
  const safe = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : undefined;
  return (
    <div className="w-full max-w-sm space-y-3">
      {reason === "inactive" && (
        <p role="status" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
          Your account is suspended or no longer exists. Contact an administrator.
        </p>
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
