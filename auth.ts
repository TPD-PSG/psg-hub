import { clientIp } from "@/lib/clientIp";
import NextAuth, { CredentialsSignin } from "next-auth";
import { checkTwoStep } from "@/lib/twoStep";
import { needsTwoStep } from "@/lib/totpCore";

// Two-step sign-in (13 Dec 2026): the sign-in form asks for the app's code when it gets these back
class TwoStepNeeded extends CredentialsSignin { code = "two-step"; }
class TwoStepWrong extends CredentialsSignin { code = "two-step-wrong"; }
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, noteFail, resetRateLimit, tooManyFails } from "@/lib/rate-limit";
import { headers } from "next/headers";
import { appTokenFrom } from "@/lib/appAuthCore";
import { sessionForAppToken } from "@/lib/appAuth";
import { recordSignIn } from "@/lib/signIns";

const nextAuth = NextAuth({
  trustHost: true,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        code: { label: "Code", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const headersList = await headers();
        // The left-most X-Forwarded-For entry is whatever the client sent; Railway's proxy appends the real one last
        const ip = clientIp(headersList);
        const email = String(credentials.email).trim().toLowerCase();
        const byIp = checkRateLimit(`ip:${ip}`);
        // Wrong tries count per email from each address (13 Dec 2026, round 5 audit), so someone elsewhere can't
        // keep a person locked out; a looser cap per email across every address slows guessing from many
        const byEmail = checkRateLimit(`email:${email}:${ip}`);
        const anywhere = !tooManyFails(`login-email:${email}`, 60, 15 * 60_000);
        const allowed = byIp.allowed && byEmail.allowed && anywhere;
        const retryAfterMs = Math.max(byIp.retryAfterMs, byEmail.retryAfterMs);
        if (!allowed) {
          const minutes = Math.ceil(retryAfterMs / 60000);
          throw new Error(`Too many login attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
        }

        // Emails are matched whatever their capitals (phones often capitalise the first letter):
        // the address as saved, else in lower case (1 Dec 2026)
        const typed = String(credentials.email).trim();
        const user = (await prisma.user.findUnique({ where: { email: typed } })) ?? (typed !== email ? await prisma.user.findUnique({ where: { email } }) : null)
          ?? (await prisma.user.findMany({ where: { email: { contains: email.split("@")[1] ?? email } }, take: 200 })).find(u => u.email.toLowerCase() === email) ?? null;
        // An unknown email takes as long as a wrong password (13 Dec 2026, round 5 audit), so timing
        // doesn't tell anyone which emails have a login
        if (!user) { await compare(String(credentials.password), DUMMY_HASH); noteFail(`login-email:${email}`); return null; }
        const valid = await compare(String(credentials.password), user.passwordHash);
        // Sign-in activity (14 Dec 2026): good sign-ins and wrong tries on a real login, for My profile
        const ua = headersList.get("user-agent");
        if (!valid) { noteFail(`login-email:${email}`); await recordSignIn({ userId: user.id, kind: "web", ok: false, why: "wrong password", ip, userAgent: ua }); return null; }
        if (user.deactivatedAt) return null; // deactivated by an admin
        // Two-step on: the authenticator app's code (or a recovery code) as well
        if (user.totpOnAt && user.totpSecret) {
          const typedCode = String(credentials.code ?? "").trim();
          if (!typedCode) throw new TwoStepNeeded();
          if (!(await checkTwoStep(user, typedCode))) { noteFail(`login-email:${email}`); await recordSignIn({ userId: user.id, kind: "web", ok: false, why: "wrong two-step code", ip, userAgent: ua }); throw new TwoStepWrong(); }
        }
        await recordSignIn({ userId: user.id, kind: "web", ok: true, ip, userAgent: ua });

        resetRateLimit(`ip:${ip}`);
        resetRateLimit(`email:${email}:${ip}`);
        return { id: String(user.id), name: user.name, email: user.email, role: user.role, permissions: user.permissions, avatarUrl: user.avatarUrl ?? null, twoStepSetup: needsTwoStep(user.role) && !user.totpOnAt };
      },
    }),
  ],
  pages: { signIn: "/login" },
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        // authorize() above returns these extra fields alongside the standard ones
        const u = user as { role?: string; permissions?: string | null; avatarUrl?: string | null; twoStepSetup?: boolean };
        token.role = u.role;
        token.id = user.id;
        token.permissions = u.permissions ?? null;
        token.avatarUrl = u.avatarUrl ?? null;
        token.permissionsCheckedAt = Date.now();
        token.signedInAt = Date.now();
        token.twoStepSetup = !!u.twoStepSetup;
      }
      if (trigger === "update" && session) {
        if (session.avatarUrl !== undefined) token.avatarUrl = session.avatarUrl;
        // Never take role/permissions from the browser — re-read them from the database instead
        token.permissionsCheckedAt = 0;
      }
      // Re-fetch role + permissions from DB at most once every 5 minutes
      const FIVE_MIN = 5 * 60 * 1000;
      const checkedAt = (token.permissionsCheckedAt as number) ?? 0;
      // Staff still setting up two-step are re-read on every request, so the moment it's on they can
      // open the Hub (14 Dec 2026: the "go to the Hub" button sent people back to the set-up page)
      if (token.id && (Date.now() - checkedAt > FIVE_MIN || token.twoStepSetup)) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: Number(token.id) },
            select: { role: true, permissions: true, avatarUrl: true, deactivatedAt: true, sessionsFrom: true, totpOnAt: true },
          });
          // Deleted or deactivated since they signed in, or their password changed since (13 Dec 2026): end the session
          if (!dbUser || dbUser.deactivatedAt) return null;
          if (dbUser.sessionsFrom && ((token.signedInAt as number | undefined) ?? 0) < dbUser.sessionsFrom.getTime()) return null;
          if (dbUser) {
            token.role = dbUser.role;
            token.permissions = dbUser.permissions ?? null;
            token.avatarUrl = dbUser.avatarUrl ?? null;
            // Staff who haven't set up two-step yet can only open the set-up page (13 Dec 2026)
            token.twoStepSetup = needsTwoStep(dbUser.role) && !dbUser.totpOnAt;
          }
        } catch {}
        token.permissionsCheckedAt = Date.now();
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        const u = session.user as { role?: unknown; id?: unknown; permissions?: unknown; avatarUrl?: unknown; twoStepSetup?: unknown };
        u.role = token.role;
        u.id = token.id;
        u.permissions = token.permissions ?? null;
        u.avatarUrl = token.avatarUrl ?? null;
        u.twoStepSetup = !!token.twoStepSetup;
      }
      return session;
    },
  },
});

// A bcrypt hash of nothing in particular, cost 12 like real ones
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO7Q1k3rJjzLwW5r5mJfYxJ8yBqvQZ2.e";

export const { handlers, signIn, signOut } = nextAuth;

/**
 * Who's signed in. The website's sign-in cookie, or (PSG Hub / TWS Hub phone apps, 9 Dec 2026) the
 * phone's own token in an "Authorization: Bearer hubapp_…" header: the same session either way, so
 * every route's permission checks apply to the app unchanged. auth(handler) (the proxy) is passed
 * straight through; the proxy reads the app token itself.
 */
export const auth = ((...args: unknown[]) => {
  if (args.length) return (nextAuth.auth as (...a: unknown[]) => unknown)(...args);
  return (async () => {
    let header: string | null = null;
    try { header = (await headers()).get("authorization"); } catch { /* not in a request */ }
    const token = appTokenFrom(header);
    if (token) return (await sessionForAppToken(token))?.session ?? null;
    return nextAuth.auth();
  })();
}) as typeof nextAuth.auth;
