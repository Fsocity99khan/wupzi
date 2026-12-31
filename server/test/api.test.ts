import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";

process.env.UPLOAD_RATE_LIMIT = "100";
process.env.FREE_MODE = "false";
const { config } = await import("../src/config.js");
const { createApp } = await import("../src/app.js");
const { localStorage } = await import("../src/services.js");
const { seedPlans, runRetention } = await import("../src/domain.js");
const { memoryDb } = await import("./memdb.js");

const db = memoryDb();
let dir: string, base: string, server: any, deps: any, lastMail = "", infected = false, scannerDown = false;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), "wupzi-"));
  deps = {
    db, storage: localStorage(dir),
    scan: async () => { if (scannerDown) throw new Error("down"); return !infected; },
    mail: async (_t: string, _s: string, body: string) => { lastMail = body; },
  };
  await seedPlans(db);
  server = createApp(deps).listen(0);
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(async () => { server.close(); await rm(dir, { recursive: true, force: true }); });

function client() {
  let cookie = "";
  return async (method: string, path: string, body?: any, headers: Record<string, string> = {}) => {
    const form = body instanceof FormData;
    const res = await fetch(base + path, {
      method,
      headers: { "x-requested-with": "wupzi", cookie, ...(body && !form ? { "content-type": "application/json" } : {}), ...headers },
      body: form ? body : body && JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const json = res.headers.get("content-type")?.includes("json") && !res.headers.get("content-disposition");
    return { status: res.status, body: json ? await res.json() : Buffer.from(await res.arrayBuffer()) as any };
  };
}
const registration = (n: string) => ({
  ownerName: "Owner " + n, shopName: "Shop " + n, email: `${n}@example.com`, mobile: "9876543210",
  password: "password123", confirmPassword: "password123", address: "1 MG Road", city: "Pune", state: "Maharashtra", pincode: "411001",
});
const fileForm = (name: string, data: Uint8Array | string, type: string) => {
  const f = new FormData();
  f.append("file", new Blob([data as any], { type }), name);
  return f;
};
const pdf = async () => { const d = await PDFDocument.create(); d.addPage(); d.addPage(); return d.save(); };

const a = client(), b = client(), admin = client(), anon = client();
let slugA: string, shopA: string, orderId: string, docId: string;

test("registration needs no approval, and admin permissions", async () => {
  assert.equal((await a("POST", "/auth/register", registration("a"))).status, 201);
  assert.equal((await b("POST", "/auth/register", registration("b"))).status, 201);
  assert.equal((await anon("POST", "/auth/register", registration("a"))).status, 409);
  const me = (await a("GET", "/shops/me")).body.shop;
  slugA = me.slug; shopA = me._id;
  assert.equal(me.status, "active");
  assert.equal((await a("GET", "/shops/qr")).status, 200);
  assert.equal((await a("GET", "/admin/shops")).status, 403);
  assert.equal((await anon("GET", "/orders")).status, 401);

  const bcrypt = (await import("bcryptjs")).default;
  await db.users.insertOne({ _id: "admin", email: "admin@example.com", role: "admin", isActive: true, passwordHash: await bcrypt.hash("adminpassword1", 4) });
  await admin("POST", "/auth/login", { email: "admin@example.com", password: "adminpassword1" });
  assert.equal((await admin("GET", "/admin/shops")).status, 200);
});

test("state-changing requests need the app header", async () => {
  assert.equal((await a("POST", "/auth/logout", {}, { "x-requested-with": "" })).status, 403);
});

test("QR code as image, PNG and PDF poster", async () => {
  assert.match((await a("GET", "/shops/qr")).body.url, new RegExp(slugA));
  assert.equal((await a("GET", "/shops/qr?format=png")).body.subarray(1, 4).toString(), "PNG");
  assert.equal((await a("GET", "/shops/qr?format=pdf")).body.subarray(0, 4).toString(), "%PDF");
});

test("upload validation, drafts stay hidden, submission", async () => {
  assert.equal((await anon("POST", `/public/shops/${slugA}/orders`, { customerName: "Ravi", consent: false })).status, 400);
  const made = await anon("POST", `/public/shops/${slugA}/orders`, { customerName: "Ravi Kumar", customerMobile: "9123456780", consent: true });
  assert.equal(made.status, 201);
  orderId = made.body.orderId;
  const h = { "x-submission-token": made.body.token };
  const up = (form: FormData, headers = h) => anon("POST", `/public/orders/${orderId}/documents`, form, headers);

  assert.equal((await up(fileForm("a.pdf", await pdf(), "application/pdf"), { "x-submission-token": "wrong" })).status, 404);
  assert.equal((await up(fileForm("virus.exe", "MZ....", "application/octet-stream"))).status, 415);
  assert.equal((await up(fileForm("fake.pdf", "MZ this is not a pdf", "application/pdf"))).status, 415);
  infected = true;
  assert.equal((await up(fileForm("a.pdf", await pdf(), "application/pdf"))).status, 422);
  infected = false; scannerDown = true;
  assert.equal((await up(fileForm("a.pdf", await pdf(), "application/pdf"))).status, 503);
  scannerDown = false;

  const ok = await up(fileForm("आधार.pdf", await pdf(), "application/pdf"));
  assert.equal(ok.status, 201);
  assert.equal(ok.body.document.pageCount, null); // PDFs are not parsed on the server
  assert.equal(ok.body.document.name, "आधार.pdf");
  docId = ok.body.document.id;

  assert.equal((await a("GET", "/orders")).body.total, 0, "draft must not be visible");
  assert.equal((await a("GET", `/documents/${docId}/download`)).status, 404);
  assert.equal((await anon("POST", `/public/orders/${orderId}/submit`, { documentCount: 2 }, h)).status, 409);
  const done = await anon("POST", `/public/orders/${orderId}/submit`, { documentCount: 1 }, h);
  assert.equal(done.status, 200);
  assert.match(done.body.order.orderNumber, /^WUP-\d{8}-001$/);
  const again = await anon("POST", `/public/orders/${orderId}/submit`, { documentCount: 1 }, h);
  assert.equal(again.body.order.orderNumber, done.body.order.orderNumber);
  assert.equal((await up(fileForm("late.pdf", await pdf(), "application/pdf"))).status, 409);
});

test("tenant isolation: shop B cannot reach shop A's data", async () => {
  assert.equal((await b("GET", "/orders")).body.total, 0);
  for (const [m, p, body] of [
    ["GET", `/orders/${orderId}`], ["PATCH", `/orders/${orderId}/status`, { status: "cancelled" }],
    ["DELETE", `/orders/${orderId}`], ["GET", `/documents/${docId}`], ["GET", `/documents/${docId}/download`],
    ["DELETE", `/documents/${docId}`],
  ] as const) assert.equal((await b(m, p, body)).status, 404, `${m} ${p}`);
  assert.equal((await b("PATCH", "/shops/me", { status: "active", shopName: "x" })).status, 400);
});

test("owner views, downloads, searches and completes", async () => {
  assert.equal((await a("GET", "/orders?search=ravi")).body.total, 1);
  assert.equal((await a("GET", "/orders?search=91234")).body.total, 1);
  assert.equal((await a("GET", "/orders?from=2000-01-01&to=2000-01-02")).body.total, 0);
  assert.equal((await a("GET", `/orders/${orderId}`)).body.order.status, "pending");
  assert.equal((await a("GET", `/documents/${docId}/download`)).body.subarray(0, 4).toString(), "%PDF");
  assert.equal((await a("PATCH", `/orders/${orderId}/status`, { status: "completed" })).status, 200);
  assert.equal((await a("PATCH", `/orders/${orderId}/status`, { status: "new" })).status, 409);
  const d = await db.documents.findOne({ _id: docId });
  assert.ok(d.expiresAt.getTime() <= Date.now() + 24 * 3600_000 + 1000);
  assert.equal((await a("GET", "/dashboard")).body.completed, 1);
});

test("retention deletes expired files and frees storage", async () => {
  await db.documents.updateOne({ _id: docId }, { $set: { expiresAt: new Date(0) } });
  await runRetention(deps);
  assert.equal((await a("GET", `/documents/${docId}/download`)).status, 410);
  assert.equal((await db.shops.findOne({ _id: shopA })).storageUsed, 0);
});

test("deleting an order does not give back monthly quota", async () => {
  assert.equal((await a("GET", "/dashboard")).body.ordersThisMonth, 1);
  assert.equal((await a("DELETE", `/orders/${orderId}`)).status, 200);
  assert.equal((await a("GET", "/dashboard")).body.ordersThisMonth, 1);
});

test("suspension and plan limits block new uploads", async () => {
  const start = () => anon("POST", `/public/shops/${slugA}/orders`, { customerName: "Sita", consent: true });
  await db.plans.updateOne({ _id: "starter" }, { $set: { orderLimit: 1 } });
  assert.equal((await start()).status, 403);
  await db.plans.updateOne({ _id: "starter" }, { $set: { orderLimit: 100 } });
  await admin("PATCH", `/admin/shops/${shopA}/status`, { status: "suspended" });
  assert.equal((await start()).status, 403);
  assert.equal((await admin("GET", "/admin/dashboard")).body.suspendedShops, 1);
});

test("free mode ignores expiry and order limits", async () => {
  await admin("PATCH", `/admin/shops/${shopA}/status`, { status: "active" });
  await db.subscriptions.updateOne({ shopId: shopA }, { $set: { endDate: new Date(0) } });
  const start = () => anon("POST", `/public/shops/${slugA}/orders`, { customerName: "Sita", consent: true });
  assert.equal((await start()).status, 403);
  config.freeMode = true;
  assert.equal((await start()).status, 201);
  config.freeMode = false;
});

test("password reset ends old sessions", async () => {
  await anon("POST", "/auth/forgot-password", { email: "a@example.com" });
  const token = lastMail.split("token=")[1];
  assert.equal((await anon("POST", "/auth/reset-password", { token, password: "newpassword123" })).status, 200);
  assert.equal((await a("GET", "/auth/me")).status, 401);
  assert.equal((await anon("POST", "/auth/reset-password", { token, password: "newpassword123" })).status, 400);
});

test("temporary admin password must be changed; admin can reset a shop password", async () => {
  await db.users.updateOne({ _id: "admin" }, { $set: { mustChangePassword: true } });
  assert.equal((await admin("GET", "/admin/shops")).status, 403);
  const change = (currentPassword: string, newPassword: string) =>
    admin("POST", "/admin/account", { currentPassword, newPassword, email: "me@example.com" });
  assert.equal((await change("wrong", "a-long-new-password")).status, 400);
  assert.equal((await change("adminpassword1", "short")).status, 400);
  assert.equal((await change("adminpassword1", "a-long-new-password")).status, 200);
  assert.equal((await admin("GET", "/admin/shops")).status, 200);
  assert.equal((await a("POST", "/admin/account", {})).status, 401);
  const reset = await admin("POST", `/admin/shops/${shopA}/reset-password`);
  assert.equal(reset.status, 200);
  assert.equal((await a("POST", "/auth/login", { email: reset.body.email, password: reset.body.password })).status, 200);
});

test("the total storage cap blocks uploads", async () => {
  const { blockedReason } = await import("../src/domain.js");
  const shop = await db.shops.findOne({ _id: shopA });
  config.storageCapGb = 1;
  config.freeMode = true;
  assert.match((await blockedReason(db, shop, 2 * 1024 ** 3 )) ?? "", /full/);
  config.storageCapGb = 0;
  config.freeMode = false;
});

test("print options are saved and the delete timer starts at the first view", async () => {
  // A fresh shop, so earlier tests' suspensions and limits do not apply.
  const a = client();
  assert.equal((await a("POST", "/auth/register", registration("timer"))).status, 201);
  const slug = (await a("GET", "/shops/me")).body.shop.slug;
  const order = (await anon("POST", `/public/shops/${slug}/orders`, { customerName: "Timer Test", consent: true })).body;
  const h = { "x-submission-token": order.token };
  const up = await anon("POST", `/public/orders/${order.orderId}/documents`, fileForm("t.pdf", await pdf(), "application/pdf"), h);
  const bad = await anon("POST", `/public/orders/${order.orderId}/submit`, { documentCount: 1, deleteAfterMinutes: 60 }, h);
  assert.equal(bad.status, 400);
  const sent = await anon("POST", `/public/orders/${order.orderId}/submit`,
    { documentCount: 1, service: "passport", pieces: 12, paperSize: "A3", copies: 3, color: "color", sides: "double", instructions: "Staple", deleteAfterMinutes: 5 }, h);
  assert.equal(sent.status, 200);

  const before = (await a("GET", `/orders/${order.orderId}`)).body.order;
  assert.deepEqual(before.printOptions, { service: "passport", pieces: 12, paperSize: "A3", copies: 3, color: "color", sides: "double", instructions: "Staple" });
  assert.equal(before.deleteAt, null); // opening the order does not start the timer

  const id = up.body.document.id;
  assert.equal((await a("GET", `/documents/${id}/download`)).status, 200);
  const first = (await a("GET", `/orders/${order.orderId}`)).body.order.deleteAt;
  assert.ok(Math.abs(Date.parse(first) - Date.now() - 5 * 60_000) < 5000);
  assert.equal((await a("GET", `/documents/${id}/download`)).status, 200);
  assert.equal((await a("GET", `/orders/${order.orderId}`)).body.order.deleteAt, first); // not restarted

  await a("PATCH", `/orders/${order.orderId}/status`, { status: "completed" });
  assert.equal((await db.documents.findOne({ _id: id }))!.expiresAt.toISOString(), first); // not extended

  await db.orders.updateOne({ _id: order.orderId }, { $set: { firstViewedAt: new Date(0) } });
  await db.documents.updateOne({ _id: id }, { $set: { expiresAt: new Date(0) } });
  assert.equal((await a("GET", `/documents/${id}/download`)).status, 410);
});

test("security: temporary passwords, crafted PDFs, parallel uploads and suspended shops", async () => {
  const owner = client();
  await owner("POST", "/auth/register", registration("sec"));
  const shop = (await owner("GET", "/shops/me")).body.shop;

  const reset = await admin("POST", `/admin/shops/${shop._id}/reset-password`);
  await owner("POST", "/auth/login", { email: "sec@example.com", password: reset.body.password });
  assert.equal((await owner("GET", "/orders")).status, 403);
  const changed = await owner("POST", "/auth/change-password", { currentPassword: reset.body.password, newPassword: "brand-new-pass" });
  assert.equal(changed.status, 200);
  assert.equal((await owner("GET", "/orders")).status, 200);

  const order = (await anon("POST", `/public/shops/${shop.slug}/orders`, { customerName: "Sec Test", consent: true })).body;
  const h = { "x-submission-token": order.token };
  const file = await pdf();
  const send = () => anon("POST", `/public/orders/${order.orderId}/documents`, fileForm("s.pdf", file, "application/pdf"), h);
  const both = await Promise.all([send(), send(), send(), send()]);
  assert.ok(both.some((r) => r.status === 503), "parallel uploads to one order are refused");
  const ok = both.find((r) => r.status === 201)!;
  assert.equal(ok.body.document.pageCount, null); // PDFs are not parsed on the server
  const count = await db.documents.countDocuments({ orderId: order.orderId });
  await anon("POST", `/public/orders/${order.orderId}/submit`, { documentCount: count }, h);

  await admin("PATCH", `/admin/shops/${shop._id}/status`, { status: "suspended" });
  assert.equal((await owner("GET", `/documents/${ok.body.document.id}/download`)).status, 403);

  const forged = await anon("GET", "/orders", undefined, { cookie: 'wupzi_session=j%3A%7B%22a%22%3A1%7D' });
  assert.equal(forged.status, 401);
});

test("invoices add up to revenue, stay private to the shop, and an order is billed once", async () => {
  const owner = client(), other = client();
  await owner("POST", "/auth/register", registration("bill"));
  await other("POST", "/auth/register", registration("bill2"));
  const line = { description: "Black and white print", qty: 3, rate: 2.5 };

  const paid = await owner("POST", "/invoices", { customerName: "Walk In", items: [line] });
  assert.equal(paid.status, 201);
  assert.equal(paid.body.invoice.total, 750);
  assert.equal(paid.body.invoice.number, "INV-0001");
  const due = await owner("POST", "/invoices", { customerName: "Later Pay", items: [{ ...line, qty: 1, rate: 10 }], paid: false });

  let rev = (await owner("GET", "/revenue")).body;
  assert.deepEqual([rev.today, rev.month, rev.unpaid, rev.days.length, rev.days[6].total], [750, 750, 1000, 7, 750]);
  await owner("PATCH", `/invoices/${due.body.invoice._id}`, { paid: true, method: "upi" });
  rev = (await owner("GET", "/revenue")).body;
  assert.deepEqual([rev.today, rev.unpaid], [1750, 0]);

  assert.equal((await other("GET", `/invoices/${paid.body.invoice._id}`)).status, 404);
  assert.equal((await other("DELETE", `/invoices/${paid.body.invoice._id}`)).status, 404);
  assert.equal((await other("GET", "/revenue")).body.month, 0);
  assert.equal((await other("POST", "/invoices", { customerName: "X Y", orderId, items: [line] })).status, 404);
  assert.equal((await owner("POST", "/invoices", { customerName: "X Y", items: [{ ...line, rate: -1 }] })).status, 400);
  assert.equal((await owner("POST", "/invoices", { customerName: "X Y", items: [line], shopId: "x" })).status, 400);

  const shop = await db.shops.findOne({ email: "bill@example.com" });
  await db.orders.insertOne({ _id: "bill-order", shopId: shop._id, status: "new" });
  const forOrder = { customerName: "Asha", orderId: "bill-order", items: [line] };
  assert.equal((await owner("POST", "/invoices", forOrder)).status, 201);
  assert.equal((await owner("POST", "/invoices", forOrder)).status, 409);
  assert.equal((await owner("PATCH", "/shops/me", { language: "hi" })).body.shop.language, "hi");
});

test("the price list is saved per shop, only for real services, and never shown to customers", async () => {
  const owner = client();
  await owner("POST", "/auth/register", registration("rates"));
  const prices = { "A4-bw-single": 2, "A4-bw-double": 3, "idcard-color": 20, "passport-12": 80 };
  const saved = await owner("PATCH", "/shops/me", { prices });
  assert.deepEqual(saved.body.shop.prices, prices);
  assert.equal((await owner("PATCH", "/shops/me", { prices: { "A5-bw-single": 2 } })).status, 400);
  assert.equal((await owner("PATCH", "/shops/me", { prices: { "A4-bw-single": -2 } })).status, 400);
  const open = await anon("GET", `/public/shops/${saved.body.shop.slug}`);
  assert.equal(JSON.stringify(open.body).includes("passport-12"), false);
});

test("the new order alert counts only this shop's unopened orders and reports the newest", async () => {
  const owner = client(), other = client();
  await owner("POST", "/auth/register", registration("alerts"));
  await other("POST", "/auth/register", registration("alerts2"));
  assert.deepEqual((await owner("GET", "/alerts")).body, { waiting: 0, latest: null });

  const shop = await db.shops.findOne({ email: "alerts@example.com" });
  const order = (n: number, status: string) => db.orders.insertOne({
    _id: `alert-${n}`, shopId: shop._id, status, orderNumber: `WUP-${n}`, customerName: `C${n}`, customerMobile: "9876543210", submittedAt: new Date(2026, 0, n),
  });
  await order(1, "new");
  await order(2, "new");
  await order(3, "pending");
  await order(4, "draft");

  const { body } = await owner("GET", "/alerts");
  assert.equal(body.waiting, 2);
  assert.deepEqual(body.latest, { id: "alert-2", orderNumber: "WUP-2", customerName: "C2", submittedAt: new Date(2026, 0, 2).toISOString() });
  assert.equal((await other("GET", "/alerts")).body.waiting, 0);
  assert.equal((await anon("GET", "/alerts")).status, 401);
});
