// One-time sign-in that lets Wupzi use your Google Drive. Run from the server folder: npm run google-token
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) {
  console.error("Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to server/.env first.");
  process.exit(1);
}
const redirect = "http://127.0.0.1:53682";
const state = randomBytes(16).toString("hex");

const server = createServer(async (req, res) => {
  const q = new URL(req.url, redirect).searchParams;
  if (q.get("state") !== state) return res.writeHead(404).end();
  const finish = (text, code) => { res.writeHead(200, { "content-type": "text/plain" }).end(text); console.log(text); server.close(); process.exitCode = code; };
  if (!q.get("code")) return finish(`Sign-in cancelled: ${q.get("error")}`, 1);

  const reply = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: id, client_secret: secret, code: q.get("code"), redirect_uri: redirect, grant_type: "authorization_code" }),
  });
  const data = await reply.json();
  if (!data.refresh_token) return finish(`Google did not return a token: ${data.error_description || data.error || "try again"}`, 1);

  const env = await readFile(".env", "utf8");
  const line = `GOOGLE_REFRESH_TOKEN=${data.refresh_token}`;
  await writeFile(".env", /^GOOGLE_REFRESH_TOKEN=.*$/m.test(env) ? env.replace(/^GOOGLE_REFRESH_TOKEN=.*$/m, line) : `${env.trimEnd()}\n${line}\n`);
  finish("Done. GOOGLE_REFRESH_TOKEN was saved in server/.env. You can close this tab.", 0);
});

server.listen(53682, "127.0.0.1", () => {
  const params = new URLSearchParams({
    client_id: id, redirect_uri: redirect, response_type: "code", state,
    scope: "https://www.googleapis.com/auth/drive.file", access_type: "offline", prompt: "consent",
  });
  console.log(`\nOpen this link and sign in with the Google account that will store the files:\n\nhttps://accounts.google.com/o/oauth2/v2/auth?${params}\n`);
});
