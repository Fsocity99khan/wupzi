import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { AuthRequest, Deps, audit, fail, id, limiter, now, parse, requireAuth, sha256, token, SESSION_COOKIE } from "../lib.js";
import { subscribe, usage } from "../domain.js";

export function adminRoutes({ db }: Deps) {
  const r = Router();
  r.use(requireAuth(db, "admin"));

  // Change the admin ID (email) and password. This is the only admin route open with a temporary password.
  r.post("/account", limiter(10), async (req: AuthRequest, res) => {
    const v = parse(z.object({
      currentPassword: z.string().max(72),
      email: z.string().trim().toLowerCase().email(),
      newPassword: z.string().min(12, "Use at least 12 characters").max(72),
    }), req.body);
    if (!(await bcrypt.compare(v.currentPassword, req.user.passwordHash))) fail(400, "Current password is wrong");
    if (v.newPassword === v.currentPassword) fail(400, "Choose a different password");
    const taken = await db.users.findOne({ email: v.email });
    if (taken && taken._id !== req.user._id) fail(409, "Another account already uses this email");
    await db.users.updateOne({ _id: req.user._id }, {
      $set: { email: v.email, passwordHash: await bcrypt.hash(v.newPassword, 12), mustChangePassword: false, updatedAt: now() },
    });
    // Log out every other device
    await db.sessions.deleteMany({ userId: req.user._id, _id: { $ne: sha256(req.cookies[SESSION_COOKIE]) } });
    res.json({ ok: true });
  });

  r.use((req: AuthRequest, _res, next) => {
    if (req.user.mustChangePassword) fail(403, "Change your temporary password first");
    next();
  });

  // For shop owners who forgot their password: a temporary one, shown once to the admin.
  r.post("/shops/:shopId/reset-password", async (req: AuthRequest, res) => {
    const shop = (await db.shops.findOne({ _id: String(req.params.shopId) })) ?? fail(404, "Shop not found");
    const temporary = token().slice(0, 14);
    await db.users.updateOne({ _id: shop.ownerId }, { $set: { passwordHash: await bcrypt.hash(temporary, 12), mustChangePassword: true, updatedAt: now() } });
    await db.sessions.deleteMany({ userId: shop.ownerId });
    await audit(db, { shopId: shop._id, userId: req.user._id, action: "password_reset" });
    res.json({ email: (await db.users.findOne({ _id: shop.ownerId }))?.email, password: temporary });
  });

  r.get("/dashboard", async (_req, res) => {
    const [shops, orders, documents, subs, plans] = await Promise.all([
      db.shops.find({}).toArray(),
      db.orders.countDocuments({ status: { $ne: "draft" } }),
      db.documents.countDocuments({}),
      db.subscriptions.find({ status: "active", endDate: { $gt: now() } }).toArray(),
      db.plans.find({}).toArray(),
    ]);
    const price = new Map(plans.map((p) => [p._id, p.monthlyPrice]));
    // Only each shop's current subscription counts, and only once it has been paid.
    const current = new Set(shops.map((s) => s.subscriptionId));
    const live = subs.filter((s) => current.has(s._id));
    res.json({
      totalShops: shops.length,
      activeShops: shops.filter((s) => s.status === "active").length,
      suspendedShops: shops.filter((s) => s.status === "suspended").length,
      orders, documents,
      storage: shops.reduce((n, s) => n + (s.storageUsed || 0), 0),
      activeSubscriptions: live.length,
      mrr: live.filter((s) => s.paymentStatus === "paid").reduce((n, s) => n + (price.get(s.planId) ?? 0), 0),
    });
  });

  r.get("/shops", async (req, res) => {
    const q = String(req.query.search ?? "").toLowerCase();
    const all = await db.shops.find({}, { sort: { createdAt: -1 } }).toArray();
    const rows = all.filter((s) => !q || [s.shopName, s.city, s.email, s.mobile].some((x) => x.toLowerCase().includes(q)));
    res.json({
      shops: await Promise.all(rows.slice(0, 200).map(async (s) => {
        const owner = await db.users.findOne({ _id: s.ownerId });
        const u = await usage(db, s);
        return {
          id: s._id, shopName: s.shopName, city: s.city, status: s.status, mobile: s.mobile, email: s.email,
          ownerName: owner?.name, storageUsed: u.storageUsed, ordersThisMonth: u.ordersThisMonth,
          planId: u.plan?._id ?? null, subscriptionActive: u.active,
          paymentStatus: u.sub?.paymentStatus ?? null, endDate: u.sub?.endDate ?? null,
        };
      })),
    });
  });

  r.patch("/shops/:shopId/status", async (req: AuthRequest, res) => {
    const { status } = parse(z.object({ status: z.enum(["active", "suspended", "deactivated"]) }), req.body);
    const shop = (await db.shops.findOne({ _id: String(req.params.shopId) })) ?? fail(404, "Shop not found");
    await db.shops.updateOne({ _id: shop._id }, { $set: { status, updatedAt: now() } });
    // First approval starts a 30-day Starter period.
    if (status === "active" && !shop.subscriptionId) await subscribe(db, shop._id, "starter");
    await audit(db, { shopId: shop._id, userId: req.user._id, action: `shop_${status}` });
    res.json({ ok: true });
  });

  r.post("/shops/:shopId/subscription", async (req: AuthRequest, res) => {
    const v = parse(z.object({ planId: z.string(), days: z.number().int().min(1).max(365).default(30), amount: z.number().min(0), reference: z.string().max(100).default("") }), req.body);
    const shop = (await db.shops.findOne({ _id: String(req.params.shopId) })) ?? fail(404, "Shop not found");
    if (!(await db.plans.findOne({ _id: v.planId, isActive: true }))) fail(400, "Unknown plan");
    const sub = await subscribe(db, shop._id, v.planId, v.days);
    if (v.amount > 0) {
      await db.subscriptions.updateOne({ _id: sub._id }, { $set: { paymentStatus: "paid" } });
      await db.payments.insertOne({ _id: id(), shopId: shop._id, subscriptionId: sub._id, amount: v.amount, reference: v.reference, createdAt: now() });
    }
    await audit(db, { shopId: shop._id, userId: req.user._id, action: "subscription_changed" });
    res.json({ ok: true });
  });

  r.get("/subscriptions", async (_req, res) => {
    res.json({
      subscriptions: await db.subscriptions.find({}, { sort: { createdAt: -1 }, limit: 200 }).toArray(),
      payments: await db.payments.find({}, { sort: { createdAt: -1 }, limit: 200 }).toArray(),
    });
  });

  const plan = z.object({
    name: z.string().trim().min(2).max(40), monthlyPrice: z.number().min(0),
    orderLimit: z.number().int().positive(), storageLimit: z.number().int().positive(),
    features: z.array(z.string().max(80)).max(10).default([]), isActive: z.boolean().default(true),
  });
  r.get("/plans", async (_req, res) => { res.json({ plans: await db.plans.find({}, { sort: { monthlyPrice: 1 } }).toArray() }); });
  r.post("/plans", async (req, res) => {
    const p = { _id: id(), ...parse(plan, req.body) };
    await db.plans.insertOne(p);
    res.status(201).json({ plan: p });
  });
  r.patch("/plans/:planId", async (req, res) => {
    const v = parse(plan.partial(), req.body);
    // Ignore zod defaults for fields that were not sent.
    const sent = Object.fromEntries(Object.entries(v).filter(([k]) => k in req.body));
    const out = await db.plans.updateOne({ _id: String(req.params.planId) }, { $set: sent });
    if (!out.matchedCount) fail(404, "Plan not found");
    res.json({ ok: true });
  });

  r.get("/tickets", async (_req, res) => {
    const tickets = await db.tickets.find({}, { sort: { createdAt: -1 }, limit: 200 }).toArray();
    res.json({ tickets: await Promise.all(tickets.map(async (t) => ({ ...t, shopName: (await db.shops.findOne({ _id: t.shopId }))?.shopName }))) });
  });
  r.patch("/tickets/:ticketId", async (req, res) => {
    await db.tickets.updateOne({ _id: String(req.params.ticketId) }, { $set: { status: "resolved" } });
    res.json({ ok: true });
  });

  return r;
}
