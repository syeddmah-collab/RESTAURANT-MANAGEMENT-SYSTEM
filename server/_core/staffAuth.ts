import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { parse as parseCookieHeader } from "cookie";
import type { Express, Request, Response } from "express";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "../db";
import { staffAccounts, staffSessions, type StaffSessionUser } from "../../drizzle/schema";

export const STAFF_COOKIE = "dastarkh_staff_session";
const SESSION_DAYS = 14;
const loginAttempts = new Map<string, { count: number; until: number }>();

export function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password: string, stored: string) {
  const [algorithm, salt, expectedHex] = stored.split("$");
  if (algorithm !== "scrypt" || !salt || !expectedHex) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

function cookieOptions(req: Request) {
  // Hosted Preview is HTTPS even though its internal upstream may be HTTP.
  const hosted = Boolean(process.env.MANUS_PROJECT_ID);
  return {
    httpOnly: true,
    secure: hosted,
    sameSite: hosted ? "none" as const : "lax" as const,
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function getStaffSession(req: Request): Promise<StaffSessionUser | null> {
  const token = parseCookieHeader(req.headers.cookie ?? "")[STAFF_COOKIE];
  if (!token) return null;
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select({ id: staffAccounts.id, branchId: staffAccounts.branchId, name: staffAccounts.name, email: staffAccounts.email, role: staffAccounts.role })
    .from(staffSessions)
    .innerJoin(staffAccounts, eq(staffSessions.staffId, staffAccounts.id))
    .where(and(eq(staffSessions.tokenHash, tokenHash(token)), gt(staffSessions.expiresAt, new Date()), eq(staffAccounts.isActive, true)))
    .limit(1);
  return result[0] ?? null;
}

export function registerStaffAuthRoutes(app: Express) {
  app.post("/api/staff/login", async (req: Request, res: Response) => {
    const ip = req.ip || "unknown";
    const now = Date.now();
    const attempts = loginAttempts.get(ip);
    if (attempts && attempts.until > now && attempts.count >= 8) {
      res.status(429).json({ error: "Too many attempts. Please wait a few minutes." });
      return;
    }
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!email || email.length > 180 || password.length < 1 || password.length > 200) {
      res.status(400).json({ error: "Enter a valid email and password." });
      return;
    }
    const db = await getDb();
    if (!db) {
      res.status(503).json({ error: "Staff login is unavailable while the database is offline." });
      return;
    }
    try {
      const rows = await db.select().from(staffAccounts).where(eq(staffAccounts.email, email)).limit(1);
      const account = rows[0];
      if (!account || !account.isActive || !verifyPassword(password, account.passwordHash)) {
        const current = attempts && attempts.until > now ? attempts : { count: 0, until: now + 15 * 60 * 1000 };
        current.count += 1;
        loginAttempts.set(ip, current);
        res.status(401).json({ error: "Email or password not recognized." });
        return;
      }
      loginAttempts.delete(ip);
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(now + SESSION_DAYS * 24 * 60 * 60 * 1000);
      await db.insert(staffSessions).values({ staffId: account.id, tokenHash: tokenHash(token), expiresAt });
      res.cookie(STAFF_COOKIE, token, cookieOptions(req));
      res.json({ staff: { id: account.id, branchId: account.branchId, name: account.name, email: account.email, role: account.role } });
    } catch (error) {
      console.error("Staff login failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "Unable to sign in right now." });
    }
  });

  app.get("/api/staff/session", async (req: Request, res: Response) => {
    try {
      const staff = await getStaffSession(req);
      if (!staff) {
        res.status(200).json({ staff: null });
        return;
      }
      res.json({ staff });
    } catch {
      res.status(200).json({ staff: null });
    }
  });

  app.post("/api/staff/logout", async (req: Request, res: Response) => {
    const token = parseCookieHeader(req.headers.cookie ?? "")[STAFF_COOKIE];
    try {
      const db = await getDb();
      if (token && db) await db.delete(staffSessions).where(eq(staffSessions.tokenHash, tokenHash(token)));
    } catch (error) {
      console.error("Staff logout cleanup failed", error instanceof Error ? error.message : "unknown error");
    }
    const options = cookieOptions(req);
    res.clearCookie(STAFF_COOKIE, { ...options, maxAge: undefined });
    res.json({ success: true });
  });
}
