export const BASE = "/api/v1";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = any>(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(BASE + path, {
    method,
    headers: { "x-requested-with": "wupzi", ...(body && !form ? { "content-type": "application/json" } : {}), ...headers },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new ApiError(0, "No connection. Check your internet and retry."); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || "Request failed");
  return data;
}

/** XHR, because fetch cannot report upload progress. */
export function uploadFile(path: string, file: File, token: string, onProgress: (pct: number) => void) {
  return new Promise<any>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", BASE + path);
    x.setRequestHeader("x-requested-with", "wupzi");
    x.setRequestHeader("x-submission-token", token);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      let data: any = {};
      try { data = JSON.parse(x.responseText); } catch { /* non-JSON error page */ }
      x.status < 300 ? resolve(data) : reject(new ApiError(x.status, data.error || "Upload failed"));
    };
    x.onerror = () => reject(new ApiError(0, "Connection lost during upload"));
    const f = new FormData();
    f.append("file", file);
    x.send(f);
  });
}

export async function fetchBlob(documentId: string) {
  const res = await fetch(`${BASE}/documents/${documentId}/download`);
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error || "Could not open file");
  return res.blob();
}
