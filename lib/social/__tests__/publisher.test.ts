import { describe, expect, it, vi } from "vitest";
import { GraphClient, GraphError } from "../instagram";
import { publishOne, runDue, type MediaRow, type PostPatch, type PostRow, type PublisherStore, STALE_LOCK_MS, TOO_LATE_MS } from "../publisher";
import { createMemoryStorage } from "../storage";

const NOW = new Date("2026-11-30T23:30:00Z");
const storage = createMemoryStorage();

type Row = PostRow & { lockedAt: Date | null; nextAttemptAt: Date | null; lastError: string | null; simulated?: boolean };

function memStore(rows: Row[]) {
  const events: string[] = [];
  const store: PublisherStore = {
    async findDue(now, limit) {
      return rows.filter((r) => isDue(r, now)).slice(0, limit).map((r) => r.id);
    },
    async claim(id, now) {
      const r = rows.find((x) => x.id === id);
      if (!r || !isDue(r, now)) return null; // la comprobación y el cambio son síncronos: atómico, igual que el UPDATE condicional
      r.status = "PUBLICANDO";
      r.lockedAt = now;
      return structuredClone(r);
    },
    async save(id, patch: PostPatch) {
      Object.assign(rows.find((x) => x.id === id)!, patch);
    },
    async saveMedia(mid, patch) {
      for (const r of rows) for (const m of r.media) if (m.id === mid) m.containerId = patch.containerId;
    },
    async event(_id, action, detail) {
      events.push(`${action}:${detail ?? ""}`);
    },
  };
  return { store, events };
}
function isDue(r: Row, now: Date) {
  return (
    ["APROBADO", "PROGRAMADO", "PUBLICANDO"].includes(r.status) &&
    r.scheduledAt <= now && r.scheduledAt >= new Date(now.getTime() - TOO_LATE_MS) &&
    (!r.nextAttemptAt || r.nextAttemptAt <= now) &&
    (!r.lockedAt || r.lockedAt < new Date(now.getTime() - STALE_LOCK_MS))
  );
}
const media = (n = 1, mime = "video/mp4"): MediaRow[] =>
  Array.from({ length: n }, (_, i) => ({ id: `m${i}`, order: i, mime, sizeBytes: 1000, width: mime.startsWith("video") ? 1080 : 1080, height: mime.startsWith("video") ? 1920 : 1350, durationMs: mime.startsWith("video") ? 20000 : null, publicUrl: `https://media.test/social/x/a-${i}`, containerId: null, confirmedAt: new Date() }));
const post = (o: Partial<Row> = {}): Row => ({ id: "p1", pieceId: "R-001", kind: "REEL", caption: "hola #uno", scheduledAt: new Date(NOW.getTime() - 60_000), status: "APROBADO", attempts: 0, containerId: null, externalId: null, media: media(), lockedAt: null, nextAttemptAt: null, lastError: null, ...o });

function fakeClient(over: Partial<Record<keyof GraphClient, unknown>> = {}) {
  const c = {
    createContainer: vi.fn(async () => "CONT1"),
    waitFinished: vi.fn(async () => "finished" as const),
    publish: vi.fn(async () => "MEDIA1"),
    permalink: vi.fn(async () => "https://instagram.com/reel/abc"),
    ...over,
  };
  return c as unknown as GraphClient & typeof c;
}
const deps = (client: GraphClient | null) => ({ client, storage, now: () => NOW, budgetMs: 1000 });

