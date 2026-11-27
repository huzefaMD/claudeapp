import { signOut } from "@/auth";

/**
 * Landing point when a signed-in session is no longer valid (account suspended/deleted, or the
 * password changed). Server components can't clear cookies, and a plain redirect to /login would
 * loop (the proxy bounces signed-in users away from /login), so end the session here first.
 */
export async function GET(req: Request) {
  const reason = new URL(req.url).searchParams.get("reason") === "password" ? "password" : "inactive";
  await signOut({ redirectTo: `/login?reason=${reason}` });
}
