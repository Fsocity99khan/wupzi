import { MongoClient } from "mongodb";

export type Doc = { _id: string; [k: string]: any };

/** The small subset of the MongoDB collection API the app uses. */
export interface Col {
  findOne(filter: any): Promise<any>;
  find(filter: any, opts?: { sort?: Record<string, 1 | -1>; skip?: number; limit?: number }): { toArray(): Promise<any[]> };
  insertOne(doc: any): Promise<unknown>;
  updateOne(filter: any, update: any, opts?: { upsert?: boolean }): Promise<{ matchedCount: number }>;
  findOneAndUpdate(filter: any, update: any, opts?: { upsert?: boolean; returnDocument?: "after" }): Promise<any>;
  deleteOne(filter: any): Promise<unknown>;
  deleteMany(filter: any): Promise<unknown>;
  countDocuments(filter: any): Promise<number>;
}

export const COLLECTIONS = [
  "users", "shops", "orders", "documents", "subscriptions", "plans",
  "activityLogs", "sessions", "resets", "counters", "payments", "tickets", "invoices",
] as const;

export type Db = Record<(typeof COLLECTIONS)[number], Col>;

export async function connectMongo(uri: string): Promise<Db> {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db();

  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("shops").createIndex({ slug: 1 }, { unique: true }),
    db.collection("orders").createIndex({ shopId: 1, orderNumber: 1 }, { unique: true, partialFilterExpression: { orderNumber: { $type: "string" } } }),
    db.collection("orders").createIndex({ shopId: 1, status: 1, submittedAt: -1 }),
    db.collection("orders").createIndex({ shopId: 1, customerName: 1 }),
    db.collection("documents").createIndex({ shopId: 1, orderId: 1 }),
    db.collection("documents").createIndex({ deletedAt: 1, expiresAt: 1 }),
    db.collection("subscriptions").createIndex({ shopId: 1, endDate: -1 }),
    db.collection("activityLogs").createIndex({ shopId: 1, orderId: 1, timestamp: -1 }),
    db.collection("invoices").createIndex({ shopId: 1, createdAt: -1 }),
    db.collection("invoices").createIndex({ shopId: 1, orderId: 1 }, { unique: true, partialFilterExpression: { orderId: { $type: "string" } } }),
    db.collection("invoices").createIndex({ shopId: 1, number: 1 }, { unique: true }),
  ]);

  return Object.fromEntries(COLLECTIONS.map((n) => [n, db.collection(n) as unknown as Col])) as Db;
}
