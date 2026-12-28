const env = process.env;
const num = (v: string | undefined, d: number) => (v ? Number(v) : d);

export const config = {
  production: env.NODE_ENV === "production",
  port: num(env.PORT, 4000),
  appUrl: (env.APP_URL || env.RENDER_EXTERNAL_URL || "http://localhost:5173").replace(/\/$/, ""),
  mongoUri: env.MONGO_URI || "mongodb://127.0.0.1:27017/wupzi",
  trustProxy: num(env.TRUST_PROXY, 0),
  maxFileMb: num(env.MAX_FILE_MB, 20),
  maxFilesPerOrder: num(env.MAX_FILES_PER_ORDER, 15),
  /** Files are deleted this long after an order is completed or cancelled. */
  retentionAfterDoneHours: num(env.RETENTION_AFTER_DONE_HOURS, 24),
  /** Hard limit, whatever the order status. */
  retentionMaxDays: num(env.RETENTION_MAX_DAYS, 7),
  /** Uploads are held in memory, so only a few may run at once. */
  maxParallelUploads: num(env.MAX_PARALLEL_UPLOADS, 6),
  maxParallelUploadsPerIp: num(env.MAX_PARALLEL_UPLOADS_PER_IP, 3),
  /** Upload volume one network may send in 15 minutes. */
  maxIpUploadMb: num(env.MAX_IP_UPLOAD_MB, 300),
  uploadRateLimit: num(env.UPLOAD_RATE_LIMIT, 30),
  /** No charge, no expiry and no order limit. Set FREE_MODE=false to enforce paid plans. */
  freeMode: env.FREE_MODE !== "false",
  freeStorageGb: num(env.FREE_STORAGE_GB, 2),
  /** Upload limit for all shops together. 0 means no limit. */
  storageCapGb: num(env.STORAGE_CAP_GB, 0),
  /** Header the hosting provider sets with the visitor's real IP, e.g. cf-connecting-ip on Render. */
  clientIpHeader: env.CLIENT_IP_HEADER?.toLowerCase(),
  storageDir: env.STORAGE_DIR || "./storage",
  s3: env.S3_BUCKET
    ? {
        bucket: env.S3_BUCKET,
        region: env.S3_REGION || "auto",
        endpoint: env.S3_ENDPOINT || undefined,
        accessKeyId: env.S3_ACCESS_KEY_ID || "",
        secretAccessKey: env.S3_SECRET_ACCESS_KEY || "",
      }
    : null,
  google: env.GOOGLE_REFRESH_TOKEN
    ? { clientId: env.GOOGLE_CLIENT_ID || "", clientSecret: env.GOOGLE_CLIENT_SECRET || "", refreshToken: env.GOOGLE_REFRESH_TOKEN }
    : null,
  clamav: env.CLAMAV_HOST ? { host: env.CLAMAV_HOST, port: num(env.CLAMAV_PORT, 3310) } : null,
  allowUnscanned: env.ALLOW_UNSCANNED === "true",
  smtpUrl: env.SMTP_URL,
  mailFrom: env.MAIL_FROM || "Wupzi <no-reply@wupzi.in>",
};
