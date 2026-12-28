import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { config } from "../config.js";
import { AuthRequest, Deps, SESSION_COOKIE, addDays, addHours, fail, id, limiter, mobile, now, parse, password, requireAuth, sha256, token } from "../lib.js";
import { subscribe } from "../domain.js";

const email = z.string().trim().toLowerCase().email();
const text = (max = 100) => z.string().trim().min(2).max(max);

const registration = z.object({
  ownerName: text(), shopName: text(), email, mobile, password, confirmPassword: z.string(),
  address: text(300), city: text(), state: text(), pincode: z.string().regex(/^\d{6}$/, "Enter a 6-digit PIN code"),
}).refine((v) => v.password === v.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });

export const publicUser = (u: any) => ({ id: u._id, name: u.name, email: u.email, role: u.role, shopId: u.shopId, mustChangePassword: !!u.mustChangePassword });

export const slugFor = (name: string) =>
  `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "shop"}-${token().slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;

export function authRoutes({ db, mail }: Deps) {
  const r = Router();

  async function startSession(res: Response, userId: string) {
    const raw = token();
    const expiresAt = addDays(now(), 7);
    await db.sessions.insertOne({ _id: sha256(raw), userId, expiresAt });
    res.cookie(SESSION_COOKIE, raw, { httpOnly: true, sameSite: "lax", secure: config.production, expires: expiresAt, path: "/" });
  }

  r.post("/register", limiter(10, 60), async (req, res) => {
    const v = parse(registration, req.body);
    if (await db.users.findOne({ email: v.email })) fail(409, "An account with this email already exists");
    const userId = id(), shopId = id(), t = now();
    const user = {
      _id: userId, name: v.ownerName, email: v.email, mobile: v.mobile,
      passwordHash: await bcrypt.hash(v.password, 12), role: "owner", shopId, isActive: true, createdAt: t, updatedAt: t,
    };
    await db.users.insertOne(user);
    await db.shops.insertOne({
      _id: shopId, ownerId: userId, shopName: v.shopName, slug: slugFor(v.shopName), logoKey: null,
      email: v.email, mobile: v.mobile, address: v.address, city: v.city, state: v.state, pincode: v.pincode,
      openingHours: "", welcomeMessage: "Upload your documents for printing.", showContact: true,
      status: "active", acceptingOrders: true, subscriptionId: null, storageUsed: 0, createdAt: t, updatedAt: t,
    });
    await subscribe(db, shopId, "starter"); // only matters if paid plans are turned on
    await startSession(res, userId);
    res.status(201).json({ user: publicUser(user) });
  });

  // Also limit guesses per account, so changing IP address does not give unlimited tries.
  const perAccount = rateLimit({
    windowMs: 15 * 60_000, limit: 30, skipSuccessfulRequests: true, standardHeaders: false, legacyHeaders: false,
    keyGenerator: (req) => String(req.body?.email ?? "").trim().toLowerCase().slice(0, 254),
    message: { error: "Too many attempts. Try again later." },
  });

  r.post("/login", limiter(10), perAccount, async (req, res) => {
    const v = parse(z.object({ email, password: z.string().max(72) }), req.body);
    const user = await db.users.findOne({ email: v.email });
    // Compare against a dummy hash for unknown emails so timing does not reveal accounts.
    const good = await bcrypt.compare(v.password, user?.passwordHash ?? "$2b$12$CwTycUXWue0Thq9StjUM0uJ8G0m5s9m6u0mYpQG0yqk0p3bq1Qx7e");
    if (!user || !good || !user.isActive) fail(401, "Wrong email or password");
    await startSession(res, user._id);
    res.json({ user: publicUser(user) });
  });

  r.post("/logout", async (req, res) => {
    const raw = req.cookies?.[SESSION_COOKIE];
    if (raw) await db.sessions.deleteOne({ _id: sha256(raw) });
    res.clearCookie(SESSION_COOKIE, { path: "/" }).json({ ok: true });
  });

  r.get("/me", requireAuth(db), (req: AuthRequest, res) => { res.json({ user: publicUser(req.user) }); });

  r.post("/change-password", limiter(10), requireAuth(db), async (req: AuthRequest, res) => {
    // The admin uses /admin/account, which asks for a longer password.
    if (req.user.role !== "owner") fail(403, "Not allowed");
    const v = parse(z.object({ currentPassword: z.string().max(72), newPassword: password }), req.body);
    if (!(await bcrypt.compare(v.currentPassword, req.user.passwordHash))) fail(400, "Current password is wrong");
    if (v.newPassword === v.currentPassword) fail(400, "Choose a different password");
    await db.users.updateOne({ _id: req.user._id },
      { $set: { passwordHash: await bcrypt.hash(v.newPassword, 12), mustChangePassword: false, updatedAt: now() } });
    // Log out every other device
    await db.sessions.deleteMany({ userId: req.user._id, _id: { $ne: sha256(req.cookies[SESSION_COOKIE]) } });
    res.json({ ok: true });
  });

  r.post("/forgot-password", limiter(5, 60), async (req, res) => {
    const v = parse(z.object({ email }), req.body);
    if (config.production && !config.smtpUrl) {
      return void res.json({ message: "Password reset by email is not set up. Please contact Wupzi support." });
    }
    const user = await db.users.findOne({ email: v.email });
    if (user) {
      const raw = token();
      await db.resets.insertOne({ _id: sha256(raw), userId: user._id, expiresAt: addHours(now(), 1) });
      mail(user.email, "Reset your Wupzi password", `Reset link (valid 1 hour):\n${config.appUrl}/reset-password?token=${raw}`)
        .catch((e) => console.error("mail", e));
    }
    res.json({ message: "If that email is registered, a reset link has been sent." });
  });

  r.post("/reset-password", limiter(10, 60), async (req, res) => {
    const v = parse(z.object({ token: z.string(), password }), req.body);
    const reset = await db.resets.findOne({ _id: sha256(v.token) });
    if (!reset || reset.expiresAt < now()) fail(400, "This reset link has expired");
    await db.users.updateOne({ _id: reset.userId }, { $set: { passwordHash: await bcrypt.hash(v.password, 12), mustChangePassword: false, updatedAt: now() } });
    await db.resets.deleteMany({ userId: reset.userId });
    await db.sessions.deleteMany({ userId: reset.userId });
    res.json({ message: "Password changed. Please log in." });
  });

  return r;
}
