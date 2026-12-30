import express, { type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import compression from "compression";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "./config.js";
import type { Deps } from "./lib.js";
import { authRoutes } from "./routes/auth.js";
import { publicRoutes } from "./routes/public.js";
import { ownerRoutes } from "./routes/owner.js";
import { billingRoutes } from "./routes/billing.js";
import { adminRoutes } from "./routes/admin.js";
import { seoRoutes } from "./seo.js";

export function createApp(deps: Deps) {
  const app = express();
  app.set("trust proxy", config.trustProxy);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'", "'wasm-unsafe-eval'"], // for the on-phone background removal
        "img-src": ["'self'", "data:", "blob:"],
        "frame-src": ["'self'", "blob:"],
        "worker-src": ["'self'", "blob:"],
        "upgrade-insecure-requests": config.production ? [] : null,
      },
    },
  }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  const api = express.Router();
  // Cross-site pages cannot set a custom header without a CORS preflight, which we never allow.
  api.use((req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method) && req.get("x-requested-with") !== "wupzi") {
      return void res.status(403).json({ error: "Bad request origin" });
    }
    res.set("Cache-Control", "no-store");
    next();
  });
  api.get("/health", async (_req, res) => {
    await deps.db.plans.countDocuments({});
    res.json({ ok: true });
  });
  api.use("/auth", authRoutes(deps));
  api.use("/public", publicRoutes(deps));
  api.use("/admin", adminRoutes(deps));
  api.use(billingRoutes(deps));
  api.use(ownerRoutes(deps));
  api.use((_req, res) => { res.status(404).json({ error: "Not found" }); });
  app.use("/api/v1", api);

  const web = resolve(process.env.WEB_DIR || "../client/dist");
  if (existsSync(web)) {
    // Shrink pages and scripts on the way to the phone. The API above is not compressed.
    app.use(compression());
    app.use(seoRoutes(web));
    // Asset names change with their content, so phones may keep them and skip the download next time.
    app.use("/assets", express.static(resolve(web, "assets"), { immutable: true, maxAge: "1y" }));
    app.use(express.static(web, { index: false }));
    app.use((req, res, next) => {
      if (req.method !== "GET") return next();
      // Login, dashboards and shop upload pages are private: keep them out of search results.
      res.set("X-Robots-Tag", "noindex").sendFile(resolve(web, "index.html"));
    });
  }

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status === 500 ? "Something went wrong. Please try again." : err.message });
  };
  app.use(onError);
  return app;
}
