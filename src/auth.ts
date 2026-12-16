import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { z } from "zod";
import { pool } from "@/lib/db";
import { roles, type Role } from "@/lib/domain";
import type { DefaultSession } from "next-auth";
import { cookies, headers } from "next/headers";
import { localRoleCookie, localRole, localTestEnabled } from "@/lib/local-test";
declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & { id: string; role: Role; version: number };
  }
  interface User {
    role?: Role;
    version?: number;
  }
}
const credentialsSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
});
const dummyHash =
  "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: { type: "email" }, password: { type: "password" } },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const email = parsed.data.email.toLowerCase().trim();
        const lock = await pool.query(
          "SELECT blocked_until > now() AS blocked FROM login_attempts WHERE email=$1",
          [email],
        );
        if (lock.rows[0]?.blocked) return null;
        const result = await pool.query(
          "SELECT id,name,email,password_hash,role,active,session_version FROM app_users WHERE email=$1",
          [email],
        );
        const u = result.rows[0];
        const ok = await compare(
          parsed.data.password,
          u?.password_hash ?? dummyHash,
        );
        if (!u || !u.active || !ok) {
          await pool.query(
            "INSERT INTO login_attempts(email,failures,blocked_until) VALUES($1,1,NULL) ON CONFLICT(email) DO UPDATE SET failures=CASE WHEN login_attempts.updated_at < now()-interval '15 minutes' THEN 1 ELSE login_attempts.failures+1 END, blocked_until=CASE WHEN login_attempts.failures>=4 AND login_attempts.updated_at>=now()-interval '15 minutes' THEN now()+interval '15 minutes' ELSE NULL END,updated_at=now()",
            [email],
          );
          return null;
        }
        await pool.query("DELETE FROM login_attempts WHERE email=$1", [email]);
        await pool.query(
          "INSERT INTO audit_logs(actor,action,entity,record_id) VALUES($1::uuid,'login','user',($1::uuid)::text)",
          [u.id],
        );
        return {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role as Role,
          version: u.session_version,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.role = user.role;
        token.version = user.version;
      }
      return token;
    },
    session({ session, token }) {
      if (
        session.user &&
        typeof token.uid === "string" &&
        roles.includes(token.role as Role)
      ) {
        session.user.id = token.uid;
        session.user.role = token.role as Role;
        session.user.version = Number(token.version);
      }
      return session;
    },
  },
});
export async function currentUser(requestedRole?: Role) {
  if (localTestEnabled()) {
    const role = localRole(
      requestedRole ??
        (await headers()).get("x-reg-test-role") ??
        (await cookies()).get(localRoleCookie)?.value,
    );
    const result = await pool.query(
      "SELECT id,name,email,role FROM app_users WHERE role=$1 AND active ORDER BY (email=$2) DESC,created_at LIMIT 1",
      [role, role + "@reg.test"],
    );
    const u = result.rows[0];
    if (!u) return null;
    return {
      id: u.id as string,
      name: u.name as string,
      email: u.email as string,
      role: u.role as Role,
      localTestAccess: true,
    };
  }
  const session = await auth();
  if (!session?.user?.id) return null;
  const r = await pool.query(
    "SELECT id,name,email,role,session_version FROM app_users WHERE id=$1 AND active=true",
    [session.user.id],
  );
  const u = r.rows[0];
  if (!u || u.session_version !== session.user.version) return null;
  return {
    id: u.id as string,
    name: u.name as string,
    email: u.email as string,
    role: u.role as Role,
  };
}
