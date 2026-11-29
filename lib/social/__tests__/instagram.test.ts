import { describe, expect, it, vi } from "vitest";
import { GraphClient, GraphError, explainMetaError } from "../instagram";

const TOKEN = "SECRET_TOKEN_123";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const mk = (fetchImpl: typeof fetch, extra = {}) => new GraphClient({ igUserId: "1789", accessToken: TOKEN, version: "v21.0", fetchImpl, sleep: async () => {}, ...extra });

describe("GraphClient", () => {
  it("crea contenedor de Reel y publica (éxito)", async () => {
    const calls: { url: string; body: string }[] = [];
    const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body ?? "") });
      return String(url).includes("media_publish") ? json({ id: "MEDIA1" }) : json({ id: "CONT1" });
    }) as unknown as typeof fetch;
    const c = mk(f);
    const id = await c.createContainer({ kind: "REEL", videoUrl: "https://m.test/a.mp4", caption: "hola" });
    expect(id).toBe("CONT1");
    expect(calls[0].url).toBe("https://graph.facebook.com/v21.0/1789/media");
    expect(calls[0].body).toContain("media_type=REELS");
    expect(calls[0].body).toContain("video_url=https%3A%2F%2Fm.test%2Fa.mp4");
    expect(await c.publish("CONT1")).toBe("MEDIA1");
    expect(calls[1].body).toContain("creation_id=CONT1");
  });

  it("arma carrusel con hijos y tipo de historia", async () => {
    const bodies: string[] = [];
    const f = (async (_u: unknown, init?: RequestInit) => { bodies.push(String(init?.body)); return json({ id: "X" }); }) as typeof fetch;
    const c = mk(f);
    await c.createContainer({ kind: "CAROUSEL_ITEM", imageUrl: "https://m.test/1.jpg" });
    await c.createContainer({ kind: "CAROUSEL", children: ["A", "B"], caption: "c" });
    await c.createContainer({ kind: "STORY", imageUrl: "https://m.test/s.jpg" });
    expect(bodies[0]).toContain("is_carousel_item=true");
    expect(bodies[1]).toContain("media_type=CAROUSEL");
    expect(bodies[1]).toContain("children=A%2CB");
    expect(bodies[2]).toContain("media_type=STORIES");
  });

  it("espera el contenedor en proceso hasta FINISHED", async () => {
    const seq = ["IN_PROGRESS", "IN_PROGRESS", "FINISHED"];
    const f = (async () => json({ status_code: seq.shift() })) as typeof fetch;
    let t = 0;
    const r = await mk(f).waitFinished("C", { budgetMs: 60_000, intervalMs: 1000, now: () => (t += 10) });
    expect(r).toBe("finished");
  });

  it("devuelve «pending» si se acaba el tiempo con el contenedor aún en proceso", async () => {
    const f = (async () => json({ status_code: "IN_PROGRESS" })) as typeof fetch;
    let t = 0;
    const r = await mk(f).waitFinished("C", { budgetMs: 3000, intervalMs: 1000, now: () => (t += 1000) });
    expect(r).toBe("pending");
  });

  it("contenedor en ERROR lanza error no reintentable que reinicia el contenedor", async () => {
    const f = (async () => json({ status_code: "ERROR", status: "Error: formato" })) as typeof fetch;
    await expect(mk(f).waitFinished("C", { budgetMs: 5000 })).rejects.toMatchObject({ retryable: false, resetContainer: true });
  });

  it("error de Meta: mensaje claro y sin filtrar el token", async () => {
    const f = (async () => json({ error: { message: `Invalid OAuth access token ${TOKEN}`, code: 190 } }, 400)) as typeof fetch;
    const err = (await mk(f).publish("C").catch((e) => e)) as GraphError;
    expect(err).toBeInstanceOf(GraphError);
    expect(err.message).toMatch(/token de Instagram venció/);
    expect(err.message).not.toContain(TOKEN);
    expect(err.retryable).toBe(false);
  });

  it("límite de peticiones y 5xx son reintentables", async () => {
    expect(explainMetaError({ code: 4 }).retryable).toBe(true);
    const f = (async () => json({}, 503)) as typeof fetch;
    await expect(mk(f).publish("C")).rejects.toMatchObject({ retryable: true });
  });

  it("tiempo agotado: aborta y es reintentable", async () => {
    const f = ((_u: unknown, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(Object.assign(new Error("x"), { name: "AbortError" }))))) as typeof fetch;
    await expect(mk(f, { timeoutMs: 20 }).publish("C")).rejects.toMatchObject({ retryable: true, message: expect.stringContaining("tardó demasiado") });
  });

  it("debug_token: permisos, caducidad y cuenta", async () => {
    const f = (async (url: string | URL | Request) =>
      String(url).includes("debug_token")
        ? json({ data: { is_valid: true, scopes: ["instagram_basic", "instagram_content_publish"], expires_at: 0, type: "SYSTEM_USER" } })
        : json({ username: "krpos_", followers_count: 10 })) as typeof fetch;
    const i = await mk(f).connectionInfo();
    expect(i.valid).toBe(true);
    expect(i.account?.username).toBe("krpos_");
    expect(i.expiresAt).toBeNull();
    expect(i.missingScopes).toEqual(["pages_show_list", "pages_read_engagement"]);
  });
});
