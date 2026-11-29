import "server-only";
import { db } from "@/lib/admin/prisma";
import type { MediaStorage } from "./storage";
import { newObjectKey } from "./storage";
import { IngestSchema, CompleteSchema, captionIssues, postMediaIssues, sanitizeLine, sanitizeText, isVideoMime } from "./validate";

export class IngestError extends Error {
  constructor(message: string, readonly status: number, readonly details?: string[]) {
    super(message);
  }
}

const SHA_MAX_BYTES = 120 * 1024 * 1024;

export async function ingestPost(raw: unknown, storage: MediaStorage) {
  const parsed = IngestSchema.safeParse(raw);
  if (!parsed.success) throw new IngestError("Datos inválidos", 422, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  const d = parsed.data;
  const caption = sanitizeText(d.caption);
  const problems = [...postMediaIssues(d.kind, d.media), ...captionIssues(caption)];
  if (problems.length) throw new IngestError("La pieza no cumple las reglas de Instagram", 422, problems);

  const existing = await db.socialPost.findUnique({ where: { pieceId: d.pieceId }, select: { id: true, status: true } });
  if (existing && (existing.status === "PUBLICADO" || existing.status === "PUBLICANDO")) {
    throw new IngestError(`La pieza ${d.pieceId} ya está ${existing.status === "PUBLICADO" ? "publicada" : "publicándose"}; no se puede reemplazar.`, 409);
  }

  const media = d.media.map((m, order) => {
    const objectKey = newObjectKey(d.pieceId, order, m.mime);
    return { order, objectKey, m };
  });
  const data = {
    kind: d.kind,
    title: sanitizeLine(d.title, 300),
    caption,
    scheduledAt: new Date(d.scheduledAt),
    weekLabel: d.weekLabel ? sanitizeLine(d.weekLabel, 60) : null,
    notes: d.notes ? sanitizeText(d.notes, 2000) : null,
    status: "PENDIENTE" as const,
    rejectReason: null,
    lastError: null,
    attempts: 0,
    containerId: null,
    nextAttemptAt: null,
    lockedAt: null,
  };
  const post = await db.$transaction(async (tx) => {
    const p = existing
      ? await tx.socialPost.update({ where: { id: existing.id }, data: { ...data, approvedAt: null, approvedBy: null } })
      : await tx.socialPost.create({ data: { ...data, pieceId: d.pieceId } });
    await tx.socialMedia.deleteMany({ where: { postId: p.id } });
    await tx.socialMedia.createMany({
      data: media.map(({ order, objectKey, m }) => ({
        postId: p.id,
        order,
        kind: isVideoMime(m.mime) ? ("VIDEO" as const) : ("IMAGE" as const),
        objectKey,
        publicUrl: storage.publicUrl(objectKey),
        mime: m.mime,
        sizeBytes: m.sizeBytes,
        width: m.width ?? null,
        height: m.height ?? null,
        durationMs: m.durationMs ?? null,
        sha256: m.sha256?.toLowerCase() ?? null,
      })),
    });
    await tx.socialEvent.create({ data: { postId: p.id, actor: "asistente", action: existing ? "actualizó" : "ingreso", detail: `${d.media.length} archivo(s); a la espera de la subida` } });
    return p;
  });
  const uploads = await Promise.all(
    media.map(async ({ order, objectKey, m }) => {
      const put = await storage.presignPut(objectKey, m.mime, m.sizeBytes);
      return { order, objectKey, uploadUrl: put.url, headers: put.headers, publicUrl: storage.publicUrl(objectKey) };
    }),
  );
  return { post: { id: post.id, pieceId: post.pieceId, status: post.status }, uploads };
}

export async function completeUploads(raw: unknown, storage: MediaStorage) {
  const parsed = CompleteSchema.safeParse(raw);
  if (!parsed.success) throw new IngestError("Datos inválidos", 422, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  const { pieceId, files } = parsed.data;
  const post = await db.socialPost.findUnique({ where: { pieceId }, include: { media: { orderBy: { order: "asc" } } } });
  if (!post) throw new IngestError("Pieza no encontrada", 404);
  const shaByOrder = new Map((files ?? []).map((f) => [f.order, f.sha256?.toLowerCase()]));
  const report: { order: number; ok: boolean; problem?: string; shaChecked: boolean }[] = [];
  for (const m of post.media) {
    const h = await storage.head(m.objectKey);
    if (!h.exists) { report.push({ order: m.order, ok: false, problem: "El archivo no está en el almacenamiento.", shaChecked: false }); continue; }
    if (h.sizeBytes !== m.sizeBytes) { report.push({ order: m.order, ok: false, problem: `Tamaño distinto (${h.sizeBytes} en vez de ${m.sizeBytes}).`, shaChecked: false }); continue; }
    const expected = shaByOrder.get(m.order) ?? m.sha256 ?? undefined;
    let shaChecked = false;
    if (expected) {
      const got = await storage.sha256(m.objectKey, SHA_MAX_BYTES);
      if (got !== null) {
        shaChecked = true;
        if (got !== expected) { report.push({ order: m.order, ok: false, problem: "El contenido no coincide con el sha256 enviado.", shaChecked }); continue; }
      }
    }
    await db.socialMedia.update({ where: { id: m.id }, data: { confirmedAt: new Date(), sha256: expected ?? m.sha256 } });
    report.push({ order: m.order, ok: true, shaChecked });
  }
  const ready = report.length === post.media.length && report.every((r) => r.ok);
  await db.socialEvent.create({ data: { postId: post.id, actor: "asistente", action: ready ? "subida completa" : "subida incompleta", detail: report.filter((r) => !r.ok).map((r) => `#${r.order}: ${r.problem}`).join(" ") || undefined } });
  return { pieceId, ready, files: report };
}

/** Piezas con cambios pedidos o rechazadas, para que el asistente las lea. */
export async function feedbackForAssistant() {
  const rows = await db.socialPost.findMany({
    where: { OR: [{ status: "RECHAZADO" }, { status: "BORRADOR", notes: { not: null } }] },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: { pieceId: true, status: true, notes: true, rejectReason: true, scheduledAt: true, title: true },
  });
  return rows;
}
