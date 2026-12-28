// Home page, robots.txt, sitemap.xml and llms.txt, filled in with the site's real address (APP_URL).
import { Router } from "express";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "./config.js";

export function seoRoutes(web: string) {
  const r = Router();
  const site = config.appUrl;
  const file = resolve(web, "landing.html");
  const landing = existsSync(file) ? readFileSync(file, "utf8").replaceAll("__SITE_URL__", () => site) : null;

  r.get(["/", "/landing.html"], (req, res, next) => {
    if (req.path === "/landing.html") return void res.redirect(301, "/");
    if (!landing) return next();
    res.type("html").send(landing);
  });

  // Search engines and AI answer tools may read the public pages. The API stays off limits.
  // Private pages are not listed here: crawlers must reach them to see their noindex header.
  r.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${site}/sitemap.xml\n`);
  });

  r.get("/sitemap.xml", (_req, res) => {
    res.type("application/xml").send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${site}/</loc></url>\n</urlset>\n`);
  });

  r.get("/llms.txt", (_req, res) => {
    res.type("text/plain").send(`# Wupzi

> Free QR code document upload and print management web app for Xerox and copy shops in India.

- Customers scan the shop's QR code and upload files from their phone. No app or account.
- Accepted files: PDF, JPG, PNG, DOC, DOCX.
- Shops see orders on a dashboard and print on their own printer.
- Customers choose copies, black and white or colour, single or back to back, and add instructions.
- Uploaded files are deleted 5, 10 or 15 minutes (customer's choice) after the shop first opens or prints them; unopened files within 7 days.

## Pages
- [Home and FAQ](${site}/)
- [Register a shop](${site}/register)
`);
  });

  return r;
}
