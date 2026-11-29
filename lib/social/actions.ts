"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/admin/prisma";
import { requireAdmin, requireOwner } from "@/lib/admin/session";
import { canApprove } from "./queries";
import { publishNow } from "./store";
import { TOO_LATE_MS } from "./publisher";
import { clientFromEnv } from "./instagram";
import { fromInputValue, weekRange } from "./time";
import { captionIssues, postMediaIssues, sanitizeText, type MediaMeta } from "./validate";
import type { Kind, Status } from "./status";

export type ActionResult = { ok: boolean; msg: string };
const ok = (msg: string): ActionResult => ({ ok: true, msg });
const no = (msg: string): ActionResult => ({ ok: false, msg });

function refresh(id?: string) {
  revalidatePath("/admin/redes", "layout");
  if (id) revalidatePath(`/admin/redes/pieza/${id}`);
}

async function gate() {
  const admin = await requireAdmin();
  return { admin, allowed: await canApprove(admin) };
}
const DENIED = "No tienes permiso para esto. El dueño puede habilitarlo en «Conexión».";

/** Cambio de estado atómico: solo se aplica si la pieza sigue en uno de los estados de origen. */
async function move(id: string, from: Status[], data: Record<string, unknown>, actor: string, action: string, detail?: string) {
  const r = await db.socialPost.updateMany({ where: { id, status: { in: from } }, data: data as never });
  if (r.count !== 1) return false;
  await db.socialEvent.create({ data: { postId: id, actor, action, detail: detail?.slice(0, 500) } });
  return true;
}

async function checkReady(id: string): Promise<{ problems: string[]; post: { scheduledAt: Date } | null }> {
  const post = await db.socialPost.findUnique({ where: { id }, include: { media: { orderBy: { order: "asc" } } } });
  if (!post) return { problems: ["La pieza no existe."], post: null };
  const metas: MediaMeta[] = post.media.map((m) => ({ mime: m.mime, sizeBytes: m.sizeBytes, width: m.width, height: m.height, durationMs: m.durationMs }));
  const problems = [...postMediaIssues(post.kind as Kind, metas), ...captionIssues(post.caption)];
  if (post.media.some((m) => !m.confirmedAt)) problems.push("La subida de los archivos no está confirmada.");
  if (post.scheduledAt.getTime() < Date.now() - TOO_LATE_MS) problems.push("La hora programada ya pasó hace mucho: cambia la fecha o usa «Publicar ahora».");
  return { problems, post };
}

export async function approvePost(id: string): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const { problems } = await checkReady(id);
  if (problems.length) return no(problems.join(" "));
  const done = await move(id, ["PENDIENTE"], { status: "APROBADO", approvedBy: admin.name, approvedAt: new Date(), attempts: 0, lastError: null, nextAttemptAt: null, rejectReason: null }, admin.name, "aprobar");
  refresh(id);
  return done ? ok("Aprobada. Saldrá sola a la hora programada.") : no("La pieza cambió de estado; actualiza la pantalla.");
}

export async function rejectPost(id: string, reason: string): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const why = sanitizeText(reason, 500);
  if (!why) return no("Escribe el motivo del rechazo.");
  const done = await move(id, ["PENDIENTE", "APROBADO", "PROGRAMADO", "ERROR"], { status: "RECHAZADO", rejectReason: why, nextAttemptAt: null }, admin.name, "rechazar", why);
  refresh(id);
  return done ? ok("Rechazada.") : no("No se pudo: la pieza ya cambió de estado.");
}

export async function requestChanges(id: string, note: string): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const text = sanitizeText(note, 1000);
  if (!text) return no("Escribe qué quieres que cambie.");
  const done = await move(id, ["PENDIENTE", "RECHAZADO"], { status: "BORRADOR", notes: text }, admin.name, "cambios", text);
  refresh(id);
  return done ? ok("Nota enviada. El asistente verá qué cambiar.") : no("No se pudo: la pieza ya cambió de estado.");
}

export async function pausePost(id: string): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const done = await move(id, ["APROBADO", "PROGRAMADO", "ERROR"], { status: "PENDIENTE", nextAttemptAt: null }, admin.name, "pausar");
  refresh(id);
  return done ? ok("Pausada: no saldrá hasta que la vuelvas a aprobar.") : no("No se pudo pausar (quizá ya se está publicando).");
}

export async function reopenPost(id: string): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const done = await move(id, ["RECHAZADO"], { status: "PENDIENTE", rejectReason: null }, admin.name, "reabrir");
  refresh(id);
  return done ? ok("Vuelve a estar por aprobar.") : no("No se pudo reabrir.");
}

export async function retryPost(id: string): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const { problems } = await checkReady(id);
  if (problems.length) return no(problems.join(" "));
  const done = await move(id, ["ERROR"], { status: "APROBADO", attempts: 0, lastError: null, nextAttemptAt: null, containerId: null }, admin.name, "reintentar");
  refresh(id);
  return done ? ok("Se reintentará en la próxima corrida (máx. 5 min).") : no("No se pudo reintentar.");
}

