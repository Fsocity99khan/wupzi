// Builds print-ready PDF sheets on the customer's phone, so the shop only has to press Print.
export const PAPER_MM: Record<string, [number, number]> = { A4: [210, 297], A3: [297, 420], Legal: [215.9, 355.6] };

export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(w); c.height = Math.round(h);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  return [c, g] as const;
}

/** Reads a photo the right way up and no larger than needed. */
export async function loadPhoto(file: Blob, max = 2000) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
    .catch(() => { throw new Error("This photo could not be opened. Please use a JPG or PNG."); });
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const [c, g] = canvas(bitmap.width * k, bitmap.height * k);
  g.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return c;
}

export const jpeg = async (c: HTMLCanvasElement) =>
  new Uint8Array(await (await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not create the image"))), "image/jpeg", 0.88))).arrayBuffer());

/** Position and size in millimetres, measured from the top left of the sheet. */
export interface Placed { image: number; x: number; y: number; w: number; h: number; cut?: boolean }

export async function pdfFile(name: string, paper: [number, number], images: Uint8Array[], pages: Placed[][]) {
  const { PDFDocument, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const embedded = await Promise.all(images.map((i) => doc.embedJpg(i)));
  const pt = (mm: number) => (mm * 72) / 25.4;
  for (const items of pages) {
    const page = doc.addPage([pt(paper[0]), pt(paper[1])]);
    for (const p of items) {
      const box = { x: pt(p.x), y: pt(paper[1] - p.y - p.h), width: pt(p.w), height: pt(p.h) };
      page.drawImage(embedded[p.image], box);
      if (p.cut) page.drawRectangle({ ...box, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.4 });
    }
  }
  return new File([(await doc.save()) as BlobPart], name, { type: "application/pdf" });
}
