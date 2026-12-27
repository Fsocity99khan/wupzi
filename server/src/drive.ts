// Google Drive as file storage. Uses the drive.file scope, so the app only ever sees files it created itself.
import { randomUUID } from "node:crypto";
import type { Storage } from "./services.js";

export interface DriveConfig { clientId: string; clientSecret: string; refreshToken: string }

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "Wupzi files";

export function driveStorage(c: DriveConfig, http: typeof fetch = fetch): Storage {
  let access = { token: "", expires: 0 };
  let folder: Promise<string> | null = null;

  async function accessToken() {
    if (Date.now() < access.expires) return access.token;
    const res = await http(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        client_id: c.clientId, client_secret: c.clientSecret,
        refresh_token: c.refreshToken, grant_type: "refresh_token",
      }),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Google sign-in failed (${data.error || res.status}). Run "npm run google-token" again.`);
    access = { token: data.access_token, expires: Date.now() + (data.expires_in - 60) * 1000 };
    return access.token;
  }

  async function call(url: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
    const res = await http(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${await accessToken()}` } });
    if (!res.ok) throw new Error(`Google Drive ${init.method || "GET"} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
    return res;
  }

  const quote = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  async function search(q: string): Promise<string[]> {
    const res = await call(`${API}?${new URLSearchParams({ q: `${q} and trashed=false`, fields: "files(id)", pageSize: "100" })}`);
    return ((await res.json()) as any).files.map((f: any) => f.id);
  }
  const byKey = (key: string) => search(`name=${quote(key)}`);

  /** Find or create the folder once; a failure is forgotten so the next upload tries again. */
  function folderId() {
    folder ??= (async () => {
      const mimeType = "application/vnd.google-apps.folder";
      const [found] = await search(`name=${quote(FOLDER)} and mimeType='${mimeType}'`);
      if (found) return found;
      const res = await call(API, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: FOLDER, mimeType }),
      });
      return ((await res.json()) as any).id as string;
    })().catch((e) => { folder = null; throw e; });
    return folder;
  }

  return {
    async put(key, data, mime) {
      const [existing] = await byKey(key); // the shop logo reuses its key
      if (existing) {
        await call(`${UPLOAD}/${existing}?uploadType=media`, { method: "PATCH", headers: { "content-type": mime }, body: new Uint8Array(data) });
        return;
      }
      const boundary = `wupzi-${randomUUID()}`;
      const meta = JSON.stringify({ name: key, parents: [await folderId()] });
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: ${mime}\r\n\r\n`),
        data,
        Buffer.from(`\r\n--${boundary}--`),
      ]);
      await call(`${UPLOAD}?uploadType=multipart`, {
        method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body: new Uint8Array(body),
      });
    },
    async get(key) {
      const [id] = await byKey(key);
      if (!id) throw new Error("File not found in Google Drive");
      return Buffer.from(await (await call(`${API}/${id}?alt=media`)).arrayBuffer());
    },
    // files.delete removes permanently; it does not go to Trash.
    async remove(key) {
      for (const id of await byKey(key)) await call(`${API}/${id}`, { method: "DELETE" });
    },
  };
}
