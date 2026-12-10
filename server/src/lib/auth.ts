import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { dash } from "@better-auth/infra";
import { db } from "../db/index.js";
import * as schema from "../db/schema.js";
import { eq } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";

const isProd = process.env.NODE_ENV === "production";
const DEV_FALLBACK_SECRET = "local-dev-secret-change-me-in-production-32chars";
const authSecret = process.env.BETTER_AUTH_SECRET || DEV_FALLBACK_SECRET;

if (isProd && (!process.env.BETTER_AUTH_SECRET || authSecret === DEV_FALLBACK_SECRET)) {
  throw new Error("BETTER_AUTH_SECRET must be set to a secure random secret in production.");
}

const GUEST_JWT_ISSUER = "jamit:guest";
const GUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const jwtSecretKey = new TextEncoder().encode(authSecret);

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:8000",
  secret: authSecret,
  trustedOrigins: [
    ...(isProd ? [] : ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:8000"]),
    ...(process.env.FRONTEND_URL?.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean) ?? []),
    ...(process.env.CORS_ORIGINS?.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean) ?? []),
  ],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  plugins: process.env.BETTER_AUTH_API_KEY ? [dash()] : [],
  emailAndPassword: {
    enabled: true,
  },
  account: {
    storeStateStrategy: "cookie",
    accountLinking: {
      trustedProviders: ["google", "discord"],
      requireLocalEmailVerified: false,
    },
  },
  advanced: {
    defaultCookieAttributes: {
      sameSite: isProd ? "none" : "lax",
      secure: isProd,
      httpOnly: true,
    },
  },
  socialProviders: {
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          },
        }
      : {}),
    ...(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_SECRET
      ? {
          discord: {
            clientId: process.env.DISCORD_CLIENT_ID,
            clientSecret: process.env.DISCORD_SECRET,
            scope: ["identify", "email"],
            mapProfileToUser: (profile: any) => ({
              name: profile.global_name || profile.username,
              email: profile.email ?? `${profile.id}@discord.local`,
              image: profile.avatar
                ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
                : undefined,
            }),
          },
        }
      : {}),
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
});

export interface GuestUser {
  id: string;
  name: string;
  email: string;
  image: null;
  role: "guest";
  isGuest: true;
}

export async function signGuestToken(user: Pick<GuestUser, "id" | "name">): Promise<{
  token: string;
  user: GuestUser;
  expiresAt: string;
}> {
  const expiresAtDate = new Date(Date.now() + GUEST_TTL_MS);
  const guestUser: GuestUser = {
    id: user.id,
    name: user.name,
    email: "Browser-only session",
    image: null,
    role: "guest",
    isGuest: true,
  };
  const token = await new SignJWT({
    name: guestUser.name,
    role: "guest",
    typ: "guest",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(GUEST_JWT_ISSUER)
    .setSubject(guestUser.id)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAtDate.getTime() / 1000))
    .sign(jwtSecretKey);

  return { token, user: guestUser, expiresAt: expiresAtDate.toISOString() };
}

export async function verifyGuestToken(token: string): Promise<{
  user: GuestUser;
  session: { token: string; userId: string; expiresAt: Date };
} | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecretKey, {
      issuer: GUEST_JWT_ISSUER,
    });
    if (payload.typ !== "guest" || typeof payload.sub !== "string" || !payload.sub.startsWith("guest_")) {
      return null;
    }
    const name = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : "Guest";
    const expiresAt = typeof payload.exp === "number" ? new Date(payload.exp * 1000) : new Date(Date.now() + GUEST_TTL_MS);
    const user: GuestUser = {
      id: payload.sub,
      name,
      email: "Browser-only session",
      image: null,
      role: "guest",
      isGuest: true,
    };
    return { user, session: { token, userId: user.id, expiresAt } };
  } catch {
    return null;
  }
}

export async function getSessionFromToken(token: string) {
  if (!token) return null;

  const guestSession = await verifyGuestToken(token);
  if (guestSession) return guestSession;

  const [s] = await db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.token, token))
    .limit(1);
  if (s && s.expiresAt > new Date()) {
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, s.userId))
      .limit(1);
    if (user) return { user, session: s };
  }

  return null;
}

export async function getSessionFromRequest(headers: Headers) {
  const session = await auth.api.getSession({ headers });
  if (session) return session;

  const authHeader = headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const tokenSession = await getSessionFromToken(token);
    if (tokenSession) return tokenSession;
  }

  return null;
}
