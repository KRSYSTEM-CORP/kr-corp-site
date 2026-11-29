import "server-only";
import { db } from "@/lib/admin/prisma";
import type { AdminSession } from "@/lib/admin/session";
import { TOO_LATE_MS } from "./publisher";
import { addDays, dayRange, toCaracasParts, weekRange } from "./time";

export async function staffCanApprove(): Promise<boolean> {
  try {
    return (await db.socialSetting.findUnique({ where: { key: "staffCanApprove" } }))?.value === "1";
  } catch {
    return false;
  }
}

export async function canApprove(admin: AdminSession): Promise<boolean> {
  return admin.role === "OWNER" || (await staffCanApprove());
}

const cardSelect = {
  id: true, pieceId: true, kind: true, title: true, status: true, scheduledAt: true, lastError: true, simulated: true, attempts: true, notes: true,
  media: { orderBy: { order: "asc" as const }, select: { publicUrl: true, kind: true, confirmedAt: true } },
} as const;

export async function todayOverview(now = new Date()) {
  const { date } = toCaracasParts(now);
  const { start, end } = dayRange(date);
  const [today, pending, errors, nextUp] = await Promise.all([
    db.socialPost.findMany({ where: { scheduledAt: { gte: start, lt: end } }, orderBy: { scheduledAt: "asc" }, select: cardSelect }),
    db.socialPost.findMany({ where: { status: "PENDIENTE" }, orderBy: { scheduledAt: "asc" }, take: 30, select: cardSelect }),
    db.socialPost.findMany({ where: { status: "ERROR" }, orderBy: { updatedAt: "desc" }, take: 20, select: cardSelect }),
    db.socialPost.findFirst({ where: { status: { in: ["APROBADO", "PROGRAMADO"] }, scheduledAt: { gte: new Date(now.getTime() - TOO_LATE_MS) } }, orderBy: { scheduledAt: "asc" }, select: cardSelect }),
  ]);
  return { date, today, pending, errors, nextUp };
}

export async function weekPosts(monday: string, filter: { status?: string; kind?: string }) {
  const { start, end } = weekRange(monday);
  return db.socialPost.findMany({
    where: {
      scheduledAt: { gte: start, lt: end },
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.kind ? { kind: filter.kind as never } : {}),
    },
    orderBy: { scheduledAt: "asc" },
    select: cardSelect,
  });
}

export async function postDetail(id: string) {
  return db.socialPost.findUnique({
    where: { id },
    include: { media: { orderBy: { order: "asc" } }, events: { orderBy: { at: "desc" }, take: 60 } },
  });
}

export const weekNav = (monday: string) => ({ prev: addDays(monday, -7), next: addDays(monday, 7) });
