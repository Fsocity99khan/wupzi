import { Router, type Request } from "express";
import multer from "multer";
import { z } from "zod";
import { config } from "../config.js";
import { Deps, HttpError, audit, clientIp, fail, id, istDay, limiter, mobile, now, parse, sha256, token, addHours } from "../lib.js";
import { blockedReason, deleteDocument, maxExpiry, monthKey } from "../domain.js";
import { cleanName, inspectFile } from "../files.js";

export function publicRoutes(deps: Deps) {
  // In memory is enough: the app runs as a single instance.
  const uploading = new Set<string>(); // orders with an upload in progress
  const perIp = new Map<string, number>();
  const volume = new Map<string, { bytes: number; until: number }>();

  /** Lets one upload run per order, and only a few per network and in total. Returns the release function. */
  function uploadSlot(orderId: string, ip: string, bytes: number) {
    const t = Date.now();
    for (const [k, v] of volume) if (v.until < t) volume.delete(k);
    const used = volume.get(ip) ?? { bytes: 0, until: t + 15 * 60_000 };
    if (used.bytes + bytes > config.maxIpUploadMb * 1024 * 1024) fail(429, "Too much uploaded from this network. Try again later.");
    const mine = perIp.get(ip) ?? 0;
    if (uploading.has(orderId) || mine >= config.maxParallelUploadsPerIp || uploading.size >= config.maxParallelUploads)
      fail(503, "The server is busy. Please tap Submit again in a moment.");
    volume.set(ip, { bytes: used.bytes + bytes, until: used.until });
    uploading.add(orderId);
    perIp.set(ip, mine + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      uploading.delete(orderId);
      const n = (perIp.get(ip) ?? 1) - 1;
      if (n) perIp.set(ip, n); else perIp.delete(ip);
    };
  }

  const { db, storage, scan } = deps;
  const r = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxFileMb * 1024 * 1024, files: 1, fields: 0 },
    defParamCharset: "utf8",
  }).single("file");

  const shopBySlug = async (slug: unknown) =>
    (await db.shops.findOne({ slug: String(slug) })) ?? fail(404, "This QR code is not valid. Please ask at the counter.");

  /** Public order access needs the submission token, never just the order id. */
  async function tokenOrder(req: Request) {
    const t = req.get("x-submission-token");
    const order = await db.orders.findOne({ _id: String(req.params.orderId) });
    if (!t || !order || order.tokenHash !== sha256(t) || order.tokenExpiresAt < now()) fail(404, "Upload session not found or expired");
    return order;
  }
  const draftOrder = async (req: Request) => {
    const order = await tokenOrder(req);
    if (order.status !== "draft") fail(409, "This request has already been submitted");
    return order;
  };

  r.get("/shops/:slug", limiter(120), async (req, res) => {
    const s = await shopBySlug(req.params.slug);
    res.json({
      shop: {
        shopName: s.shopName, slug: s.slug, welcomeMessage: s.welcomeMessage, hasLogo: !!s.logoKey, language: s.language ?? "en",
        contact: s.showContact ? { mobile: s.mobile, address: `${s.address}, ${s.city} ${s.pincode}`, openingHours: s.openingHours } : null,
      },
      unavailable: await blockedReason(db, s),
      limits: { maxFileMb: config.maxFileMb, maxFiles: config.maxFilesPerOrder, retentionDays: config.retentionMaxDays, retentionHours: config.retentionAfterDoneHours },
    });
  });

  r.get("/shops/:slug/logo", limiter(120), async (req, res) => {
    const s = await shopBySlug(req.params.slug);
    if (!s.logoKey) fail(404, "No logo");
    res.type(s.logoMime).send(await storage.get(s.logoKey));
  });

  r.post("/shops/:slug/orders", limiter(config.uploadRateLimit), async (req, res) => {
    const v = parse(z.object({
      customerName: z.string().trim().min(2, "Enter your name").max(60),
      customerMobile: mobile.or(z.literal("")).default(""),
      consent: z.literal(true, { message: "Please accept the privacy notice" }),
    }), req.body);
    const shop = await shopBySlug(req.params.slug);
    const reason = await blockedReason(db, shop);
    if (reason) fail(403, reason);
    const orderId = id(), t = token(), at = now();
    await db.orders.insertOne({
      _id: orderId, shopId: shop._id, customerName: v.customerName, customerMobile: v.customerMobile,
      status: "draft", documentCount: 0, consentAt: at, tokenHash: sha256(t), tokenExpiresAt: addHours(at, 1),
      submittedAt: null, completedAt: null, createdAt: at, updatedAt: at,
    });
    res.status(201).json({ orderId, token: t });
  });

  r.post("/orders/:orderId/documents", limiter(config.uploadRateLimit * config.maxFilesPerOrder),
    async (req, res, next) => {
      const order = await draftOrder(req);
      const release = uploadSlot(order._id, clientIp(req), Number(req.headers["content-length"]) || config.maxFileMb * 1024 * 1024);
      Object.assign(req, { order, release, storing: false });
      // A dropped connection frees the slot, unless the file is already being stored.
      res.once("close", () => { if (!(req as any).storing) release(); });
      next();
    },
    (req, res, next) => upload(req, res, (err: any) => {
      if (!err) return next();
      next(new HttpError(413, err.code === "LIMIT_FILE_SIZE" ? `Each file must be under ${config.maxFileMb} MB` : "Upload failed"));
    }),
    async (req, res) => {
      (req as any).storing = true;
      try {
      const order = (req as any).order;
      const file = req.file ?? fail(400, "No file received");
      if ((await db.documents.countDocuments({ orderId: order._id, deletedAt: null })) >= config.maxFilesPerOrder)
        fail(400, `You can send up to ${config.maxFilesPerOrder} files at a time`);
      const shop = await db.shops.findOne({ _id: order.shopId });
      const reason = await blockedReason(db, shop, file.size);
      if (reason) fail(403, reason);

      const originalFileName = cleanName(file.originalname);
      const { mime, pageCount } = await inspectFile(originalFileName, file.mimetype, file.buffer);
      let clean: boolean;
      try { clean = await scan(file.buffer); }
      catch (e) { console.error("scan", e); throw new HttpError(503, "Could not check the file right now. Please retry."); }
      if (!clean) fail(422, "This file failed the virus check and was not uploaded");

      const docId = id();
      const storageKey = `${order.shopId}/${order._id}/${docId}`;
      await storage.put(storageKey, file.buffer, mime);
      await db.documents.insertOne({
        _id: docId, shopId: order.shopId, orderId: order._id, originalFileName, storedFileName: docId, storageKey,
        mimeType: mime, fileSize: file.size, pageCount, uploadStatus: "uploaded", createdAt: now(),
        expiresAt: maxExpiry(), deletedAt: null,
      });
      await db.shops.updateOne({ _id: order.shopId }, { $inc: { storageUsed: file.size } });
      res.status(201).json({ document: { id: docId, name: originalFileName, size: file.size, pageCount } });
      } finally { (req as any).release(); }
    });

  r.delete("/orders/:orderId/documents/:documentId", async (req, res) => {
    const order = await draftOrder(req);
    const doc = await db.documents.findOne({ _id: String(req.params.documentId), orderId: order._id, deletedAt: null });
    if (!doc) fail(404, "File not found");
    await deleteDocument(deps, doc);
    await db.documents.deleteOne({ _id: doc._id });
    res.json({ ok: true });
  });

  r.post("/orders/:orderId/submit", async (req, res) => {
    const order = await tokenOrder(req);
    const shop = await db.shops.findOne({ _id: order.shopId });
    const summary = (o: any) => ({
      orderNumber: o.orderNumber, customerName: o.customerName, shopName: shop.shopName,
      documentCount: o.documentCount, submittedAt: o.submittedAt, printOptions: o.printOptions, deleteAfterMinutes: o.deleteAfterMinutes,
    });
    // Retrying a submit whose response was lost returns the same confirmation.
    if (order.status !== "draft") return void res.json({ order: summary(order) });
    // A file arriving after submit would miss the order, and its delete timer.
    if (uploading.has(order._id)) fail(409, "A file is still uploading. Please wait and tap Submit again.");
    const v = parse(z.object({
      documentCount: z.number().int().positive(),
      copies: z.number().int().min(1, "Choose at least 1 copy").max(100, "You can ask for up to 100 copies").default(1),
      service: z.enum(["document", "mini", "idcard", "passport"]).default("document"),
      pieces: z.union([z.literal(6), z.literal(12), z.literal(18)]).optional(),
      paperSize: z.enum(["A4", "A3", "Legal"]).default("A4"),
      color: z.enum(["bw", "color"]).default("bw"),
      sides: z.enum(["single", "double"]).default("single"),
      instructions: z.string().trim().max(500, "Keep instructions under 500 characters").default(""),
      deleteAfterMinutes: z.union([z.literal(5), z.literal(10), z.literal(15)]).default(15),
      // Counted on the customer's phone, only to pre-fill the bill. The owner can change it.
      filePages: z.array(z.number().int().min(1).max(5000)).max(50).optional(),
    }), req.body);
    const { documentCount: expected, deleteAfterMinutes, ...printOptions } = v;
    const count = await db.documents.countDocuments({ orderId: order._id, deletedAt: null });
    if (count !== expected) fail(409, "Some files did not finish uploading. Please check the list and retry.");
    const reason = await blockedReason(db, shop);
    if (reason) fail(403, reason);

    const at = now(), day = istDay(at).replaceAll("-", "");
    const counter = await db.counters.findOneAndUpdate(
      { _id: `${shop._id}:${day}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
    const orderNumber = `WUP-${day}-${String(counter.seq).padStart(3, "0")}`;
    const claimed = await db.orders.findOneAndUpdate(
      { _id: order._id, status: "draft" },
      { $set: { status: "new", orderNumber, documentCount: count, printOptions, deleteAfterMinutes, submittedAt: at, updatedAt: at } },
      { returnDocument: "after" });
    if (!claimed) return void res.json({ order: summary(await db.orders.findOne({ _id: order._id })) });
    await db.counters.updateOne({ _id: monthKey(shop._id) }, { $inc: { seq: 1 } }, { upsert: true });
    await audit(db, { shopId: shop._id, userId: null, orderId: order._id, action: "submitted", newStatus: "new" });
    res.json({ order: summary(claimed) });
  });

  r.get("/orders/:orderId/status", limiter(120), async (req, res) => {
    const o = await tokenOrder(req);
    res.json({ orderNumber: o.orderNumber ?? null, status: o.status });
  });

  return r;
}
