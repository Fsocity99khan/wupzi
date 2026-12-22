import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { connectDatabase } from "./config/database";

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "wupzi-api" });
});

const port = Number(process.env.PORT ?? 4000);

connectDatabase(process.env.MONGODB_URI ?? "")
  .then(() => app.listen(port, () => console.log(`Wupzi API listening on ${port}`)))
  .catch((error) => {
    console.error("Startup failed:", error);
    process.exit(1);
  });
