// Test double for MongoDB: implements only the operators the app uses.
import { COLLECTIONS, type Col, type Db } from "../src/db.js";

const eq = (a: any, b: any) =>
  b === null ? a === null || a === undefined : a instanceof Date && b instanceof Date ? +a === +b : a === b;

function matches(doc: any, filter: any): boolean {
  return Object.entries(filter).every(([k, c]: [string, any]) => {
    if (k === "$or") return c.some((f: any) => matches(doc, f));
    const v = doc[k];
    if (c === null || typeof c !== "object" || c instanceof Date) return eq(v, c);
    return Object.entries(c).every(([op, x]: [string, any]) => {
      switch (op) {
        case "$ne": return !eq(v, x);
        case "$gt": return v != null && v > x;
        case "$gte": return v != null && v >= x;
        case "$lt": return v != null && v < x;
        case "$regex": return typeof v === "string" && new RegExp(x, c.$options).test(v);
        case "$options": return true;
        default: throw new Error("memdb: unsupported operator " + op);
      }
    });
  });
}

function apply(doc: any, u: any) {
  for (const [op, fields] of Object.entries<any>(u)) {
    if (op === "$set") Object.assign(doc, fields);
    else if (op === "$inc") for (const [k, n] of Object.entries<number>(fields)) doc[k] = (doc[k] || 0) + n;
    else throw new Error("memdb: unsupported update " + op);
  }
}

function collection(): Col {
  let rows: any[] = [];
  const all = (f: any) => rows.filter((d) => matches(d, f));
  const upsert = (f: any, u: any) => { const d = { ...f }; apply(d, u); rows.push(d); return d; };
  return {
    async findOne(f) { const d = all(f)[0]; return d ? { ...d } : null; },
    find(f, o = {}) {
      return {
        async toArray() {
          let out = all(f);
          const [key, dir] = Object.entries(o.sort ?? {})[0] ?? [];
          if (key) out = [...out].sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * (dir as number));
          return out.slice(o.skip ?? 0, o.limit ? (o.skip ?? 0) + o.limit : undefined).map((d) => ({ ...d }));
        },
      };
    },
    async insertOne(d) {
      if (rows.some((r) => r._id === d._id)) throw new Error("duplicate _id");
      rows.push({ ...d });
    },
    async updateOne(f, u, o) {
      const d = all(f)[0];
      if (d) apply(d, u); else if (o?.upsert) upsert(f, u);
      return { matchedCount: d ? 1 : 0 };
    },
    async findOneAndUpdate(f, u, o) {
      let d = all(f)[0];
      if (d) apply(d, u); else if (o?.upsert) d = upsert(f, u);
      return d ? { ...d } : null;
    },
    async deleteOne(f) { const d = all(f)[0]; rows = rows.filter((r) => r !== d); },
    async deleteMany(f) { rows = rows.filter((r) => !matches(r, f)); },
    async countDocuments(f) { return all(f).length; },
  };
}

export const memoryDb = () => Object.fromEntries(COLLECTIONS.map((n) => [n, collection()])) as Db;
