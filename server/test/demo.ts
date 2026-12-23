// Demo server with no MongoDB: data is lost on exit. For trying the screens only.
import bcrypt from "bcryptjs";
import { memoryDb } from "./memdb.js";
import { createApp } from "../src/app.js";
import { localStorage } from "../src/services.js";
import { seedPlans } from "../src/domain.js";

const db = memoryDb();
await seedPlans(db);
await db.users.insertOne({ _id: "admin", name: "Admin", email: "admin@demo.in", role: "admin", isActive: true, passwordHash: await bcrypt.hash("demo-admin-pass", 10) });
createApp({ db, storage: localStorage("./storage-demo"), scan: async () => true, mail: async (_t, _s, body) => console.log(body) })
  .listen(4000, () => console.log("Demo on http://localhost:4000  (admin@demo.in / demo-admin-pass)"));
