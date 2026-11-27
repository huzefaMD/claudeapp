import type { Role } from "@prisma/client";
import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface User {
    role: Role;
    pwv: number; // password version: ms timestamp of the last password change (0 = never)
  }
  interface Session {
    user: { id: string; role: Role; pwv: number; name?: string | null; email?: string | null };
  }
}
declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: Role;
    pwv: number;
  }
}
