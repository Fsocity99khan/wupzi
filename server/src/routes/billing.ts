import { Router } from "express";
import { z } from "zod";
import type { AuthRequest, Deps } from "../lib.js";
import { addDays, fail, id, istDay, istStart, mobile, now, parse, requireAuth } from "../lib.js";

/** Invoices and revenue. Money is kept in paise, so totals never drift. Every query is scoped to the owner's shop. */
export function billingRoutes({ db }: Deps) {
  const r = Router();
  const owner = requireAuth(db, "owner");

  const invoiceInput = z.object({
    customerName: z.string().trim().min(2).max(60),
    customerMobile: z.union([mobile, z.literal("")]).default(""),
    orderId: z.string().max(64).optional(),
    items: z.array(z.object({
      description: z.string().trim().min(1).max(120),
      qty: z.number().int().min(1).max(10_000),
      rate: z.number().min(0).max(100_000), // rupees
    }).strict()).min(1).max(20),
    paid: z.boolean().default(true),
    method: z.enum(["cash", "upi", "card"]).default("cash"),
  }).strict();

  const myInvoice = async (req: AuthRequest) =>
    (await db.invoices.findOne({ _id: String(req.params.invoiceId), shopId: req.user.shopId })) ?? fail(404, "Invoice not found");

  r.get("/invoices", owner, async (req: AuthRequest, res) => {
    const q = parse(z.object({ page: z.coerce.number().int().min(1).default(1), orderId: z.string().max(64).optional() }), req.query);
    const filter = { shopId: req.user.shopId, ...(q.orderId ? { orderId: q.orderId } : {}) };
    const limit = 20;
    const [invoices, total] = await Promise.all([
      db.invoices.find(filter, { sort: { createdAt: -1 }, skip: (q.page - 1) * limit, limit }).toArray(),
      db.invoices.countDocuments(filter),
    ]);
    res.json({ invoices, pages: Math.max(1, Math.ceil(total / limit)) });
  });

  r.get("/invoices/:invoiceId", owner, async (req: AuthRequest, res) => {
    const shop = await db.shops.findOne({ _id: req.user.shopId });
    res.json({
      invoice: await myInvoice(req),
      shop: { shopName: shop.shopName, address: `${shop.address}, ${shop.city}, ${shop.state} ${shop.pincode}`, mobile: shop.mobile },
    });
  });

  r.post("/invoices", owner, async (req: AuthRequest, res) => {
    const v = parse(invoiceInput, req.body);
    const shopId = req.user.shopId;
    if (v.orderId) {
      if (!(await db.orders.findOne({ _id: v.orderId, shopId, status: { $ne: "draft" } }))) fail(404, "Order not found");
      // One invoice per order, so the same job is not counted twice.
      if (await db.invoices.findOne({ shopId, orderId: v.orderId })) fail(409, "This order already has an invoice");
    }
    const items = v.items.map((i) => ({ description: i.description, qty: i.qty, rate: Math.round(i.rate * 100) }));
    const counter = await db.counters.findOneAndUpdate(
      { _id: `${shopId}:invoice` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
    const at = now();
    const invoice = {
      _id: id(), shopId, number: `INV-${String(counter.seq).padStart(4, "0")}`, customerName: v.customerName, customerMobile: v.customerMobile,
      ...(v.orderId ? { orderId: v.orderId } : {}), items, total: items.reduce((n, i) => n + i.qty * i.rate, 0),
      paid: v.paid, method: v.method, paidAt: v.paid ? at : null, createdAt: at,
    };
    await db.invoices.insertOne(invoice);
    res.status(201).json({ invoice });
  });

  r.patch("/invoices/:invoiceId", owner, async (req: AuthRequest, res) => {
    const v = parse(z.object({ paid: z.boolean(), method: z.enum(["cash", "upi", "card"]).optional() }).strict(), req.body);
    const invoice = await myInvoice(req);
    await db.invoices.updateOne({ _id: invoice._id, shopId: req.user.shopId },
      { $set: { paid: v.paid, method: v.method ?? invoice.method, paidAt: v.paid ? invoice.paidAt ?? now() : null } });
    res.json({ ok: true });
  });

  r.delete("/invoices/:invoiceId", owner, async (req: AuthRequest, res) => {
    const invoice = await myInvoice(req);
    await db.invoices.deleteOne({ _id: invoice._id, shopId: req.user.shopId });
    res.json({ ok: true });
  });

  /** Money received: today, this month and the last seven days, plus what is still owed. */
  r.get("/revenue", owner, async (req: AuthRequest, res) => {
    const shopId = req.user.shopId;
    const today = istDay(now()), start = istStart(today);
    const monthStart = istStart(`${today.slice(0, 7)}-01`), weekStart = addDays(start, -6);
    const [received, unpaid] = await Promise.all([
      db.invoices.find({ shopId, paidAt: { $gte: monthStart < weekStart ? monthStart : weekStart } }).toArray(),
      db.invoices.find({ shopId, paid: false }).toArray(),
    ]);
    const sum = (list: any[]) => list.reduce((n, i) => n + i.total, 0);
    const days = Array.from({ length: 7 }, (_, k) => {
      const from = addDays(weekStart, k), to = addDays(from, 1);
      return { day: istDay(from), total: sum(received.filter((i) => i.paidAt >= from && i.paidAt < to)) };
    });
    res.json({
      today: sum(received.filter((i) => i.paidAt >= start)), month: sum(received.filter((i) => i.paidAt >= monthStart)),
      unpaid: sum(unpaid), days,
    });
  });

  return r;
}
