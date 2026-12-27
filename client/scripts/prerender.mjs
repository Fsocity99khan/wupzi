// Writes dist/landing.html: the app shell plus the rendered home page and its search tags.
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const { head, body } = await import("../dist-ssr/prerender.js");
const css = readdirSync("dist/assets")
  .filter((f) => /^Landing-.*\.css$/.test(f))
  .map((f) => `<link rel="stylesheet" href="/assets/${f}" />`)
  .join("");
if (!css) throw new Error("Landing page stylesheet not found");

const shell = readFileSync("dist/index.html", "utf8");
// Functions as replacements, so "$" in the content is never treated as a pattern.
const html = shell
  .replace(/<title>[\s\S]*?<\/title>/, () => head)
  .replace("</head>", () => `${css}</head>`)
  .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
if (!html.includes("What is Wupzi?")) throw new Error("Prerender failed");

writeFileSync("dist/landing.html", html);
rmSync("dist-ssr", { recursive: true, force: true });
