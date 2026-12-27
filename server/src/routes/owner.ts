import { Router, type Response } from "express";
import multer from "multer";
import QRCode from "qrcode";
import PDFKit from "pdfkit";
import { z } from "zod";
import { config } from "../config.js";
import { AuthRequest, Deps, addDays, addHours, audit, escapeRegex, fail, id, istDay, istStart, mobile, now, parse, requireAuth } from "../lib.js";
import { deleteDocument, maxExpiry, usage } from "../domain.js";
import { inspectFile } from "../files.js";
import { slugFor } from "./auth.js";

export const STATUSES = ["new", "pending", "printing", "completed", "cancelled"] as const;
const TRANSITIONS: Record<string, string[]> = {
  new: ["pending", "printing", "completed", "cancelled"],
  pending: ["printing", "completed", "cancelled"],
  printing: ["pending", "completed", "cancelled"],
  completed: ["printing"],   // reprint
  cancelled: ["pending"],    // undo
};

/** Every query here is scoped by req.user.shopId, taken from the session, never from the request. */
export function ownerRoutes(deps: Deps) {
  const { db, storage } = deps;
  const r = Router();
  const owner = requireAuth(db, "owner");
  const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 * 1024, files: 1 } }).single("logo");

  const myShop = (req: AuthRequest) => db.shops.findOne({ _id: req.user.shopId });
  const shopView = async (shop: any) => {
    const u = await usage(db, shop);
    return {
      shop: { ...shop, hasLogo: !!shop.logoKey, logoKey: undefined, uploadUrl: `${config.appUrl}/s/${shop.slug}` },
      plan: u.plan, subscription: u.sub, subscriptionActive: u.active, ordersThisMonth: u.ordersThisMonth,
    };
  };

  r.get("/shops/me", owner, async (req: AuthRequest, res) => { res.json(await shopView(await myShop(req))); });

  const editable = z.object({
    shopName: z.string().trim().min(2).max(100), address: z.string().trim().min(2).max(300),
    city: z.string().trim().min(2).max(100), state: z.string().trim().min(2).max(100),
    pincode: z.string().regex(/^\d{6}$/), mobile, email: z.string().email(),
    openingHours: z.string().max(100), welcomeMessage: z.string().max(200),
    showContact: z.boolean(), acceptingOrders: z.boolean(),
  }).partial().strict();

  for (const path of ["/shops/me", "/shops/settings"]) {
    r.patch(path, owner, async (req: AuthRequest, res) => {
      const v = parse(editable, req.body);
      await db.shops.updateOne({ _id: req.user.shopId }, { $set: { ...v, updatedAt: now() } });
      res.json(await shopView(await myShop(req)));
    });
  }

  r.post("/shops/logo", owner, (req, res, next) => logoUpload(req, res, (e) => next(e ? Object.assign(new Error("Logo must be under 1 MB"), { status: 413 }) : undefined)),
    async (req: AuthRequest, res) => {
      const f = req.file ?? fail(400, "Choose an image");
      const { mime } = await inspectFile(f.originalname, f.mimetype, f.buffer);
      if (!mime.startsWith("image/")) fail(415, "Logo must be a JPG or PNG image");
      const key = `${req.user.shopId}/logo`;
      await storage.put(key, f.buffer, mime);
      await db.shops.updateOne({ _id: req.user.shopId }, { $set: { logoKey: key, logoMime: mime, updatedAt: now() } });
      res.json({ ok: true });
    });

  // ---- QR ----
  const qrPng = (url: string) => QRCode.toBuffer(url, { width: 900, margin: 2, errorCorrectionLevel: "M" });

  r.get("/shops/qr", owner, async (req: AuthRequest, res) => {
    const shop = await myShop(req);
    if (shop.status !== "active") fail(403, "Your QR code is not available while your shop is suspended");
    const url = `${config.appUrl}/s/${shop.slug}`;
    if (req.query.format === "png") return void res.attachment("wupzi-qr.png").send(await qrPng(url));
    if (req.query.format === "pdf") return void (await poster(res, shop.shopName, url));
    res.json({ url, image: await QRCode.toDataURL(url, { width: 600, margin: 2 }) });
  });

  async function poster(res: Response, shopName: string, url: string) {
    const png = await qrPng(url);
    const doc = new PDFKit({ size: "A4", margin: 50 });
    res.attachment("wupzi-poster.pdf");
    doc.pipe(res);
    const W = doc.page.width;
    doc.rect(0, 0, W, 150).fill("#1d4ed8");
    doc.fill("#ffffff").font("Helvetica-Bold").fontSize(48).text("Wupzi", 0, 40, { align: "center", width: W });
    doc.font("Helvetica").fontSize(16).text("Scan. Upload. Print.", 0, 100, { align: "center", width: W });
    // Built-in PDF fonts are Latin only.
    doc.fill("#0f172a").font("Helvetica-Bold").fontSize(26).text(shopName, 50, 185, { align: "center", width: W - 100, height: 60, ellipsis: true });
    doc.image(png, (W - 360) / 2, 260, { width: 360 });
    doc.fontSize(20).text("Scan to send your documents", 50, 645, { align: "center", width: W - 100 });
    doc.font("Helvetica").fontSize(12).fill("#475569").text("No app and no account needed", { align: "center", width: W - 100 });
    doc.moveDown().text(url, { align: "center", width: W - 100 });
    doc.end();
  }

  r.post("/shops/qr/regenerate", owner, async (req: AuthRequest, res) => {
    const shop = await myShop(req);
    const slug = slugFor(shop.shopName);
    await db.shops.updateOne({ _id: shop._id }, { $set: { slug, updatedAt: now() } });
    await audit(db, { shopId: shop._id, userId: req.user._id, action: "qr_regenerated" });
    res.json({ url: `${config.appUrl}/s/${slug}` });
  });

  // ---- Orders ----
  r.get("/dashboard", owner, async (req: AuthRequest, res) => {
    const shopId = req.user.shopId;
    const shop = await myShop(req);
    const count = (f: object) => db.orders.countDocuments({ shopId, ...f });
    const [today, fresh, pending, printing, completed, documents] = await Promise.all([
      count({ status: { $ne: "draft" }, submittedAt: { $gte: istStart(istDay(now())) } }),
      count({ status: "new" }), count({ status: "pending" }), count({ status: "printing" }), count({ status: "completed" }),
      db.documents.countDocuments({ shopId }),
    ]);
    res.json({ today, new: fresh, pending, printing, completed, documents, ...(await shopView(shop)) });
  });

  r.get("/orders", owner, async (req: AuthRequest, res) => {
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
    const q = parse(z.object({
      status: z.enum(STATUSES).optional(), search: z.string().trim().max(60).optional(),
      from: day, to: day, page: z.coerce.number().int().min(1).default(1),
    }), req.query);
    const filter: any = { shopId: req.user.shopId, status: q.status ?? { $ne: "draft" } };
    if (q.from || q.to) {
      filter.submittedAt = {};
      if (q.from) filter.submittedAt.$gte = istStart(q.from);
      if (q.to) filter.submittedAt.$lt = addDays(istStart(q.to), 1);
    }
    if (q.search) {
      const rx = { $regex: escapeRegex(q.search), $options: "i" };
      filter.$or = [{ customerName: rx }, { orderNumber: rx }, { customerMobile: rx }];
    }
    const limit = 20;
    const [orders, total] = await Promise.all([
      db.orders.find(filter, { sort: { submittedAt: -1 }, skip: (q.page - 1) * limit, limit }).toArray(),
      db.orders.countDocuments(filter),
    ]);
    res.json({ orders: orders.map(orderView), total, pages: Math.max(1, Math.ceil(total / limit)) });
  });

  const orderView = ({ tokenHash, tokenExpiresAt, ...o }: any) => o;
  const docView = ({ storageKey, storedFileName, ...d }: any) => d;

  const myOrder = async (req: AuthRequest) =>
    (await db.orders.findOne({ _id: String(req.params.orderId), shopId: req.user.shopId, status: { $ne: "draft" } })) ?? fail(404, "Order not found");

  r.get("/orders/:orderId", owner, async (req: AuthRequest, res) => {
    let order = await myOrder(req);
    if (order.status === "new") {
      // Opening an order moves it from New to Pending.
      const moved = await db.orders.findOneAndUpdate(
        { _id: order._id, status: "new" }, { $set: { status: "pending", updatedAt: now() } }, { returnDocument: "after" });
      if (moved) {
        order = moved;
        await audit(db, { shopId: order.shopId, userId: req.user._id, orderId: order._id, action: "status", previousStatus: "new", newStatus: "pending" });
      }
    }
    const documents = await db.documents.find({ orderId: order._id, shopId: req.user.shopId }, { sort: { createdAt: 1 } }).toArray();
    const activity = await db.activityLogs.find({ orderId: order._id, shopId: req.user.shopId }, { sort: { timestamp: 1 } }).toArray();
    res.json({ order: orderView(order), documents: documents.map(docView), activity });
  });

  r.patch("/orders/:orderId/status", owner, async (req: AuthRequest, res) => {
    const { status } = parse(z.object({ status: z.enum(STATUSES) }), req.body);
    const order = await myOrder(req);
    if (order.status !== status) {
      if (!TRANSITIONS[order.status]?.includes(status)) fail(409, `Cannot change ${order.status} to ${status}`);
      const done = status === "completed" || status === "cancelled";
      await db.orders.updateOne({ _id: order._id, shopId: req.user.shopId },
        { $set: { status, completedAt: status === "completed" ? now() : null, updatedAt: now() } });
      const expiresAt = done ? addHours(now(), config.retentionAfterDoneHours) : maxExpiry();
      for (const d of await db.documents.find({ orderId: order._id, deletedAt: null }).toArray()) {
        const hardLimit = addDays(d.createdAt, config.retentionMaxDays);
        await db.documents.updateOne({ _id: d._id }, { $set: { expiresAt: expiresAt < hardLimit ? expiresAt : hardLimit } });
      }
      await audit(db, { shopId: order.shopId, userId: req.user._id, orderId: order._id, action: "status", previousStatus: order.status, newStatus: status });
    }
    res.json({ ok: true, status });
  });

  r.delete("/orders/:orderId", owner, async (req: AuthRequest, res) => {
    const order = await myOrder(req);
    for (const d of await db.documents.find({ orderId: order._id, deletedAt: null }).toArray()) await deleteDocument(deps, d);
    await db.documents.deleteMany({ orderId: order._id, shopId: req.user.shopId });
    await db.orders.deleteOne({ _id: order._id, shopId: req.user.shopId });
    await audit(db, { shopId: order.shopId, userId: req.user._id, orderId: order._id, action: "order_deleted" });
    res.json({ ok: true });
  });

  // ---- Documents ----
  const myDoc = async (req: AuthRequest) => {
    const d = (await db.documents.findOne({ _id: String(req.params.documentId), shopId: req.user.shopId })) ?? fail(404, "Document not found");
    if (!(await db.orders.findOne({ _id: d.orderId, shopId: req.user.shopId, status: { $ne: "draft" } }))) fail(404, "Document not found");
    return d;
  };

  r.get("/documents/:documentId", owner, async (req: AuthRequest, res) => { res.json({ document: docView(await myDoc(req)) }); });

  r.get("/documents/:documentId/download", owner, async (req: AuthRequest, res) => {
    const d = await myDoc(req);
    if (d.deletedAt || d.expiresAt < now()) fail(410, "This file has been deleted");
    const data = await storage.get(d.storageKey);
    await audit(db, { shopId: d.shopId, userId: req.user._id, orderId: d.orderId, action: "document_accessed" });
    res.set("Cache-Control", "private, no-store").attachment(d.originalFileName).type(d.mimeType).send(data);
  });

  r.delete("/documents/:documentId", owner, async (req: AuthRequest, res) => {
    const d = await myDoc(req);
    if (!d.deletedAt) await deleteDocument(deps, d);
    await audit(db, { shopId: d.shopId, userId: req.user._id, orderId: d.orderId, action: "document_deleted" });
    res.json({ ok: true });
  });

  // ---- Customers, storage, support ----
  r.get("/customers", owner, async (req: AuthRequest, res) => {
    const orders = await db.orders.find({ shopId: req.user.shopId, status: { $ne: "draft" } }, { sort: { submittedAt: -1 }, limit: 2000 }).toArray();
    const map = new Map<string, any>();
    for (const o of orders) {
      const key = o.customerMobile || o.customerName.toLowerCase();
      const c = map.get(key) ?? { name: o.customerName, mobile: o.customerMobile, orders: 0, documents: 0, lastVisit: o.submittedAt };
      c.orders++; c.documents += o.documentCount;
      map.set(key, c);
    }
    res.json({ customers: [...map.values()] });
  });

  r.get("/storage", owner, async (req: AuthRequest, res) => {
    const shop = await myShop(req);
    const docs = await db.documents.find({ shopId: shop._id, deletedAt: null }, { sort: { createdAt: -1 }, limit: 200 }).toArray();
    const u = await usage(db, shop);
    res.json({
      used: shop.storageUsed || 0, limit: u.plan?.storageLimit ?? 0, documents: docs.map(docView),
      retention: { afterDoneHours: config.retentionAfterDoneHours, maxDays: config.retentionMaxDays },
    });
  });

  r.get("/plans", async (_req, res) => { res.json({ plans: await db.plans.find({ isActive: true }, { sort: { monthlyPrice: 1 } }).toArray() }); });

  r.get("/tickets", owner, async (req: AuthRequest, res) => {
    res.json({ tickets: await db.tickets.find({ shopId: req.user.shopId }, { sort: { createdAt: -1 } }).toArray() });
  });
  r.post("/tickets", owner, async (req: AuthRequest, res) => {
    const v = parse(z.object({ message: z.string().trim().min(5).max(1000) }), req.body);
    await db.tickets.insertOne({ _id: id(), shopId: req.user.shopId, message: v.message, status: "open", createdAt: now() });
    res.status(201).json({ ok: true });
  });

  return r;
}
