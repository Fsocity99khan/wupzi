import bcrypt from "bcryptjs";
import { config } from "./config.js";
import { connectMongo } from "./db.js";
import { createApp } from "./app.js";
import { clamavScanner, defaultMailer, localStorage, s3Storage, type Scanner } from "./services.js";
import { runRetention, seedPlans } from "./domain.js";
import { driveStorage } from "./drive.js";
import { id, now } from "./lib.js";

let scan: Scanner;
if (config.clamav) scan = clamavScanner(config.clamav.host, config.clamav.port);
else if (config.allowUnscanned || !config.production) {
  console.warn("WARNING: virus scanning is OFF. Set CLAMAV_HOST before accepting real documents.");
  scan = async () => true;
} else throw new Error("CLAMAV_HOST is required in production (or set ALLOW_UNSCANNED=true)");

const db = await connectMongo(config.mongoUri);
// Google Drive if connected, else S3-compatible storage, else the local disk.
const storage = config.google ? driveStorage(config.google)
  : config.s3 ? s3Storage(config.s3) : localStorage(config.storageDir);
console.log("File storage:", config.google ? "Google Drive" : config.s3 ? "S3 bucket" : "local disk");
// Render's disk is wiped on every restart, so uploads would be lost.
if (process.env.RENDER && !config.google && !config.s3) throw new Error("Set up file storage (GOOGLE_* variables) before running on Render");
const deps = { db, storage, scan, mail: defaultMailer };

await seedPlans(db);

// There is no approval step: activate shops that were still waiting.
for (const s of await db.shops.find({ status: "pending" }).toArray()) {
  await db.shops.updateOne({ _id: s._id }, { $set: { status: "active", updatedAt: now() } });
}

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (ADMIN_EMAIL && ADMIN_PASSWORD && !(await db.users.findOne({ role: "admin" }))) {
  if (ADMIN_PASSWORD.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters");
  await db.users.insertOne({
    _id: id(), name: "Wupzi Admin", email: ADMIN_EMAIL.toLowerCase(), mobile: "", role: "admin", shopId: null,
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12), mustChangePassword: true, isActive: true, createdAt: now(), updatedAt: now(),
  });
  console.log("Admin account created for", ADMIN_EMAIL);
}

const clean = () => runRetention(deps).catch((e) => console.error("retention", e));
void clean();
// Every minute, because customers can choose a delete timer as short as 5 minutes.
setInterval(clean, 60_000);

createApp(deps).listen(config.port, () => console.log(`Wupzi API on :${config.port}`));
