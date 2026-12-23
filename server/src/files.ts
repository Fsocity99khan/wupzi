import { extname } from "node:path";
import { fileTypeFromBuffer } from "file-type";
import { PDFDocument } from "pdf-lib";
import { fail } from "./lib.js";

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/**
 * Accept a file only when its extension, declared MIME type and real content agree.
 * Returns the MIME type to store.
 */
export async function inspectFile(name: string, declared: string, data: Buffer) {
  const ext = extname(name).toLowerCase();
  const mime = MIME[ext];
  if (!mime) fail(415, "Only PDF, JPG, PNG, DOC and DOCX files are accepted");
  if (!data.length) fail(400, "The file is empty");
  if (declared && declared !== "application/octet-stream" && declared !== mime) fail(415, "File type does not match its extension");

  const found = (await fileTypeFromBuffer(data))?.mime;
  let ok: boolean;
  if (ext === ".doc") {
    // Legacy Word is an OLE container that must hold a WordDocument stream.
    ok = data.subarray(0, 8).equals(Buffer.from("d0cf11e0a1b11ae1", "hex")) && data.includes(Buffer.from("WordDocument", "utf16le"));
  } else if (ext === ".docx") {
    ok = data.subarray(0, 4).equals(Buffer.from("504b0304", "hex"))
      && data.includes("[Content_Types].xml") && data.includes("word/document.xml");
    if (ok && data.includes("vbaProject.bin")) fail(415, "Documents containing macros are not accepted");
  } else {
    ok = found === mime;
  }
  if (!ok) fail(415, "File content does not match its extension");

  let pageCount: number | null = mime.startsWith("image/") ? 1 : null;
  if (ext === ".pdf") {
    try {
      pageCount = (await PDFDocument.load(data, { ignoreEncryption: true, updateMetadata: false })).getPageCount();
    } catch { pageCount = null; }
  }
  return { mime, pageCount };
}

export const cleanName = (name: string) =>
  name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").slice(-150) || "file";
