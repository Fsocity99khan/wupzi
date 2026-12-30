import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { setLang, t, useLang } from "../i18n";
import { api, uploadFile, BASE } from "../api";
import { IdCard, MiniPrint, Passport } from "../studio/Studio";
import { ErrorText, Field, Logo, printSummary, size, useLoad, when } from "../ui";

interface Item { key: string; file: File; progress: number; state: "ready" | "uploading" | "done" | "failed"; error?: string; serverId?: string }

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx";
// name, size, height of the little sheet drawn on the card
const SERVICES = [["document", "📄", "Documents"], ["mini", "▦", "Mini print / Collage"], ["idcard", "🪪", "ID card copy"], ["passport", "🧑", "Passport photo"]];
const PAPERS = [["A4", "210×297 mm", "h-14"], ["A3", "297×420 mm", "h-16"], ["Legal", "8.5×14 in", "h-15"]];

export default function Customer() {
  const { slug } = useParams();
  const { data, error: loadError } = useLoad(() => api(`/public/shops/${slug}`), [slug]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [step, setStep] = useState<1 | 2>(1);
  const [paper, setPaper] = useState("A4");
  const [service, setService] = useState("document");
  const [pieces, setPieces] = useState<number>();
  const [copies, setCopies] = useState("1");
  const [color, setColor] = useState("bw");
  const [sides, setSides] = useState("single");
  const [instructions, setInstructions] = useState("");
  const [minutes, setMinutes] = useState("10");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<any>();
  const session = useRef<{ orderId: string; token: string } | null>(null);

  useLang();
  // The customer's own choice wins; otherwise the page opens in the shop's language.
  useEffect(() => { if (data) setLang((readChoice() as "en" | "hi") || data.shop.language); }, [data]);

  const patch = (key: string, p: Partial<Item>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i)));

  function add(files: FileList | null) {
    if (!files || !data) return;
    const { maxFileMb, maxFiles } = data.limits;
    const next: Item[] = Array.from(files).map((file) => {
      const problem = !ACCEPT.split(",").some((e) => file.name.toLowerCase().endsWith(e)) ? "This file type is not supported"
        : file.size > maxFileMb * 1024 * 1024 ? t("Larger than {mb} MB", { mb: maxFileMb }) : "";
      return { key: crypto.getRandomValues(new Uint32Array(2)).join("-"), file, progress: 0, state: problem ? "failed" : "ready", error: problem };
    });
    setItems((all) => [...all, ...next].slice(0, maxFiles));
  }

  /** A sheet prepared on this phone becomes the one file of the order. */
  function addSheet(file: File, count?: number) {
    if (file.size > data.limits.maxFileMb * 1024 * 1024) return setError(t("The finished sheet is larger than {mb} MB. Choose fewer pages.", { mb: data.limits.maxFileMb }));
    setError("");
    setPieces(count);
    setItems([{ key: String(Date.now()), file, progress: 0, state: "ready" }]);
  }

  /** Files belong to one service, so changing it starts the file list again. */
  function choose(next: string) {
    if (next === service) return;
    if (session.current) return setError("Remove the file and submit again, or finish this order first.");
    setService(next); setItems([]); setError(""); setPieces(undefined);
    setColor(next === "passport" ? "color" : "bw");
    if (next === "idcard" || next === "passport") { setPaper("A4"); setSides("single"); }
    if (next === "mini") setSides("single");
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
      const filePages = service === "document" || service === "mini" ? await countPages(items.map((i) => i.file)) : undefined;
      const r = await api(`/public/orders/${orderId}/submit`, "POST", {
        filePages,
        documentCount: done, service, pieces: service === "passport" ? pieces : undefined, paperSize: paper, copies: Number(copies), color, sides, instructions, deleteAfterMinutes: Number(minutes),
      }, { "x-submission-token": token });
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
  if (!data) return <Shell><p>{t("Loading…")}</p></Shell>;
  const { shop, limits, unavailable } = data;

  if (receipt) return (
    <Shell shop={shop}>
      <div className="card text-center">
        <p className="text-4xl text-green-600" aria-hidden>✓</p>
        <h1 className="mt-2 text-lg font-bold">{t("Your documents have been submitted successfully.")}</h1>
        <p className="mt-4 text-sm text-slate-500">{t("Order ID")}</p>
        <p className="text-2xl font-extrabold text-blue-700">{receipt.orderNumber}</p>
        <p className="mt-4 text-sm">{receipt.customerName} · {t("{n} file(s)", { n: receipt.documentCount })}<br />{receipt.shopName}<br />{when(receipt.submittedAt)}</p>
        <p className="mt-3 text-sm font-medium">{printSummary(receipt.printOptions)}</p>
        {receipt.deleteAfterMinutes && <p className="text-xs text-slate-500">{t("Files are deleted {m} minutes after the shop opens or prints them.", { m: receipt.deleteAfterMinutes })}</p>}
        <p className="mt-4 text-sm text-slate-600">{t("Please share your order ID with the shop owner if required.")}</p>
      </div>
    </Shell>
  );

  return (
    <Shell shop={shop}>
      {unavailable ? <ErrorText>{unavailable}</ErrorText> : step === 1 ? (
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2) { setStep(2); window.scrollTo(0, 0); } }} className="space-y-4">
          <p className="text-center text-slate-600">{shop.welcomeMessage}</p>
          <Field label="Your name" required minLength={2} maxLength={60} autoFocus value={name} disabled={!!session.current} onChange={(e) => setName(e.target.value)} />
          <Field label="Mobile number (optional)" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} value={phone} disabled={!!session.current} onChange={(e) => setPhone(e.target.value)} />
          <button className="btn-primary w-full !py-3 !text-base">{t("Next →")}</button>
        </form>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <button type="button" className="cursor-pointer text-sm font-medium text-blue-700" disabled={busy} onClick={() => setStep(1)}>← {name}</button>

          <div role="radiogroup" aria-label="Service" className="grid grid-cols-2 gap-3">
            {SERVICES.map(([v, icon, text]) => (
              <label key={v} className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 px-2 py-3 text-center has-focus-visible:ring-2 has-focus-visible:ring-blue-600 ${service === v ? "border-blue-600 bg-blue-50 shadow-md" : "border-slate-200 bg-white"}`}>
                <input type="radio" name="service" className="sr-only" checked={service === v} disabled={busy} onChange={() => choose(v)} />
                <span aria-hidden className="text-2xl">{icon}</span>
                <span className="text-sm font-bold">{t(text)}</span>
              </label>
            ))}
          </div>

          {(service === "document" || service === "mini") && <div role="radiogroup" aria-label="Paper size">
            <p className="mb-2 text-sm font-bold tracking-wide text-slate-600 uppercase">{t("Choose paper size")}</p>
            <div className="grid grid-cols-3 gap-3">
              {PAPERS.map(([v, mm, h]) => (
                <label key={v} className={`flex cursor-pointer flex-col items-center rounded-2xl border-2 bg-white px-1 py-3 text-center has-focus-visible:ring-2 has-focus-visible:ring-blue-600 ${paper === v ? "border-blue-600 !bg-blue-50 shadow-md" : "border-slate-200"}`}>
                  <input type="radio" name="paper" className="sr-only" checked={paper === v} disabled={busy} onChange={() => { setPaper(v); if (service === "mini" && !session.current) setItems([]); }} />
                  <span aria-hidden className="flex h-16 items-end">
                    <span className={`flex w-10 flex-col gap-1.5 rounded border-2 px-1.5 pt-2 ${h} ${paper === v ? "border-blue-600" : "border-slate-400"}`}>
                      <i className="h-0.5 bg-slate-300" /><i className="h-0.5 bg-slate-300" /><i className="h-0.5 w-2/3 bg-slate-300" />
                    </span>
                  </span>
                  <span className="mt-2 text-lg font-extrabold">{v}</span>
                  <span className="text-[11px] text-slate-500">{mm}</span>
                </label>
              ))}
            </div>
          </div>}

          {service === "mini" && <MiniPrint key={paper} paper={paper} onReady={addSheet} />}
          {service === "idcard" && <IdCard onReady={addSheet} />}
          {service === "passport" && <Passport onReady={addSheet} />}

          <label className="card flex cursor-pointer items-center justify-between !py-3">
            <span className={`text-sm ${color === "bw" ? "font-bold" : "text-slate-500"}`}>{t("Black & white")}</span>
            <input type="checkbox" role="switch" aria-label="Colour printing" className="peer sr-only" checked={color === "color"} disabled={busy} onChange={(e) => setColor(e.target.checked ? "color" : "bw")} />
            <span aria-hidden className="relative h-7 w-13 shrink-0 rounded-full bg-slate-700 transition after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:transition peer-checked:bg-linear-to-r peer-checked:from-fuchsia-500 peer-checked:via-amber-400 peer-checked:to-cyan-500 peer-checked:after:translate-x-6 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600" />
            <span className={`text-sm ${color === "color" ? "font-bold" : "text-slate-500"}`}>{t("Colour")}</span>
          </label>

          <fieldset className="card space-y-4" disabled={busy}>
            <legend className="sr-only">Print options</legend>
            <Field label="Number of copies" type="number" inputMode="numeric" min={1} max={100} required value={copies} onChange={(e) => setCopies(e.target.value)} />
            {(service === "document" || service === "mini") && <Choice label={t("Sides")} name="sides" value={sides} onChange={setSides} options={[["single", t("Single side")], ["double", t("Back to back")]]} />}
            <label className="block text-sm font-medium">{t("Other instructions (optional)")}
              <textarea className="input mt-1" rows={3} maxLength={500} placeholder={t("Example: only pages 1 to 3, spiral binding")} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            </label>
            <Choice label={t("Delete my files after the shop opens or prints them")} name="minutes" value={minutes} onChange={setMinutes} options={["5", "10", "15"].map((n) => [n, t("{n} min", { n })])} />
          </fieldset>

          {service === "document" && <label className="flex cursor-pointer items-center gap-4 rounded-2xl bg-blue-700 p-4 text-white has-focus-visible:ring-2 has-focus-visible:ring-blue-400">
            <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/20 text-2xl">⇪</span>
            <span>
              <span className="block font-bold">{t(items.length ? "Add more files or photos" : "Take or upload photo / document")}</span>
              <span className="block text-xs text-blue-100">{t("PDF, JPG, PNG, DOC, DOCX · up to {mb} MB each", { mb: limits.maxFileMb })}</span>
            </span>
            <input type="file" multiple accept={ACCEPT} className="sr-only" disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </label>}
          <ul className="space-y-2">
            {items.map((i) => (
              <li key={i.key} className="card !p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{i.file.name}</p>
                    <p className="text-xs text-slate-500">{i.file.name.split(".").pop()?.toUpperCase()} · {size(i.file.size)} · {i.state === "uploading" ? `${i.progress}%` : t(i.state === "done" ? "Uploaded" : i.state === "failed" ? "Failed" : "Ready")}</p>
                  </div>
                  <button type="button" className="btn-danger !px-3 !py-1" disabled={busy} onClick={() => remove(i)}>{t("Remove")}</button>
                </div>
                {i.state === "uploading" && <progress className="mt-2 h-1.5 w-full" value={i.progress} max={100} />}
                {i.error && <p className="mt-1 text-xs text-red-600">{t(i.error)}</p>}
              </li>
            ))}
          </ul>
          <label className="flex gap-3 rounded-lg bg-slate-100 p-3 text-xs text-slate-700">
            <input type="checkbox" required checked={consent} disabled={busy || !!session.current} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 shrink-0" />
            <span>{t("I agree that {shop} may view, download and print these files to do my printing. Wupzi deletes the uploaded files {m} minutes after the shop first opens or prints them, and within {d} days if the shop never does. Copies the shop downloads or prints are held by the shop; ask the shop to delete them.", { shop: shop.shopName, m: minutes, d: limits.retentionDays })}</span>
          </label>
          <ErrorText>{error}</ErrorText>
          <button className="btn-primary w-full !py-3 !text-base" disabled={busy || !items.length}>{t(busy ? "Sending…" : "Submit")}</button>
        </form>
      )}
    </Shell>
  );
}

/** Pages in each file, so the shop's bill can fill itself. Undefined when any file cannot be counted (Word, or a damaged PDF). */
async function countPages(files: File[]) {
  try {
    const pages: number[] = [];
    for (const f of files) {
      if (/\.(jpe?g|png)$/i.test(f.name)) pages.push(1);
      else if (/\.pdf$/i.test(f.name)) {
        const { PDFDocument } = await import("pdf-lib");
        pages.push((await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false })).getPageCount());
      } else return undefined;
    }
    return pages.every((n) => n >= 1 && n <= 5000) ? pages : undefined;
  } catch { return undefined; }
}

function Choice({ label, name, value, onChange, options }: { label: string; name: string; value: string; onChange: (v: string) => void; options: string[][] }) {
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-1 text-sm font-medium">{label}</p>
      <div className="flex gap-2">
        {options.map(([v, text]) => (
          <label key={v} className={`flex-1 cursor-pointer rounded-lg border px-2 py-2 text-center text-sm ${value === v ? "border-blue-600 bg-blue-50 font-semibold text-blue-800" : "border-slate-300"}`}>
            <input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onChange(v)} />
            {text}
          </label>
        ))}
      </div>
    </div>
  );
}

const readChoice = () => { try { return localStorage.getItem("wupzi-lang"); } catch { return null; } };

function Shell({ shop, children }: any) {
  const lang = useLang();
  const toggle = () => {
    const next = lang === "hi" ? "en" : "hi";
    setLang(next);
    try { localStorage.setItem("wupzi-lang", next); } catch { /* private browsing */ }
  };
  return (
    <main className="mx-auto max-w-md p-4 pb-10">
      <header className="mb-5 text-center">
        <div className="flex justify-end">
          <button type="button" onClick={toggle} className="cursor-pointer rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold">{lang === "hi" ? "English" : "हिंदी"}</button>
        </div>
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
