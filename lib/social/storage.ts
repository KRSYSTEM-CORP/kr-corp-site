// Almacenamiento de medios detrás de una interfaz (hoy Cloudflare R2 por la API S3).
import { randomBytes, createHash } from "crypto";
import { S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export type HeadResult = { exists: boolean; sizeBytes?: number; mime?: string };

export interface MediaStorage {
  /** URL pública estable del objeto. */
  publicUrl(key: string): string;
  /** ¿Esta URL pertenece a nuestro almacenamiento? (único origen permitido para publicar) */
  owns(url: string): boolean;
  presignPut(key: string, mime: string, sizeBytes: number, expiresSec?: number): Promise<{ url: string; headers: Record<string, string> }>;
  head(key: string): Promise<HeadResult>;
  /** SHA-256 hexadecimal del objeto leyéndolo en flujo; null si pasa de maxBytes. */
  sha256(key: string, maxBytes: number): Promise<string | null>;
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "video/mp4": "mp4", "video/quicktime": "mov" };

/** Clave no adivinable: prefijo aleatorio de 128 bits. La URL pública resultante es estable. */
export function newObjectKey(pieceId: string, order: number, mime: string): string {
  const safe = pieceId.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 30);
  return `social/${randomBytes(16).toString("hex")}/${safe}-${order}.${EXT[mime] ?? "bin"}`;
}

export function r2Configured(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET && env.R2_PUBLIC_BASE_URL);
}

export function createR2Storage(env: NodeJS.ProcessEnv = process.env): MediaStorage {
  const bucket = env.R2_BUCKET!;
  const base = env.R2_PUBLIC_BASE_URL!.replace(/\/+$/, "");
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY! },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return {
    publicUrl: (key) => `${base}/${key}`,
    owns: (url) => url.startsWith(`${base}/`) && !url.includes(".."),
    async presignPut(key, mime, sizeBytes, expiresSec = 900) {
      const url = await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: mime, ContentLength: sizeBytes }), { expiresIn: expiresSec });
      return { url, headers: { "Content-Type": mime } };
    },
    async head(key) {
      try {
        const r = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return { exists: true, sizeBytes: r.ContentLength, mime: r.ContentType };
      } catch (e) {
        const code = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (code === 404 || code === 403) return { exists: false };
        throw e;
      }
    },
    async sha256(key, maxBytes) {
      const h = await this.head(key);
      if (!h.exists || (h.sizeBytes ?? 0) > maxBytes) return null;
      const r = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const hash = createHash("sha256");
      for await (const chunk of r.Body as AsyncIterable<Uint8Array>) hash.update(chunk);
      return hash.digest("hex");
    },
  };
}

/** Almacenamiento en memoria para pruebas y desarrollo. */
export function createMemoryStorage(base = "https://media.test"): MediaStorage & { objects: Map<string, { bytes: Buffer; mime: string }> } {
  const objects = new Map<string, { bytes: Buffer; mime: string }>();
  return {
    objects,
    publicUrl: (key) => `${base}/${key}`,
    owns: (url) => url.startsWith(`${base}/`),
    async presignPut(key, mime) {
      return { url: `${base}/upload/${key}`, headers: { "Content-Type": mime } };
    },
    async head(key) {
      const o = objects.get(key);
      return o ? { exists: true, sizeBytes: o.bytes.length, mime: o.mime } : { exists: false };
    },
    async sha256(key, maxBytes) {
      const o = objects.get(key);
      if (!o || o.bytes.length > maxBytes) return null;
      return createHash("sha256").update(o.bytes).digest("hex");
    },
  };
}

let cached: MediaStorage | null = null;
/** Almacenamiento configurado por entorno; null si faltan variables de R2. */
export function getStorage(): MediaStorage | null {
  if (!r2Configured()) return null;
  return (cached ??= createR2Storage());
}
