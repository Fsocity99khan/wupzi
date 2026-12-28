import type { Db } from "./db.js";
import type { Deps } from "./lib.js";
import { addDays, addHours, id, istDay, now } from "./lib.js";
import { config } from "./config.js";

export const GB = 1024 ** 3;

export const monthKey = (shopId: string) => `${shopId}:month:${istDay(now()).slice(0, 7)}`;

export const DEFAULT_PLANS = [
  { _id: "starter", name: "Starter", monthlyPrice: 199, orderLimit: 100, storageLimit: 2 * GB, features: ["QR code", "Basic dashboard"], isActive: true },
  { _id: "standard", name: "Standard", monthlyPrice: 399, orderLimit: 500, storageLimit: 10 * GB, features: ["Order history", "Document management"], isActive: true },
  { _id: "premium", name: "Premium", monthlyPrice: 699, orderLimit: 2000, storageLimit: 25 * GB, features: ["Advanced reporting", "Priority support"], isActive: true },
];

export async function seedPlans(db: Db) {
  for (const p of DEFAULT_PLANS) if (!(await db.plans.findOne({ _id: p._id }))) await db.plans.insertOne({ ...p });
}

export async function subscribe(db: Db, shopId: string, planId: string, days = 30) {
  const sub = {
    _id: id(), shopId, planId, status: "active", paymentStatus: "pending",
    startDate: now(), endDate: addDays(now(), days), createdAt: now(),
  };
  await db.subscriptions.insertOne(sub);
  await db.shops.updateOne({ _id: shopId }, { $set: { subscriptionId: sub._id, updatedAt: now() } });
  return sub;
}

export async function usage(db: Db, shop: any) {
  const sub = shop.subscriptionId ? await db.subscriptions.findOne({ _id: shop.subscriptionId }) : null;
  let plan = sub ? await db.plans.findOne({ _id: sub.planId }) : null;
  let active = !!sub && sub.status === "active" && sub.endDate > now();
  if (config.freeMode) {
    // The storage cap stays, so one shop cannot run up the storage bill.
    plan = { _id: "free", name: "Free", monthlyPrice: 0, orderLimit: Number.MAX_SAFE_INTEGER, storageLimit: config.freeStorageGb * GB };
    active = true;
  }
  // A counter, not a count of orders, so deleting orders does not give quota back.
  const ordersThisMonth = (await db.counters.findOne({ _id: monthKey(shop._id) }))?.seq ?? 0;
  return { sub, plan, active, ordersThisMonth, storageUsed: shop.storageUsed || 0 };
}

/** Why a shop cannot take a new upload right now, or null if it can. */
export async function blockedReason(db: Db, shop: any, extraBytes = 0): Promise<string | null> {
  if (shop.status !== "active") return "This shop is not accepting uploads at the moment.";
  if (!shop.acceptingOrders) return "This shop has paused uploads. Please ask at the counter.";
  const u = await usage(db, shop);
  if (!u.active) return "This shop is not accepting uploads at the moment.";
  if (u.ordersThisMonth >= u.plan.orderLimit) return "This shop has reached its monthly order limit. Please ask at the counter.";
  if (u.storageUsed + extraBytes > u.plan.storageLimit) return "This shop's storage is full. Please ask at the counter.";
  if (config.storageCapGb) {
    const shops = await db.shops.find({}).toArray();
    const total = shops.reduce((n, s) => n + (s.storageUsed || 0), 0);
    if (total + extraBytes > config.storageCapGb * GB) return "Uploads are full right now. Please hand your files to the shop.";
  }
  return null;
}

/** Remove the stored file but keep the record, so history still lists it. */
export async function deleteDocument({ db, storage }: Deps, doc: any) {
  await storage.remove(doc.storageKey);
  // Claim the record first so two concurrent deletes cannot subtract the size twice.
  const r = await db.documents.updateOne({ _id: doc._id, deletedAt: null }, { $set: { deletedAt: now() } });
  if (r.matchedCount) await db.shops.updateOne({ _id: doc.shopId }, { $inc: { storageUsed: -doc.fileSize } });
}

export async function runRetention(deps: Deps) {
  const { db } = deps;
  const stale = await db.orders.find({ status: "draft", createdAt: { $lt: addHours(now(), -1) } }).toArray();
  for (const o of stale) {
    // One failing delete must not stop the rest of the clean-up.
    try {
    for (const d of await db.documents.find({ orderId: o._id, deletedAt: null }).toArray()) await deleteDocument(deps, d);
    await db.documents.deleteMany({ orderId: o._id });
    await db.orders.deleteOne({ _id: o._id });
    } catch (e) { console.error("retention draft", o._id, e); }
  }
  const expired = await db.documents.find({ deletedAt: null, expiresAt: { $lt: now() } }, { limit: 500 }).toArray();
  for (const d of expired) {
    try { await deleteDocument(deps, d); } catch (e) { console.error("retention", d._id, e); }
  }
  await db.sessions.deleteMany({ expiresAt: { $lt: now() } });
  await db.resets.deleteMany({ expiresAt: { $lt: now() } });
  return { drafts: stale.length, files: expired.length };
}

export const maxExpiry = () => addDays(now(), config.retentionMaxDays);

/** When the customer's timer deletes an order's files, or null while the shop has not opened any of them. */
export const viewDeadline = (order: any): Date | null =>
  order.firstViewedAt && order.deleteAfterMinutes ? new Date(order.firstViewedAt.getTime() + order.deleteAfterMinutes * 60_000) : null;

/** Starts the timer the first time the shop fetches a file. Later views do not restart it. */
export async function startDeleteTimer(db: Db, orderId: string) {
  const order = await db.orders.findOneAndUpdate(
    { _id: orderId, firstViewedAt: null }, { $set: { firstViewedAt: now() } }, { returnDocument: "after" });
  const deadline = order && viewDeadline(order);
  if (!deadline) return;
  for (const d of await db.documents.find({ orderId, deletedAt: null }).toArray())
    if (deadline < d.expiresAt) await db.documents.updateOne({ _id: d._id }, { $set: { expiresAt: deadline } });
}
