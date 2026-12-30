import { useEffect, useRef, useState, type PointerEvent } from "react";
import { t } from "../i18n";
import { whiteBackground } from "./cutout";
import { findCorners, flatten, inset, type Quad } from "./detect";
import { canvas, jpeg, loadPhoto, PAPER_MM, pdfFile, type Placed } from "./sheets";

type Ready = (file: File, pieces?: number) => void;

/** Runs a slow step with a busy flag and a readable error. */
function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await new Promise((r) => setTimeout(r, 30)); await task(); }
    catch (e: any) { setError(e.message || "Something went wrong"); }
    finally { setBusy(false); }
  };
  return { busy, error, run };
}
const Problem = ({ text }: { text: string }) => (text ? <p role="alert" className="text-sm text-red-600">{t(text)}</p> : null);

function Picker({ label, accept = "image/jpeg,image/png", capture, multiple, onPick }: {
  label: string; accept?: string; capture?: "user" | "environment"; multiple?: boolean; onPick: (files: File[]) => void;
}) {
  return (
    <label className="btn-ghost flex-1 cursor-pointer text-center">
      {t(label)}
      <input type="file" className="sr-only" accept={accept} capture={capture} multiple={multiple}
        onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length) onPick(files); }} />
    </label>
  );
}

function Pills({ value, onChange, options }: { value: number; onChange: (v: number) => void; options: number[] }) {
  return (
    <div className="flex gap-2">
      {options.map((n) => (
        <button type="button" key={n} aria-pressed={value === n} onClick={() => onChange(n)}
          className={`flex-1 cursor-pointer rounded-lg border py-2 text-sm ${value === n ? "border-blue-600 bg-blue-50 font-semibold text-blue-800" : "border-slate-300"}`}>{n}</button>
      ))}
    </div>
  );
}

/* ---------- Mini print / collage ---------- */

const GRIDS: Record<number, [number, number]> = { 2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3] }; // columns, rows
const MAX_MINI_PAGES = 60;

async function pagesOf(files: File[]) {
  const out: HTMLCanvasElement[] = [];
  const room = () => { if (out.length >= MAX_MINI_PAGES) throw new Error(`Mini print takes up to ${MAX_MINI_PAGES} pages at a time`); };
  for (const file of files) {
    if (!/\.pdf$/i.test(file.name)) { room(); out.push(await loadPhoto(file, 1600)); continue; }
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
    const doc = await task.promise.catch(() => { throw new Error(`${file.name} could not be opened. Password-protected PDFs cannot be used here.`); });
    for (let n = 1; n <= doc.numPages; n++) {
      room();
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1600 / Math.max(base.width, base.height) });
      const [c] = canvas(viewport.width, viewport.height);
      await page.render({ canvas: c, viewport }).promise;
      out.push(c);
    }
    await task.destroy();
  }
  return out;
}

export function MiniPrint({ paper, onReady }: { paper: string; onReady: Ready }) {
  const [per, setPer] = useState(4);
  const { busy, error, run } = useTask();

  const make = (files: File[]) => run(async () => {
    const sources = await pagesOf(files);
    const [pw, ph] = PAPER_MM[paper];
    const [cols, rows] = GRIDS[per];
    // Two per sheet reads better with the sheet turned sideways.
    const size: [number, number] = per === 2 ? [ph, pw] : [pw, ph];
    const [nc, nr] = per === 2 ? [2, 1] : [cols, rows];
    const margin = 6, gap = 3;
    const cw = (size[0] - 2 * margin - (nc - 1) * gap) / nc, ch = (size[1] - 2 * margin - (nr - 1) * gap) / nr;
    const pages: Placed[][] = [];
    sources.forEach((c, i) => {
      if (i % per === 0) pages.push([]);
      const k = Math.min(cw / c.width, ch / c.height), w = c.width * k, h = c.height * k, slot = i % per;
      pages[pages.length - 1].push({
        image: i, w, h, cut: true,
        x: margin + (slot % nc) * (cw + gap) + (cw - w) / 2, y: margin + Math.floor(slot / nc) * (ch + gap) + (ch - h) / 2,
      });
    });
    const images: Uint8Array[] = [];
    for (const c of sources) images.push(await jpeg(c));
    onReady(await pdfFile(`mini-print-${per}-per-sheet.pdf`, size, images, pages));
  });

  return (
    <div className="card space-y-3">
      <p className="text-sm font-medium">{t("Pages on each sheet")}</p>
      <Pills value={per} onChange={setPer} options={[2, 4, 6, 9]} />
      <div className="flex">
        <Picker label={busy ? "Preparing…" : "Choose PDF or photos"} accept=".pdf,image/jpeg,image/png" multiple onPick={make} />
      </div>
      <Problem text={error} />
    </div>
  );
}

