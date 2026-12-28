import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { config } from "./config.js";
import { z } from "zod";
import type { Db } from "./db.js";
import type { Mailer, Scanner, Storage } from "./services.js";

export interface Deps { db: Db; storage: Storage; scan: Scanner; mail: Mailer }

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const fail = (status: number, message: string): never => { throw new HttpError(status, message); };

export const id = () => randomUUID();
export const token = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const now = () => new Date();
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
export const addHours = (d: Date, n: number) => new Date(d.getTime() + n * 3_600_000);
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** YYYY-MM-DD in Indian time. */
export const istDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const istStart = (day: string) => new Date(`${day}T00:00:00+05:30`);

export const parse = <T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> => {
  const r = schema.safeParse(data);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new HttpError(400, `${i.path.join(".") || "input"}: ${i.message}`);
  }
  return r.data;
};

export const mobile = z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");
export const password = z.string().min(8, "Use at least 8 characters").max(72);

export const clientIp = (req: Request) =>
  ipKeyGenerator(String((config.clientIpHeader && req.headers[config.clientIpHeader]) || req.ip || "unknown"));

export const limiter = (limit: number, minutes = 15) =>
  rateLimit({
    windowMs: minutes * 60_000, limit, standardHeaders: true, legacyHeaders: false,
    keyGenerator: clientIp,
    message: { error: "Too many attempts. Try again later." },
  });

export interface AuthRequest extends Request { user?: any }

export const SESSION_COOKIE = "wupzi_session";

export function requireAuth(db: Db, role?: "owner" | "admin") {
  return async (req: AuthRequest, _res: Response, next: NextFunction) => {
    const raw = req.cookies?.[SESSION_COOKIE];
    const session = typeof raw === "string" && (await db.sessions.findOne({ _id: sha256(raw) }));
    if (!session || session.expiresAt < now()) fail(401, "Please log in");
    const user = await db.users.findOne({ _id: session.userId });
    if (!user?.isActive) fail(401, "Please log in");
    if (role && user.role !== role) fail(403, "Not allowed");
    // A temporary password given by the admin opens nothing until the owner replaces it.
    if (role === "owner" && user.mustChangePassword) fail(403, "Change your temporary password first");
    req.user = user;
    next();
  };
}

export async function audit(db: Db, entry: { shopId: string; userId: string | null; action: string; orderId?: string; previousStatus?: string; newStatus?: string }) {
  await db.activityLogs.insertOne({ _id: id(), ...entry, timestamp: now() });
}
