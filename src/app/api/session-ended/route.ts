import { signOut } from "@/auth";

/**
 * Landing point when a signed-in user is suspended or deleted. Server components can't clear
 * cookies, and a plain redirect to /login would loop (the proxy bounces signed-in users away
 * from /login), so end the session here and then show the login page.
 */
export async function GET() {
  await signOut({ redirectTo: "/login?reason=inactive" });
}