/* ---------- ID card copy ---------- */

const CARD_MM: [number, number] = [85.6, 54];
const CARD_PX: [number, number] = [1011, 638]; // 300 dpi

/** Corners found automatically, in the photo's own pixels, or null. */
function detect(photo: HTMLCanvasElement) {
  const k = 480 / Math.max(photo.width, photo.height);
  const [small, g] = canvas(photo.width * k, photo.height * k);
  g.drawImage(photo, 0, 0, small.width, small.height);
  const found = findCorners(g.getImageData(0, 0, small.width, small.height));
  const scale = photo.width / small.width;
  return found && found.map((p) => ({ x: p.x * scale, y: p.y * scale }));
}

/** Cuts the card out along the corners and straightens it. */
function cropCard(photo: HTMLCanvasElement, quad: Quad) {
  const length = (a: number, b: number) => Math.hypot(quad[a].x - quad[b].x, quad[a].y - quad[b].y);
  // A card photographed sideways is turned so that its long side is on top.
  const tall = length(0, 3) + length(1, 2) > length(0, 1) + length(3, 2);
  const [out, g] = canvas(...CARD_PX);
  const pixels = g.createImageData(out.width, out.height);
  const source = photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height);
  flatten(source, tall ? [quad[3], quad[0], quad[1], quad[2]] : quad, pixels);
  g.putImageData(pixels, 0, 0);
  return out;
}
/** Shows the photo with four corners the customer can drag. */
function CornerEditor({ photo, initial, onDone, onCancel }: {
  photo: HTMLCanvasElement; initial: Quad | null; onDone: (card: HTMLCanvasElement) => void; onCancel: () => void;
}) {
  const [start] = useState(() => ({ found: !!initial, quad: initial ?? inset(photo.width, photo.height) }));
  const [quad, setQuad] = useState<Quad>(start.quad);
  const [src] = useState(() => photo.toDataURL("image/jpeg", 0.8));
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef(-1);
  const { busy, error, run } = useTask();
  const handle = Math.max(photo.width, photo.height) / 22;

  function move(e: PointerEvent) {
    if (dragging.current < 0) return;
    const box = svg.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(photo.width, ((e.clientX - box.left) / box.width) * photo.width));
    const y = Math.max(0, Math.min(photo.height, ((e.clientY - box.top) / box.height) * photo.height));
    setQuad((q) => q.map((p, i) => (i === dragging.current ? { x, y } : p)));
  }

  const crop = () => run(async () => onDone(cropCard(photo, quad)));

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-600">{t(start.found ? "Drag a dot if a corner is wrong." : "Drag the four dots to the corners of your card.")}</p>
      <svg ref={svg} viewBox={`0 0 ${photo.width} ${photo.height}`} className="w-full touch-none rounded-lg bg-slate-900"
        onPointerMove={move} onPointerUp={() => (dragging.current = -1)} onPointerCancel={() => (dragging.current = -1)}>
        <image href={src} width={photo.width} height={photo.height} />
        <polygon points={quad.map((p) => `${p.x},${p.y}`).join(" ")} fill="rgba(37,99,235,.15)" stroke="#2563eb" strokeWidth={handle / 4} />
        {quad.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={handle} fill="#fff" stroke="#2563eb" strokeWidth={handle / 3}
            onPointerDown={(e) => { dragging.current = i; (e.target as Element).releasePointerCapture?.(e.pointerId); }} />
        ))}
      </svg>
      <div className="flex gap-2">
        <button type="button" className="btn-ghost flex-1" onClick={onCancel}>{t("Cancel")}</button>
        <button type="button" className="btn-primary flex-1" disabled={busy} onClick={crop}>{t(busy ? "Cropping…" : "Use this")}</button>
      </div>
      <Problem text={error} />
    </div>
  );
}