describe("publicador", () => {
  it("publica una pieza aprobada y vencida", async () => {
    const rows = [post()];
    const { store } = memStore(rows);
    const c = fakeClient();
    expect(await publishOne(store, "p1", deps(c))).toBe("published");
    expect(rows[0]).toMatchObject({ status: "PUBLICADO", externalId: "MEDIA1" });
    expect(c.publish).toHaveBeenCalledTimes(1);
  });

  it("idempotencia: dos corridas simultáneas publican una sola vez", async () => {
    const rows = [post()];
    const { store } = memStore(rows);
    const c = fakeClient();
    const [a, b] = await Promise.all([publishOne(store, "p1", deps(c)), publishOne(store, "p1", deps(c))]);
    expect([a, b].sort()).toEqual(["published", "skipped"]);
    expect(c.createContainer).toHaveBeenCalledTimes(1);
    expect(c.publish).toHaveBeenCalledTimes(1);
  });

  it("una pieza ya publicada o con externalId no se vuelve a publicar", async () => {
    const rows = [post({ status: "PUBLICADO" }), post({ id: "p2", externalId: "YA" })];
    const { store } = memStore(rows);
    const c = fakeClient();
    expect(await publishOne(store, "p1", deps(c))).toBe("skipped");
    expect(await publishOne(store, "p2", deps(c))).toBe("published");
    expect(c.publish).not.toHaveBeenCalled();
  });

  it("no toma piezas futuras, pendientes ni demasiado atrasadas", async () => {
    const rows = [
      post({ id: "f", scheduledAt: new Date(NOW.getTime() + 60_000) }),
      post({ id: "p", status: "PENDIENTE" }),
      post({ id: "v", scheduledAt: new Date(NOW.getTime() - TOO_LATE_MS - 1000) }),
      post({ id: "ok" }),
    ];
    const { store } = memStore(rows);
    const r = await runDue(store, { ...deps(fakeClient()), totalBudgetMs: 60_000 });
    expect(r.results.map((x) => x.id)).toEqual(["ok"]);
  });

  it("modo seco: marca simulado y no llama a Instagram", async () => {
    const rows = [post()];
    const { store } = memStore(rows);
    expect(await publishOne(store, "p1", deps(null))).toBe("simulated");
    expect(rows[0]).toMatchObject({ status: "PUBLICADO", simulated: true });
  });

  it("falla reintentable: vuelve a APROBADO con espera creciente y al tercer fallo queda en ERROR", async () => {
    const rows = [post()];
    const { store } = memStore(rows);
    const c = fakeClient({ publish: vi.fn(async () => { throw new GraphError("Meta tuvo un fallo temporal", true); }) });
    expect(await publishOne(store, "p1", deps(c))).toBe("retry");
    expect(rows[0]).toMatchObject({ status: "APROBADO", attempts: 1 });
    const w1 = rows[0].nextAttemptAt!.getTime() - NOW.getTime();
    // aún en espera: no se toma
    expect(await publishOne(store, "p1", deps(c))).toBe("skipped");
    const later = (ms: number) => ({ ...deps(c), now: () => new Date(NOW.getTime() + ms) });
    expect(await publishOne(store, "p1", later(w1 + 1000))).toBe("retry");
    const w2 = rows[0].nextAttemptAt!.getTime() - (NOW.getTime() + w1 + 1000);
    expect(w2).toBeGreaterThan(w1);
    expect(await publishOne(store, "p1", later(w1 + w2 + 5000))).toBe("error");
    expect(rows[0]).toMatchObject({ status: "ERROR", attempts: 3 });
    expect(rows[0].lastError).toMatch(/fallo temporal/);
  });

  it("error no reintentable va directo a ERROR", async () => {
    const rows = [post()];
    const { store } = memStore(rows);
    const c = fakeClient({ createContainer: vi.fn(async () => { throw new GraphError("Formato no compatible", false); }) });
    expect(await publishOne(store, "p1", deps(c))).toBe("error");
    expect(rows[0].status).toBe("ERROR");
  });

  it("contenedor aún en proceso: queda esperando y se reanuda sin crear otro", async () => {
    const rows = [post()];
    const { store } = memStore(rows);
    const waiting = fakeClient({ waitFinished: vi.fn(async () => "pending" as const) });
    expect(await publishOne(store, "p1", deps(waiting))).toBe("waiting");
    expect(rows[0]).toMatchObject({ status: "PUBLICANDO", containerId: "CONT1", lockedAt: null });
    const resume = fakeClient();
    const later = { ...deps(resume), now: () => new Date(NOW.getTime() + 60_000) };
    expect(await publishOne(store, "p1", later)).toBe("published");
    expect(resume.createContainer).not.toHaveBeenCalled();
    expect(resume.publish).toHaveBeenCalledWith("CONT1");
  });

  it("un bloqueo viejo (proceso caído) se recupera", async () => {
    const rows = [post({ status: "PUBLICANDO", lockedAt: new Date(NOW.getTime() - STALE_LOCK_MS - 1000) })];
    const { store } = memStore(rows);
    expect(await publishOne(store, "p1", deps(fakeClient()))).toBe("published");
  });

  it("rechaza archivos fuera del almacenamiento autorizado o sin confirmar", async () => {
    const bad = post({ media: [{ ...media()[0], publicUrl: "https://evil.example/a.mp4" }] });
    const unconf = post({ id: "p2", media: [{ ...media()[0], confirmedAt: null }] });
    const { store } = memStore([bad, unconf]);
    const c = fakeClient();
    expect(await publishOne(store, "p1", deps(c))).toBe("error");
    expect(await publishOne(store, "p2", deps(c))).toBe("error");
    expect(c.createContainer).not.toHaveBeenCalled();
  });

  it("carrusel: crea hijos, luego el contenedor padre y publica", async () => {
    const rows = [post({ kind: "CAROUSEL", media: media(3, "image/jpeg") })];
    const { store } = memStore(rows);
    let n = 0;
    const c = fakeClient({ createContainer: vi.fn(async () => `C${++n}`) });
    expect(await publishOne(store, "p1", deps(c))).toBe("published");
    expect(c.createContainer).toHaveBeenCalledTimes(4);
    expect(c.createContainer).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "CAROUSEL", children: ["C1", "C2", "C3"] }));
  });
});
