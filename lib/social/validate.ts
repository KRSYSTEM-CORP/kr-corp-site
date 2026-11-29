// Validaciones y saneado del módulo Redes (puras).
import { createHash, timingSafeEqual } from "crypto";
import { z } from "zod";
import { KINDS, type Kind } from "./status";

export const MAX_CAPTION = 2200;
export const MAX_HASHTAGS = 30;
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_CAROUSEL_ITEMS = 10;
export const IMAGE_MIMES = ["image/jpeg"] as const; // Instagram solo acepta JPEG por la API
export const VIDEO_MIMES = ["video/mp4", "video/quicktime"] as const;

/** Quita caracteres de control y espacios sobrantes; normaliza saltos de línea. */
export function sanitizeText(s: string, max = MAX_CAPTION): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim()
    .slice(0, max);
}
export const sanitizeLine = (s: string, max = 120) => sanitizeText(s, max).replace(/\s*\n\s*/g, " ");

export function countHashtags(text: string): number {
  return (text.match(/(?:^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;
}

export function captionIssues(text: string): string[] {
  const out: string[] = [];
  if (text.length > MAX_CAPTION) out.push(`El texto pasa de ${MAX_CAPTION} caracteres (${text.length}).`);
  const h = countHashtags(text);
  if (h > MAX_HASHTAGS) out.push(`Hay ${h} hashtags; Instagram permite máximo ${MAX_HASHTAGS}.`);
  return out;
}

export type MediaMeta = { mime: string; sizeBytes: number; width?: number | null; height?: number | null; durationMs?: number | null };
export const isVideoMime = (m: string) => (VIDEO_MIMES as readonly string[]).includes(m);
export const isImageMime = (m: string) => (IMAGE_MIMES as readonly string[]).includes(m);

const ratioOf = (m: MediaMeta) => (m.width && m.height ? m.width / m.height : null);

/** Devuelve los problemas de un archivo según el tipo de pieza (lista vacía = válido). */
export function mediaIssues(kind: Kind, m: MediaMeta, label = "El archivo"): string[] {
  const out: string[] = [];
  const video = isVideoMime(m.mime);
  if (!video && !isImageMime(m.mime)) return [`${label}: tipo ${m.mime} no permitido (usa JPG, MP4 o MOV).`];
  if (video && m.sizeBytes > MAX_VIDEO_BYTES) out.push(`${label}: el video pesa más de 300 MB.`);
  if (!video && m.sizeBytes > MAX_IMAGE_BYTES) out.push(`${label}: la imagen pesa más de 8 MB.`);
  if (m.sizeBytes <= 0) out.push(`${label}: está vacío.`);
  if ((kind === "REEL") && !video) out.push(`${label}: un Reel necesita video.`);
  if (kind === "POST" && video) out.push(`${label}: una publicación sencilla lleva imagen (usa Reel o Carrusel para video).`);
  const r = ratioOf(m);
  if (r !== null) {
    if (kind === "REEL" || kind === "STORY") {
      if (r < 0.5 || r > 0.64) out.push(`${label}: debe ser vertical 9:16 (tiene ${m.width}×${m.height}).`);
    } else if (r < 0.79 || r > 1.92) {
      out.push(`${label}: la proporción debe estar entre 4:5 y 1.91:1 (tiene ${m.width}×${m.height}).`);
    }
  }
  if (video && m.durationMs != null) {
    const s = m.durationMs / 1000;
    if (kind === "REEL" && (s < 3 || s > 900)) out.push(`${label}: un Reel dura de 3 s a 15 min (dura ${s.toFixed(0)} s).`);
    if (kind === "STORY" && s > 60) out.push(`${label}: una historia en video dura máximo 60 s.`);
  }
  return out;
}

/** Validación del conjunto de archivos de una pieza. */
export function postMediaIssues(kind: Kind, files: MediaMeta[]): string[] {
  const out: string[] = [];
  if (files.length === 0) return ["La pieza no tiene archivos."];
  if (kind === "CAROUSEL") {
    if (files.length < 2 || files.length > MAX_CAROUSEL_ITEMS) out.push(`Un carrusel lleva de 2 a ${MAX_CAROUSEL_ITEMS} archivos (trae ${files.length}).`);
    const rs = files.map(ratioOf).filter((x): x is number => x !== null);
    if (rs.length > 1 && Math.max(...rs) - Math.min(...rs) > 0.02) out.push("Todas las láminas del carrusel deben tener la misma proporción.");
  } else if (files.length !== 1) {
    out.push(`Una pieza de tipo ${kind} lleva exactamente 1 archivo (trae ${files.length}).`);
  }
  files.forEach((f, i) => out.push(...mediaIssues(kind, f, `Archivo ${i + 1}`)));
  return out;
}

export const PIECE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;

export const IngestSchema = z.object({
  pieceId: z.string().regex(PIECE_ID, "pieceId inválido"),
  kind: z.enum(KINDS),
  title: z.string().min(1).max(300),
  caption: z.string().max(10000).default(""),
  scheduledAt: z.string().refine((s) => !Number.isNaN(Date.parse(s)), "scheduledAt debe ser una fecha ISO"),
  weekLabel: z.string().max(60).optional(),
  notes: z.string().max(2000).optional(),
  media: z
    .array(
      z.object({
        mime: z.string().max(60),
        sizeBytes: z.number().int().positive().max(MAX_VIDEO_BYTES),
        sha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
        width: z.number().int().positive().max(20000).optional(),
        height: z.number().int().positive().max(20000).optional(),
        durationMs: z.number().int().positive().max(3 * 3600_000).optional(),
      }),
    )
    .min(1)
    .max(MAX_CAROUSEL_ITEMS),
});
export type IngestInput = z.infer<typeof IngestSchema>;

export const CompleteSchema = z.object({
  pieceId: z.string().regex(PIECE_ID),
  files: z.array(z.object({ order: z.number().int().min(0).max(20), sha256: z.string().regex(/^[a-f0-9]{64}$/i).optional() })).optional(),
});

/** Comparación en tiempo constante de dos secretos (sin filtrar la longitud). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Autoriza un encabezado «Authorization: Bearer …» contra un secreto del entorno. */
export function bearerOk(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16) return false;
  const m = /^Bearer\s+(.+)$/i.exec(header ?? "");
  return !!m && safeEqual(m[1].trim(), secret);
}

/** Limitador simple por instancia (ventana de 1 minuto). */
export function makeLimiter(max: number) {
  const hits = new Map<string, { n: number; t: number }>();
  return (key: string, now = Date.now()): boolean => {
    const h = hits.get(key);
    if (!h || now - h.t > 60_000) {
      hits.set(key, { n: 1, t: now });
      if (hits.size > 2000) hits.clear();
      return false;
    }
    return ++h.n > max;
  };
}