function Side({ title, card, onChange }: { title: string; card?: HTMLCanvasElement; onChange: (c?: HTMLCanvasElement) => void }) {
  const [photo, setPhoto] = useState<HTMLCanvasElement>();
  const [corners, setCorners] = useState<Quad | null>(null);
  const [editing, setEditing] = useState(false);
  const { busy, error, run } = useTask();
  // Crop and straighten straight away; ask for the corners only when they cannot be found.
  const pick = (files: File[]) => run(async () => {
    const next = await loadPhoto(files[0], 1600);
    const found = detect(next);
    setPhoto(next); setCorners(found); setEditing(!found);
    onChange(found ? cropCard(next, found) : undefined);
  });
  const preview = card?.toDataURL("image/jpeg", 0.8);

  function turn() {
    const [c, g] = canvas(card!.width, card!.height);
    g.translate(c.width, c.height); g.rotate(Math.PI); g.drawImage(card!, 0, 0);
    onChange(c);
  }

  return (
    <div className="card space-y-2">
      <p className="text-sm font-bold">{t(title)}</p>
      {busy && <p className="text-xs text-slate-600">{t("Cropping…")}</p>}
      {editing && photo ? <CornerEditor photo={photo} initial={corners} onCancel={() => setEditing(false)} onDone={(c) => { setEditing(false); onChange(c); }} /> : <>
        {preview && <img src={preview} alt={t("{title} of your card", { title: t(title) })} className="w-full rounded-lg border border-slate-200" />}
        <div className="flex gap-2">
          <Picker label={card ? "Retake" : "📷 Camera"} capture="environment" onPick={pick} />
          <Picker label="Gallery" onPick={pick} />
        </div>
        {card && <div className="flex gap-2">
          <button type="button" className="btn-ghost flex-1" onClick={() => setEditing(true)}>{t("Adjust corners")}</button>
          <button type="button" className="btn-ghost flex-1" onClick={turn}>{t("Turn 180°")}</button>
        </div>}
      </>}
      <Problem text={error} />
    </div>
  );
}

export function IdCard({ onReady }: { onReady: Ready }) {
  const [front, setFront] = useState<HTMLCanvasElement>();
  const [back, setBack] = useState<HTMLCanvasElement>();
  const { busy, error, run } = useTask();

  const make = () => run(async () => {
    const sides = [front, back].filter((c): c is HTMLCanvasElement => !!c);
    const [w, h] = CARD_MM, x = (PAPER_MM.A4[0] - w) / 2;
    const images: Uint8Array[] = [];
    for (const c of sides) images.push(await jpeg(c));
    onReady(await pdfFile("id-card-copy.pdf", PAPER_MM.A4, images, [sides.map((_, i) => ({ image: i, x, y: 30 + i * (h + 20), w, h }))]));
  });

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{t("Put the card on a plain table of a different colour, and keep all four corners in the photo.")}</p>
      <Side title="Front side" card={front} onChange={setFront} />
      <Side title="Back side" card={back} onChange={setBack} />
      <button type="button" className="btn-primary w-full" disabled={busy || !front} onClick={make}>
        {t(busy ? "Preparing…" : back ? "Add front and back to order" : "Add front only to order")}
      </button>
      <Problem text={error} />
    </div>
  );
}

/* ---------- Passport photo ---------- */

const PHOTO_MM: [number, number] = [35, 45];
const PHOTO_PX: [number, number] = [413, 531]; // 300 dpi
const COLUMNS: Record<number, number> = { 6: 3, 12: 4, 18: 5 };

