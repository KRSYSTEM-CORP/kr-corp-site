// Publicador: toma piezas aprobadas cuya hora llegó y las publica en Instagram.
// Trabaja contra una «store» (Prisma en producción, memoria en pruebas) para poder probar la idempotencia.
import { GraphClient, GraphError } from "./instagram";
import type { MediaStorage } from "./storage";
import { MAX_ATTEMPTS, backoffMs, type Kind, type Status } from "./status";
import { captionIssues, postMediaIssues } from "./validate";

export const STALE_LOCK_MS = 10 * 60_000;
export const TOO_LATE_MS = 6 * 3600_000; // una pieza aprobada con más de 6 h de retraso no sale sola

export type MediaRow = { id: string; order: number; mime: string; sizeBytes: number; width: number | null; height: number | null; durationMs: number | null; publicUrl: string; containerId: string | null; confirmedAt: Date | null };
export type PostRow = { id: string; pieceId: string; kind: Kind; caption: string; scheduledAt: Date; status: Status; attempts: number; containerId: string | null; externalId: string | null; media: MediaRow[] };
export type PostPatch = Partial<{ status: Status; attempts: number; containerId: string | null; externalId: string | null; permalink: string | null; publishedAt: Date | null; lastError: string | null; nextAttemptAt: Date | null; lockedAt: Date | null; simulated: boolean }>;

export interface PublisherStore {
  findDue(now: Date, limit: number): Promise<string[]>;
  /** Toma la pieza con una actualización condicional; null si otro proceso se adelantó. */
  claim(id: string, now: Date): Promise<PostRow | null>;
  save(id: string, patch: PostPatch): Promise<void>;
  saveMedia(mediaId: string, patch: { containerId: string | null }): Promise<void>;
  event(id: string, action: string, detail?: string): Promise<void>;
}

export type Outcome = "published" | "simulated" | "waiting" | "retry" | "error" | "skipped";
export type PublishDeps = { client: GraphClient | null; storage: MediaStorage | null; now?: () => Date; budgetMs?: number };

const clip = (s: string, n = 400) => s.slice(0, n);