export async function updatePost(id: string, input: { caption: string; scheduledLocal: string }): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const caption = sanitizeText(input.caption);
  const issues = captionIssues(caption);
  if (issues.length) return no(issues.join(" "));
  let when: Date;
  try {
    when = fromInputValue(input.scheduledLocal);
  } catch {
    return no("Fecha u hora inválida.");
  }
  const cur = await db.socialPost.findUnique({ where: { id }, select: { status: true } });
  if (!cur || cur.status === "PUBLICADO" || cur.status === "PUBLICANDO") return no("Esta pieza ya no se puede editar.");
  // Editar una pieza aprobada la devuelve a «por aprobar»: lo que sale es lo que viste.
  const back = cur.status === "APROBADO" || cur.status === "PROGRAMADO" || cur.status === "ERROR";
  await db.socialPost.update({ where: { id }, data: { caption, scheduledAt: when, ...(back ? { status: "PENDIENTE", nextAttemptAt: null } : {}) } });
  await db.socialEvent.create({ data: { postId: id, actor: admin.name, action: "editar", detail: back ? "Texto/fecha editados; vuelve a «por aprobar»." : "Texto/fecha editados." } });
  refresh(id);
  return ok(back ? "Guardado. Como estaba aprobada, vuelve a «por aprobar»." : "Guardado.");
}

export async function approveWeek(monday: string): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const { start, end } = weekRange(monday);
  const posts = await db.socialPost.findMany({ where: { status: "PENDIENTE", scheduledAt: { gte: start, lt: end } }, select: { id: true } });
  let approved = 0;
  const skipped: string[] = [];
  for (const p of posts) {
    const { problems, post } = await checkReady(p.id);
    if (problems.length || !post) { skipped.push(p.id); continue; }
    if (await move(p.id, ["PENDIENTE"], { status: "APROBADO", approvedBy: admin.name, approvedAt: new Date(), attempts: 0, lastError: null, nextAttemptAt: null }, admin.name, "aprobar", "Aprobación de la semana")) approved++;
  }
  refresh();
  return ok(`${approved} aprobada(s)${skipped.length ? `; ${skipped.length} con problemas quedaron por aprobar (ábrelas para ver por qué)` : ""}.`);
}

export async function publishNowAction(id: string): Promise<ActionResult> {
  const { admin, allowed } = await gate();
  if (!allowed) return no(DENIED);
  const { problems } = await checkReady(id);
  const real = problems.filter((p) => !p.startsWith("La hora programada"));
  if (real.length) return no(real.join(" "));
  const cur = await db.socialPost.findUnique({ where: { id }, select: { status: true } });
  if (!cur || !["PENDIENTE", "APROBADO", "PROGRAMADO", "ERROR"].includes(cur.status)) return no("Esta pieza no se puede publicar ahora.");
  await db.socialEvent.create({ data: { postId: id, actor: admin.name, action: "publicar ahora" } });
  const outcome = await publishNow(id);
  refresh(id);
  const texts: Record<string, string> = {
    published: "Publicada en Instagram.",
    simulated: "Modo seco: se marcó como simulada, NO salió a Instagram (faltan las credenciales).",
    waiting: "Instagram sigue procesando el archivo; se publicará sola en unos minutos.",
    retry: "Falló; se reintentará. Mira el detalle de errores.",
    error: "Falló. Mira el detalle del error.",
    skipped: "Otro proceso ya la está publicando.",
  };
  return outcome === "published" || outcome === "simulated" || outcome === "waiting" ? ok(texts[outcome]) : no(texts[outcome]);
}

export async function setStaffCanApprove(value: boolean): Promise<ActionResult> {
  await requireOwner();
  await db.socialSetting.upsert({ where: { key: "staffCanApprove" }, update: { value: value ? "1" : "0" }, create: { key: "staffCanApprove", value: value ? "1" : "0" } });
  refresh();
  return ok(value ? "El equipo (STAFF) ahora puede aprobar." : "Solo el dueño puede aprobar.");
}

export type ConnectionResult = {
  ok: boolean;
  msg: string;
  info?: { valid: boolean; scopes: string[]; missingScopes: string[]; expiresAt: string | null; dataAccessExpiresAt: string | null; account: { username: string; name?: string; followers?: number } | null; error?: string };
};

/** Botón de prueba: valida el token y lee la cuenta. No publica nada. */
export async function testConnection(): Promise<ConnectionResult> {
  await requireOwner();
  const client = clientFromEnv();
  if (!client) return { ok: false, msg: "Modo seco: faltan IG_USER_ID o IG_ACCESS_TOKEN en Vercel. Nada se publicará en Instagram." };
  try {
    const appId = process.env.META_APP_ID;
    const secret = process.env.META_APP_SECRET;
    const i = await client.connectionInfo(appId && secret ? { id: appId, secret } : undefined);
    return {
      ok: i.valid && i.missingScopes.length === 0 && !!i.account,
      msg: !i.valid ? "El token no es válido o venció." : i.missingScopes.length ? `Faltan permisos: ${i.missingScopes.join(", ")}.` : "Conexión correcta. No se publicó nada.",
      info: { valid: i.valid, scopes: i.scopes, missingScopes: i.missingScopes, expiresAt: i.expiresAt?.toISOString() ?? null, dataAccessExpiresAt: i.dataAccessExpiresAt?.toISOString() ?? null, account: i.account, error: i.error },
    };
  } catch (e) {
    return { ok: false, msg: e instanceof Error ? e.message : "No se pudo comprobar la conexión." };
  }
}
