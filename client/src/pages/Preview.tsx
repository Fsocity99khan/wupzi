import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { fetchBlob } from "../api";
import { t } from "../i18n";
import { ErrorText } from "../ui";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export async function download(doc: any) {
  const url = URL.createObjectURL(await fetchBlob(doc._id));
  Object.assign(document.createElement("a"), { href: url, download: doc.originalFileName }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Loads the file into a hidden frame and opens the browser print dialog. */
export async function print(doc: any) {
  const url = URL.createObjectURL(await fetchBlob(doc._id));
  document.getElementById("print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "print-frame";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  const run = () => { frame.contentWindow!.focus(); frame.contentWindow!.print(); };
  if (doc.mimeType === "application/pdf") {
    frame.onload = run;
    frame.src = url;
    document.body.append(frame);
  } else {
    document.body.append(frame);
    const d = frame.contentDocument!;
    const style = d.createElement("style");
    style.textContent = "@page{margin:8mm}body{margin:0}img{max-width:100%;max-height:100vh;display:block;margin:auto}";
    const img = d.createElement("img");
    img.onload = run;
    img.src = url;
    d.head.append(style);
    d.body.append(img);
  }
}

export default function Preview({ doc, onClose }: { doc: any; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [pdf, setPdf] = useState<pdfjs.PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const isPdf = doc.mimeType === "application/pdf";

  useEffect(() => {
    let dead = false, made = "";
    (async () => {
      const blob = await fetchBlob(doc._id);
      if (dead) return;
      if (isPdf) {
        const task = pdfjs.getDocument({ data: await blob.arrayBuffer() });
        task.onPassword = (submit: (p: string) => void, reason: number) => {
          const entered = window.prompt(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD
            ? "Wrong password. Try again:" : "This PDF is password protected. Ask the customer for the password:");
          if (entered !== null) return submit(entered);
          setError("This PDF needs a password to preview");
          void task.destroy();
        };
        const loaded = await task.promise;
        if (!dead) setPdf(loaded);
      } else setUrl((made = URL.createObjectURL(blob)));
    })().catch((e) => setError((current) => current || e.message));
    return () => { dead = true; if (made) URL.revokeObjectURL(made); };
  }, [doc._id]);

  useEffect(() => {
    if (!pdf || !canvas.current) return;
    let task: pdfjs.RenderTask | undefined, dead = false;
    pdf.getPage(page).then((p) => {
      if (dead) return;
      const viewport = p.getViewport({ scale: zoom * 1.3 });
      const c = canvas.current!;
      c.width = viewport.width; c.height = viewport.height;
      task = p.render({ canvas: c, viewport });
      task.promise.catch(() => {});
    });
    return () => { dead = true; task?.cancel(); };
  }, [pdf, page, zoom]);

  const fail = (e: Error) => setError(e.message);
  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-slate-900/90 p-3" role="dialog" aria-label="Document preview">
      <div ref={box} className="mx-auto flex h-full w-full max-w-5xl flex-col rounded-xl bg-white">
        <div className="flex flex-wrap items-center gap-2 border-b p-2">
          <p className="mr-auto truncate text-sm font-semibold">{doc.originalFileName}</p>
          {pdf && <>
            <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("‹ Prev")}</button>
            <span className="text-sm">{page} / {pdf.numPages}</span>
            <button className="btn-ghost" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)}>{t("Next ›")}</button>
          </>}
          <button className="btn-ghost" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}>−</button>
          <button className="btn-ghost" aria-label="Zoom in" onClick={() => setZoom(Math.min(3, zoom + 0.25))}>+</button>
          <button className="btn-ghost" onClick={() => box.current?.requestFullscreen?.()}>{t("Full screen")}</button>
          <button className="btn-ghost" onClick={() => download(doc).catch(fail)}>{t("Download")}</button>
          <button className="btn-primary" onClick={() => print(doc).catch(fail)}>{t("Print")}</button>
          <button className="btn-ghost" onClick={onClose}>{t("Close")}</button>
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="flex-1 overflow-auto bg-slate-200 p-4">
          {isPdf ? <canvas ref={canvas} className="mx-auto shadow" />
            : url && <img src={url} alt={doc.originalFileName} className="mx-auto" style={{ width: `${zoom * 100}%`, maxWidth: "none" }} />}
        </div>
      </div>
    </div>
  );
}