export async function publishOne(store: PublisherStore, id: string, deps: PublishDeps): Promise<Outcome> {
  const now = (deps.now ?? (() => new Date()))();
  const post = await store.claim(id, now);
  if (!post) return "skipped"; // otro proceso la tiene o aún no toca
  const fail = async (message: string, retryable: boolean, resetContainers = false): Promise<Outcome> => {
    const attempts = post.attempts + 1;
    const willRetry = retryable && attempts < MAX_ATTEMPTS;
    await store.save(post.id, {
      attempts,
      lastError: clip(message),
      lockedAt: null,
      status: willRetry ? "APROBADO" : "ERROR",
      nextAttemptAt: willRetry ? new Date(now.getTime() + backoffMs(attempts)) : null,
      ...(resetContainers ? { containerId: null } : {}),
    });
    if (resetContainers) for (const m of post.media) await store.saveMedia(m.id, { containerId: null });
    await store.event(post.id, "intento", `Intento ${attempts}/${MAX_ATTEMPTS} falló: ${clip(message)}${willRetry ? " (se reintentará)" : ""}`);
    return willRetry ? "retry" : "error";
  };

  try {
    // 1. Validación previa: nada sale sin archivos confirmados, en nuestro dominio y con el formato correcto.
    const media = [...post.media].sort((a, b) => a.order - b.order);
    const problems: string[] = [];
    if (media.some((m) => !m.confirmedAt)) problems.push("Hay archivos sin confirmar (la subida no terminó).");
    if (deps.storage && media.some((m) => !deps.storage!.owns(m.publicUrl))) problems.push("Un archivo no está en el almacenamiento autorizado.");
    problems.push(...postMediaIssues(post.kind, media), ...captionIssues(post.caption));
    if (problems.length) return await fail(problems.join(" "), false);

    // 2. Modo seco: no hay credenciales, se simula.
    if (!deps.client) {
      await store.save(post.id, { status: "PUBLICADO", simulated: true, externalId: `SIMULADO-${post.pieceId}`, publishedAt: now, lockedAt: null, lastError: null, nextAttemptAt: null });
      await store.event(post.id, "publicado", "Modo seco: faltan IG_USER_ID / IG_ACCESS_TOKEN; no se publicó nada en Instagram.");
      return "simulated";
    }
    const c = deps.client;

    // 3. Idempotencia: si ya tiene id de Instagram, no se vuelve a publicar.
    if (post.externalId) {
      await store.save(post.id, { status: "PUBLICADO", publishedAt: now, lockedAt: null });
      return "published";
    }

    const budget = deps.budgetMs ?? 40_000;
    let parent = post.containerId;
    const childIds: string[] = [];
    if (!parent) {
      if (post.kind === "CAROUSEL") {
        for (const m of media) {
          const vid = m.mime.startsWith("video/");
          const cid = m.containerId ?? (await c.createContainer({ kind: "CAROUSEL_ITEM", ...(vid ? { videoUrl: m.publicUrl } : { imageUrl: m.publicUrl }) }));
          if (!m.containerId) await store.saveMedia(m.id, { containerId: cid });
          childIds.push(cid);
        }
        for (const cid of childIds) if ((await c.waitFinished(cid, { budgetMs: budget / 2 })) === "pending") return await wait(store, post.id, now, "Instagram aún procesa las láminas.");
        parent = await c.createContainer({ kind: "CAROUSEL", children: childIds, caption: post.caption });
      } else {
        const m = media[0];
        const vid = m.mime.startsWith("video/");
        parent = await c.createContainer({
          kind: post.kind,
          ...(vid ? { videoUrl: m.publicUrl } : { imageUrl: m.publicUrl }),
          caption: post.kind === "STORY" ? undefined : post.caption,
        });
      }
      await store.save(post.id, { containerId: parent }); // guardado de inmediato: si se corta, se reanuda sin duplicar
      await store.event(post.id, "contenedor", "Contenedor creado en Instagram.");
    }

    if ((await c.waitFinished(parent, { budgetMs: budget })) === "pending") return await wait(store, post.id, now, "Instagram aún procesa el video.");

    const mediaId = await c.publish(parent);
    await store.save(post.id, { externalId: mediaId, status: "PUBLICADO", publishedAt: now, lockedAt: null, lastError: null, nextAttemptAt: null });
    const link = await c.permalink(mediaId);
    if (link) await store.save(post.id, { permalink: link });
    await store.event(post.id, "publicado", `Publicado en Instagram (${mediaId}).`);
    return "published";
  } catch (e) {
    if (e instanceof GraphError) return fail(e.message, e.retryable, e.resetContainer);
    return fail("Fallo interno al publicar; se reintentará.", true);
  }
}

async function wait(store: PublisherStore, id: string, now: Date, why: string): Promise<Outcome> {
  await store.save(id, { status: "PUBLICANDO", lockedAt: null, nextAttemptAt: new Date(now.getTime() + 30_000) });
  await store.event(id, "espera", why);
  return "waiting";
}

/** Una corrida del cron: hasta `max` piezas, respetando un presupuesto total de tiempo. */
export async function runDue(store: PublisherStore, deps: PublishDeps & { max?: number; totalBudgetMs?: number }) {
  const now = (deps.now ?? (() => new Date()))();
  const ids = await store.findDue(now, deps.max ?? 3);
  const results: { id: string; outcome: Outcome }[] = [];
  const t0 = Date.now();
  for (const id of ids) {
    const left = (deps.totalBudgetMs ?? 50_000) - (Date.now() - t0);
    if (left < 8_000) break;
    results.push({ id, outcome: await publishOne(store, id, { ...deps, budgetMs: Math.min(deps.budgetMs ?? 40_000, left - 5_000) }) });
  }
  return { due: ids.length, results };
}
