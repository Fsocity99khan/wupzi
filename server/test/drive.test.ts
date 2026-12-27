import { test } from "node:test";
import assert from "node:assert/strict";
import { driveStorage } from "../src/drive.js";

/** A tiny stand-in for the Drive API: enough to check what the app sends. */
function fakeDrive() {
  const files = new Map<string, { name: string; data: Buffer }>();
  let n = 0, tokens = 0;
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
  const http = (async (input: any, init: any = {}) => {
    const url = new URL(String(input)), method = init.method || "GET";
    if (url.host === "oauth2.googleapis.com") { tokens++; return json({ access_token: "t", expires_in: 3600 }); }
    assert.equal(init.headers.authorization, "Bearer t");
    const id = url.pathname.split("/files/")[1];
    if (url.pathname.startsWith("/upload")) {
      if (method === "PATCH") { files.get(id)!.data = Buffer.from(init.body); return json({ id }); }
      const raw = Buffer.from(init.body), text = raw.toString("latin1");
      const meta = JSON.parse(text.split("\r\n\r\n")[1].split("\r\n--")[0]);
      const start = text.indexOf("\r\n\r\n", text.indexOf("\r\n\r\n") + 4) + 4;
      files.set(`f${++n}`, { name: meta.name, data: raw.subarray(start, text.lastIndexOf("\r\n--")) });
      return json({ id: `f${n}` });
    }
    if (method === "DELETE") { files.delete(id); return new Response(null, { status: 204 }); }
    if (method === "POST") { files.set(`f${++n}`, { name: JSON.parse(init.body).name, data: Buffer.alloc(0) }); return json({ id: `f${n}` }); }
    if (id) return new Response(new Uint8Array(files.get(id)!.data));
    const name = url.searchParams.get("q")!.match(/name='((?:\\.|[^'])*)'/)![1];
    return json({ files: [...files].filter(([, f]) => f.name === name).map(([id]) => ({ id })) });
  }) as typeof fetch;
  return { http, files, tokens: () => tokens };
}

test("Google Drive storage saves, reads, overwrites and permanently removes", async () => {
  const drive = fakeDrive();
  const s = driveStorage({ clientId: "a", clientSecret: "b", refreshToken: "c" }, drive.http);
  const binary = Buffer.from([0, 13, 10, 45, 45, 255, 1]);
  await s.put("shop/order/doc", binary, "application/pdf");
  assert.deepEqual(await s.get("shop/order/doc"), binary);
  await s.put("shop/order/doc", Buffer.from("new"), "application/pdf");
  assert.equal((await s.get("shop/order/doc")).toString(), "new");
  assert.equal(drive.files.size, 2, "one folder and one file");
  await s.remove("shop/order/doc");
  await assert.rejects(s.get("shop/order/doc"), /not found/);
  assert.equal(drive.tokens(), 1, "access token is reused");
});