export function Passport({ onReady }: { onReady: Ready }) {
  const [photo, setPhoto] = useState<HTMLCanvasElement>();
  const [zoom, setZoom] = useState(1);
  const [at, setAt] = useState({ x: 0.5, y: 0.5 });
  const [count, setCount] = useState(12);
  const [plain, setPlain] = useState<HTMLCanvasElement>(); // the same photo on white
  const [useWhite, setUseWhite] = useState(true);
  const [note, setNote] = useState("");
  const view = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number }>(undefined);
  const { busy, error, run } = useTask();

  const shown = useWhite && plain ? plain : photo;

  /** The part of the photo inside the 35 x 45 frame. */
  const region = (p: HTMLCanvasElement) => {
    const w = Math.min(p.width, (p.height * 35) / 45) / zoom, h = (w * 45) / 35;
    return [at.x * (p.width - w), at.y * (p.height - h), w, h] as const;
  };

  useEffect(() => {
    if (shown && view.current) view.current.getContext("2d")!.drawImage(shown, ...region(shown), 0, 0, ...PHOTO_PX);
  }, [shown, zoom, at]);

  const pick = (files: File[]) => run(async () => {
    const next = await loadPhoto(files[0], 1400);
    setPhoto(next); setPlain(undefined); setNote(""); setZoom(1); setAt({ x: 0.5, y: 0.5 });
    const cut = await whiteBackground(next).catch(() => undefined);
    if (cut) setPlain(cut);
    else setNote(cut === null ? "No face found, so the background was not changed." : "The background could not be changed on this phone. Use a photo taken against a white wall.");
  });

  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (!last.current || !photo) return;
    const box = view.current!.getBoundingClientRect();
    const [, , w, h] = region(photo);
    const dx = ((e.clientX - last.current.x) / box.width) * w, dy = ((e.clientY - last.current.y) / box.height) * h;
    last.current = { x: e.clientX, y: e.clientY };
    const step = (v: number, d: number, room: number) => (room > 0 ? Math.max(0, Math.min(1, v - d / room)) : v);
    setAt((a) => ({ x: step(a.x, dx, photo.width - w), y: step(a.y, dy, photo.height - h) }));
  }

  const make = () => run(async () => {
    const [out, g] = canvas(...PHOTO_PX);
    g.drawImage(shown!, ...region(shown!), 0, 0, ...PHOTO_PX);
    const [w, h] = PHOTO_MM, cols = COLUMNS[count], gap = 3;
    const left = (PAPER_MM.A4[0] - cols * w - (cols - 1) * gap) / 2;
    const places = Array.from({ length: count }, (_, i) => ({
      image: 0, w, h, cut: true, x: left + (i % cols) * (w + gap), y: 12 + Math.floor(i / cols) * (h + gap),
    }));
    onReady(await pdfFile(`passport-photos-${count}.pdf`, PAPER_MM.A4, [await jpeg(out)], [places]), count);
  });

  return (
    <div className="card space-y-3">
      <div className="flex gap-2">
        <Picker label="📷 Camera" capture="user" onPick={pick} />
        <Picker label="Gallery" onPick={pick} />
      </div>
      {photo ? <>
        <div className="relative mx-auto w-52">
          <canvas ref={view} width={PHOTO_PX[0]} height={PHOTO_PX[1]} className="w-full cursor-move touch-none rounded border border-slate-300"
            onPointerDown={(e) => { last.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={move} onPointerUp={() => (last.current = undefined)} onPointerCancel={() => (last.current = undefined)} />
          <span aria-hidden className="pointer-events-none absolute top-[10%] left-[22%] h-[62%] w-[56%] rounded-[50%] border-2 border-dashed border-white/80" />
        </div>
        {busy && <p className="text-center text-xs font-semibold text-blue-700">{t("Making the background white…")}</p>}
        {plain && <label className="flex items-center justify-center gap-2 text-sm">
          <input type="checkbox" checked={useWhite} onChange={(e) => setUseWhite(e.target.checked)} /> {t("White background")}
        </label>}
        {note && <p className="text-center text-xs text-amber-700">{t(note)}</p>}
        <label className="block text-sm font-medium">{t("Zoom")}
          <input type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="mt-1 w-full" />
        </label>
        <p className="text-xs text-slate-500">{t("Drag and zoom so that your face fills the dotted oval.")}</p>
      </> : <p className="text-xs text-slate-500">{t("Passport size is 35 × 45 mm. Take a front-facing photo. The background is made white for you.")}</p>}
      <p className="text-sm font-medium">{t("How many photos?")}</p>
      <Pills value={count} onChange={setCount} options={[6, 12, 18]} />
      <button type="button" className="btn-primary w-full" disabled={busy || !photo} onClick={make}>{busy ? t("Preparing…") : t("Add {n} photos to order", { n: count })}</button>
      <Problem text={error} />
    </div>
  );
}
