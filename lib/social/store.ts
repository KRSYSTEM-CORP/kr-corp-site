import "server-only";
import { db } from "@/lib/admin/prisma";
import type { PostRow, PublisherStore } from "./publisher";
import { STALE_LOCK_MS, TOO_LATE_MS } from "./publisher";
import { clientFromEnv } from "./instagram";
import { getStorage } from "./storage";
import { runDue, publishOne } from "./publisher";

const ACTIVE = ["APROBADO", "PROGRAMADO", "PUBLICANDO"] as const;

/** Condición de «toca publicar» (la misma para listar y para tomar con bloqueo). */
function dueWhere(now: Date) {
  return {
    status: { in: [...ACTIVE] },
    scheduledAt: { lte: now, gte: new Date(now.getTime() - TOO_LATE_MS) },
    AND: [
      { OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
      { OR: [{ lockedAt: null }, { lockedAt: { lt: new Date(now.getTime() - STALE_LOCK_MS) } }] },
    ],
  };
}

export const prismaStore: PublisherStore = {
  async findDue(now, limit) {
    const rows = await db.socialPost.findMany({ where: dueWhere(now), orderBy: { scheduledAt: "asc" }, take: limit, select: { id: true } });
    return rows.map((r) => r.id);
  },
  async claim(id, now) {
    // UPDATE condicional: solo un proceso gana. Los demás obtienen count 0.
    const r = await db.socialPost.updateMany({ where: { id, ...dueWhere(now) }, data: { status: "PUBLICANDO", lockedAt: now } });
    if (r.count !== 1) return null;
    const p = await db.socialPost.findUnique({ where: { id }, include: { media: { orderBy: { order: "asc" } } } });
    return p as unknown as PostRow | null;
  },
  async save(id, patch) {
    await db.socialPost.update({ where: { id }, data: patch });
  },
  async saveMedia(mediaId, patch) {
    await db.socialMedia.update({ where: { id: mediaId }, data: patch });
  },
  async event(id, action, detail) {
    await db.socialEvent.create({ data: { postId: id, actor: "publicador", action, detail: detail?.slice(0, 500) } });
  },
};

function deps() {
  return { client: process.env.SOCIAL_DRY_RUN === "1" ? null : clientFromEnv(), storage: getStorage() };
}
export const dryRun = () => deps().client === null;

export const runCron = () => runDue(prismaStore, { ...deps(), max: 3, totalBudgetMs: 50_000 });

/** «Publicar ahora»: deja la pieza vencida y la publica sin esperar al cron. */
export async function publishNow(id: string) {
  await db.socialPost.update({ where: { id }, data: { scheduledAt: new Date(), nextAttemptAt: null, lockedAt: null, status: "APROBADO" } });
  return publishOne(prismaStore, id, { ...deps(), budgetMs: 45_000 });
}
