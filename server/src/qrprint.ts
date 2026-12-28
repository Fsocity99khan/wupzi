// The shop's printable QR poster and business cards, in the Wupzi theme.
import PDFKit from "pdfkit";

// The logo, same shapes as client/src/brand.tsx.
const SQUARE = "M266 116H426C525 116 576 180 576 266V425C576 517 520 575 426 575H266C172 575 116 517 116 425V266C116 180 172 116 266 116Z";
const W = "M210 246H266L293 365L323 246H368L398 365L425 246H481L426 435H376L345 329L314 435H264Z";
const UPZI = "M596 294H650V375C650 391 656 398 668 398C681 398 687 389 687 374V294H737V435H689V413C679 430 665 437 646 437C614 437 596 417 596 382ZM753 294H802V318C811 301 825 293 843 293C876 293 898 322 898 365C898 409 875 437 842 437C825 437 812 430 803 416V486H753ZM825 331C811 331 802 344 802 365C802 386 811 399 825 399C839 399 848 386 848 365C848 344 839 331 825 331ZM907 294H1030V325L964 398H1030V435H905V407L973 331H907ZM1045 294H1095V435H1045ZM1070 235C1084 235 1095 245 1095 258C1095 270 1084 280 1070 280C1056 280 1045 270 1045 258C1045 245 1056 235 1070 235Z";

const NAVY = "#0d1220", INDIGO = "#6366ff", MINT = "#00d4a0";
type Doc = InstanceType<typeof PDFKit>;
/** Dark is the brand look. Light uses far less ink. */
const theme = (light: boolean) => light
  ? { page: "#ffffff", text: NAVY, muted: "#475569", accent: "#047857", line: "#cbd5e1" }
  : { page: NAVY, text: "#ffffff", muted: "#94a3b8", accent: "#34d399", line: "#334155" };

const gradient = (doc: Doc, x1: number, y1: number, x2: number, y2: number) =>
  doc.linearGradient(x1, y1, x2, y2).stop(0, INDIGO).stop(1, MINT);

function logo(doc: Doc, x: number, y: number, height: number, colour: string) {
  doc.save().translate(x, y).scale(height / 460).translate(-116, -116);
  doc.path(SQUARE).fill(gradient(doc, 116, 116, 576, 575));
  doc.path(W).fill(NAVY);
  doc.path(UPZI).fillColor(colour).fill("even-odd");
  doc.restore();
}
const logoWidth = (height: number) => (height * 980) / 460;

/** The QR code always sits dark on white with a clear margin, so any phone can read it. */
function qrPanel(doc: Doc, png: Buffer, x: number, y: number, size: number) {
  const pad = size * 0.07;
  doc.roundedRect(x - 3, y - 3, size + 6, size + 6, size * 0.09).fill(gradient(doc, x, y, x + size, y + size));
  doc.roundedRect(x, y, size, size, size * 0.08).fill("#ffffff");
  doc.image(png, x + pad, y + pad, { width: size - 2 * pad });
}

export function poster(doc: Doc, png: Buffer, shopName: string, url: string, light = false) {
  const t = theme(light), width = doc.page.width, height = doc.page.height;
  const centre = (text: string, y: number, size: number, colour: string, font = "Helvetica") =>
    doc.font(font).fontSize(size).fillColor(colour).text(text, 40, y, { width: width - 80, align: "center" });

  doc.rect(0, 0, width, height).fill(t.page);
  doc.rect(0, 0, width, 10).fill(gradient(doc, 0, 0, width, 0));
  logo(doc, (width - logoWidth(62)) / 2, 46, 62, t.text);

  // Built-in PDF fonts are Latin only.
  doc.font("Helvetica-Bold").fontSize(30).fillColor(t.text)
    .text(shopName, 40, 134, { width: width - 80, height: 68, align: "center", ellipsis: true });
  centre("Scan. Upload. Print.", 208, 22, t.accent, "Helvetica-Bold");
  qrPanel(doc, png, (width - 320) / 2, 250, 320);

  const column = (width - 80) / 3;
  [["Scan", "Open your camera"], ["Upload", "Choose your files"], ["Collect", "Get your prints"]].forEach(([title, detail], i) => {
    const x = 40 + i * column, mid = x + column / 2;
    doc.circle(mid, 614, 15).fill(gradient(doc, mid - 15, 599, mid + 15, 629));
    doc.font("Helvetica-Bold").fontSize(14).fillColor(NAVY).text(String(i + 1), x, 609, { width: column, align: "center" });
    doc.fontSize(15).fillColor(t.text).text(title, x, 640, { width: column, align: "center" });
    doc.font("Helvetica").fontSize(10).fillColor(t.muted).text(detail, x, 660, { width: column, align: "center" });
  });

  doc.moveTo(70, 696).lineTo(width - 70, 696).lineWidth(0.8).stroke(t.line);
  centre("Documents   |   Mini print   |   ID card copy   |   Passport photo", 712, 12, t.text, "Helvetica-Bold");
  centre("No app. No sharing your WhatsApp number.", 736, 11, t.muted);
  centre(url, height - 50, 9, t.muted);
}

/** Ten business cards (90 x 55 mm) on one A4 sheet, to cut out. */
export function cards(doc: Doc, png: Buffer, shopName: string) {
  const mm = 72 / 25.4, cw = 90 * mm, ch = 55 * mm;
  const t = theme(false);
  const left = (doc.page.width - 2 * cw) / 2, top = (doc.page.height - 5 * ch) / 2;
  for (let i = 0; i < 10; i++) {
    const x = left + (i % 2) * cw, y = top + Math.floor(i / 2) * ch, textWidth = cw - 138;
    doc.rect(x, y, cw, ch).fill(t.page);
    doc.rect(x, y, cw, 4).fill(gradient(doc, x, y, x + cw, y));
    logo(doc, x + 14, y + 17, 20, t.text);
    doc.font("Helvetica-Bold").fontSize(12).fillColor(t.text).text(shopName, x + 14, y + 49, { width: textWidth, height: 30, ellipsis: true });
    doc.fontSize(9.5).fillColor(t.accent).text("Scan. Upload. Print.", x + 14, y + 87, { width: textWidth });
    doc.font("Helvetica").fontSize(7.5).fillColor(t.muted).text("Send files from your phone. No app, no WhatsApp number.", x + 14, y + 105, { width: textWidth });
    qrPanel(doc, png, x + cw - 114, y + (ch - 100) / 2, 100);
    doc.rect(x, y, cw, ch).lineWidth(0.5).stroke("#94a3b8"); // cut line
  }
}
