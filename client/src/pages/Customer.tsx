import { useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { api, uploadFile, BASE } from "../api";
import { ErrorText, Field, Logo, size, useLoad, when } from "../ui";

interface Item { key: string; file: File; progress: number; state: "ready" | "uploading" | "done" | "failed"; error?: string; serverId?: string }

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx";

export default function Customer() {
  const { slug } = useParams();
  const { data, error: loadError } = useLoad(() => api(`/public/shops/${slug}`), [slug]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<any>();
  const session = useRef<{ orderId: string; token: string } | null>(null);

  const patch = (key: string, p: Partial<Item>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i)));

  function add(files: FileList | null) {
    if (!files || !data) return;
    const { maxFileMb, maxFiles } = data.limits;
    const next: Item[] = Array.from(files).map((file) => {
      const problem = !ACCEPT.split(",").some((e) => file.name.toLowerCase().endsWith(e)) ? "This file type is not supported"
        : file.size > maxFileMb * 1024 * 1024 ? `Larger than ${maxFileMb} MB` : "";
      return { key: crypto.getRandomValues(new Uint32Array(2)).join("-"), file, progress: 0, state: problem ? "failed" : "ready", error: problem };
    });
    setItems((all) => [...all, ...next].slice(0, maxFiles));
  }

  async function remove(item: Item) {
    if (item.serverId && session.current) {
      const { orderId, token } = session.current;
      try { await api(`/public/orders/${orderId}/documents/${item.serverId}`, "DELETE", undefined, { "x-submission-token": token }); }
      catch (e: any) { return setError(e.message); }
    }
    setItems((all) => all.filter((i) => i.key !== item.key));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!items.length) return setError("Add at least one document");
    setBusy(true); setError("");
    try {
      session.current ??= await api(`/public/shops/${slug}/orders`, "POST", { customerName: name, customerMobile: phone, consent });
      const { orderId, token } = session.current!;
      let done = 0, failed = 0;
      for (const item of items) {
        if (item.state === "done") { done++; continue; }
        patch(item.key, { state: "uploading", progress: 0, error: "" });
        try {
          const r = await uploadFile(`/public/orders/${orderId}/documents`, item.file, token, (progress) => patch(item.key, { progress }));
          patch(item.key, { state: "done", progress: 100, serverId: r.document.id });
          done++;
        } catch (err: any) {
          patch(item.key, { state: "failed", error: err.message });
          failed++;
          if (err.status === 404) session.current = null;
        }
      }
      if (failed) throw new Error("Some files were not uploaded, so nothing has been sent yet. Remove them or tap Submit to retry.");
      const r = await api(`/public/orders/${orderId}/submit`, "POST", { documentCount: done }, { "x-submission-token": token });
      setReceipt(r.order);
      session.current = null;
    } catch (err: any) {
      if (err.status === 404) {
        session.current = null;
        setItems((all) => all.map((i) => ({ ...i, state: "ready", progress: 0, serverId: undefined })));
      }
      setError(err.message);
    } finally { setBusy(false); }
  }

  if (loadError) return <Shell><ErrorText>{loadError}</ErrorText></Shell>;
  if (!data) return <Shell><p>Loading…</p></Shell>;
  const { shop, limits, unavailable } = data;

  if (receipt) return (
    <Shell shop={shop}>
      <div className="card text-center">
        <p className="text-4xl text-green-600" aria-hidden>✓</p>
        <h1 className="mt-2 text-lg font-bold">Your documents have been submitted successfully.</h1>
        <p className="mt-4 text-sm text-slate-500">Order ID</p>
        <p className="text-2xl font-extrabold text-blue-700">{receipt.orderNumber}</p>
        <p className="mt-4 text-sm">{receipt.customerName} · {receipt.documentCount} document(s)<br />{receipt.shopName}<br />{when(receipt.submittedAt)}</p>
        <p className="mt-4 text-sm text-slate-600">Please share your order ID with the shop owner if required.</p>
      </div>
    </Shell>
  );

  return (
    <Shell shop={shop}>
      {unavailable ? <ErrorText>{unavailable}</ErrorText> : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-center text-slate-600">{shop.welcomeMessage}</p>
          <Field label="Your name" required minLength={2} maxLength={60} value={name} disabled={busy || !!session.current} onChange={(e) => setName(e.target.value)} />
          <Field label="Mobile number (optional)" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} value={phone} disabled={busy || !!session.current} onChange={(e) => setPhone(e.target.value)} />
          <label className="block cursor-pointer rounded-xl border-2 border-dashed border-blue-300 bg-blue-50 p-6 text-center">
            <span className="font-semibold text-blue-800">Upload documents</span>
            <span className="mt-1 block text-xs text-slate-500">PDF, JPG, PNG, DOC, DOCX · up to {limits.maxFileMb} MB each</span>
            <input type="file" multiple accept={ACCEPT} className="sr-only" disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </label>
          <ul className="space-y-2">
            {items.map((i) => (
              <li key={i.key} className="card !p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{i.file.name}</p>
                    <p className="text-xs text-slate-500">{i.file.name.split(".").pop()?.toUpperCase()} · {size(i.file.size)} · {i.state === "done" ? "Uploaded" : i.state === "uploading" ? `${i.progress}%` : i.state === "failed" ? "Failed" : "Ready"}</p>
                  </div>
                  <button type="button" className="btn-danger !px-3 !py-1" disabled={busy} onClick={() => remove(i)}>Remove</button>
                </div>
                {i.state === "uploading" && <progress className="mt-2 h-1.5 w-full" value={i.progress} max={100} />}
                {i.error && <p className="mt-1 text-xs text-red-600">{i.error}</p>}
              </li>
            ))}
          </ul>
          <label className="flex gap-3 rounded-lg bg-slate-100 p-3 text-xs text-slate-700">
            <input type="checkbox" required checked={consent} disabled={busy || !!session.current} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 shrink-0" />
            <span>I agree that <b>{shop.shopName}</b> may view, download and print these files to do my printing. Wupzi deletes the uploaded files {limits.retentionHours} hours after the order is finished, and within {limits.retentionDays} days at most. Copies the shop downloads or prints are held by the shop; ask the shop to delete them.</span>
          </label>
          <ErrorText>{error}</ErrorText>
          <button className="btn-primary w-full !py-3 !text-base" disabled={busy || !items.length}>{busy ? "Sending…" : "Submit"}</button>
        </form>
      )}
    </Shell>
  );
}

function Shell({ shop, children }: any) {
  return (
    <main className="mx-auto max-w-md p-4 pb-10">
      <header className="mb-5 text-center">
        <Logo />
        {shop && <>
          {shop.hasLogo && <img src={`${BASE}/public/shops/${shop.slug}/logo`} alt="" className="mx-auto mt-3 h-16 rounded-lg" />}
          <h2 className="mt-2 text-xl font-bold">{shop.shopName}</h2>
          {shop.contact && <p className="text-xs text-slate-500">{shop.contact.address}<br />{shop.contact.mobile} {shop.contact.openingHours && `· ${shop.contact.openingHours}`}</p>}
        </>}
      </header>
      {children}
    </main>
  );
}
