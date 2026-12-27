import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import net from "node:net";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import nodemailer from "nodemailer";
import { config } from "./config.js";

export interface Storage {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

export function localStorage(dir: string): Storage {
  const root = resolve(dir);
  const path = (key: string) => {
    const p = resolve(root, key);
    if (!p.startsWith(root + sep)) throw new Error("Invalid storage key");
    return p;
  };
  return {
    async put(key, data) {
      await mkdir(dirname(path(key)), { recursive: true });
      await writeFile(path(key), data);
    },
    get: (key) => readFile(path(key)),
    remove: (key) => rm(path(key), { force: true }),
  };
}

export function s3Storage(c: NonNullable<typeof config.s3>): Storage {
  const s3 = new S3Client({
    region: c.region,
    endpoint: c.endpoint,
    // Backblaze B2 and R2 do not accept every checksum the newer AWS SDK adds by default
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
  });
  return {
    async put(Key, Body, ContentType) {
      await s3.send(new PutObjectCommand({ Bucket: c.bucket, Key, Body, ContentType }));
    },
    async get(Key) {
      const r = await s3.send(new GetObjectCommand({ Bucket: c.bucket, Key }));
      return Buffer.from(await r.Body!.transformToByteArray());
    },
    async remove(Key) {
      await s3.send(new DeleteObjectCommand({ Bucket: c.bucket, Key }));
    },
  };
}

/** Resolves true when clean, false when infected. Throws if the scanner cannot answer. */
export type Scanner = (data: Buffer) => Promise<boolean>;

export function clamavScanner(host: string, port: number): Scanner {
  return (data) =>
    new Promise((res, rej) => {
      const sock = net.connect(port, host);
      let reply = "";
      sock.setTimeout(30_000, () => sock.destroy(new Error("Scanner timeout")));
      sock.on("error", rej);
      sock.on("data", (d) => (reply += d.toString()));
      sock.on("close", () => {
        if (/\bOK\0?$/.test(reply.trim())) res(true);
        else if (reply.includes("FOUND")) res(false);
        else rej(new Error("Scanner error: " + reply));
      });
      sock.on("connect", () => {
        sock.write("zINSTREAM\0");
        for (let i = 0; i < data.length; i += 65536) {
          const chunk = data.subarray(i, i + 65536);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(chunk.length);
          sock.write(len);
          sock.write(chunk);
        }
        sock.write(Buffer.alloc(4));
      });
    });
}

export type Mailer = (to: string, subject: string, text: string) => Promise<void>;

export const defaultMailer: Mailer = async (to, subject, text) => {
  if (config.smtpUrl) {
    await nodemailer.createTransport(config.smtpUrl).sendMail({ from: config.mailFrom, to, subject, text });
  } else if (!config.production) {
    console.log(`[mail to ${to}] ${subject}\n${text}`);
  } else {
    console.error("SMTP_URL is not set; email was not sent");
  }
};
