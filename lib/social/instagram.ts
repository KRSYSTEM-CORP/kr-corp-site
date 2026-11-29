// Cliente de la Instagram Graph API (contenedor → estado → publicación).
// Nunca registra ni devuelve el token; los errores de Meta se traducen a mensajes comprensibles.

export class GraphError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code?: number,
    readonly subcode?: number,
    readonly resetContainer = false, // el contenedor quedó inservible: hay que crear otro
  ) {
    super(message);
    this.name = "GraphError";
  }
}

export type GraphConfig = {
  igUserId: string;
  accessToken: string;
  version?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

export const graphVersion = () => process.env.META_GRAPH_VERSION || "v21.0";
export const graphConfigured = () => !!(process.env.IG_USER_ID && process.env.IG_ACCESS_TOKEN);

export function redact(text: string, token: string): string {
  return token ? text.split(token).join("[token]") : text;
}

type MetaError = { message?: string; type?: string; code?: number; error_subcode?: number; error_user_msg?: string };

/** Traduce un error de Meta a un mensaje claro para el dueño. */
export function explainMetaError(e: MetaError): { message: string; retryable: boolean; reset: boolean } {
  const code = e.code ?? 0;
  const sub = e.error_subcode ?? 0;
  const raw = e.error_user_msg || e.message || "Error desconocido de Meta";
  const known: Record<number, [string, boolean]> = {
    2207003: ["Instagram no pudo descargar el archivo a tiempo. Se reintentará.", true],
    2207020: ["El contenedor venció antes de publicarse. Se creará uno nuevo.", true],
    2207026: ["Formato de video no compatible (usa MP4 con H.264 y audio AAC).", false],
    2207032: ["Instagram no pudo crear la publicación. Se reintentará.", true],
    2207052: ["Instagram no pudo leer el archivo desde la dirección pública. Revisa el bucket de R2.", false],
    2207053: ["Archivo de media desconocido o no accesible.", false],
    2207057: ["La relación de aspecto del video no es válida para Instagram.", false],
    2207082: ["Instagram tuvo un fallo temporal al publicar. Se reintentará.", true],
    36000: ["La imagen no cumple el formato o tamaño que pide Instagram (usa JPG).", false],
    36001: ["La relación de aspecto de la imagen no es válida para Instagram.", false],
    36003: ["La relación de aspecto de la imagen no es válida para Instagram.", false],
    2207023: ["Tipo de medio no válido para esta cuenta.", false],
    2207051: ["Instagram bloqueó la acción por considerarla spam. Espera un tiempo.", false],
    2207042: ["Se alcanzó el límite de 50 publicaciones por día de la cuenta.", false],
  };
  if (known[sub]) return { message: known[sub][0], retryable: known[sub][1], reset: sub === 2207020 };
  if (code === 190) return { message: "El token de Instagram venció o fue revocado. Genera uno nuevo y cámbialo en Vercel.", retryable: false, reset: false };
  if (code === 10 || code === 200 || (code >= 200 && code < 300)) return { message: "Faltan permisos en el token (revisa instagram_content_publish y pages_show_list).", retryable: false, reset: false };
  if ([4, 17, 32, 613, 80002].includes(code)) return { message: "Meta limitó las solicitudes por un momento. Se reintentará más tarde.", retryable: true, reset: false };
  if ([1, 2].includes(code)) return { message: "Meta tuvo un fallo temporal. Se reintentará.", retryable: true, reset: false };
  if (code === 368) return { message: "La cuenta tiene una restricción temporal para publicar.", retryable: false, reset: false };
  if (code === 100) return { message: `Meta rechazó los datos de la pieza: ${raw}`, retryable: false, reset: false };
  return { message: `Meta respondió con un error (${code || "?"}): ${raw}`, retryable: false, reset: false };
}

export type ContainerStatus = "IN_PROGRESS" | "FINISHED" | "ERROR" | "EXPIRED" | "PUBLISHED";

export class GraphClient {
  private f: typeof fetch;
  private ver: string;
  private timeout: number;
  private sleep: (ms: number) => Promise<void>;
  constructor(private cfg: GraphConfig) {
    this.f = cfg.fetchImpl ?? fetch;
    this.ver = cfg.version ?? graphVersion();
    this.timeout = cfg.timeoutMs ?? 20_000;
    this.sleep = cfg.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async call(method: "GET" | "POST", path: string, params: Record<string, string | undefined>, tokenOverride?: string): Promise<Record<string, unknown>> {
    const token = tokenOverride ?? this.cfg.accessToken;
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, access_token: token })) if (v !== undefined) body.set(k, v);
    const url = `https://graph.facebook.com/${this.ver}/${path}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeout);
    let res: Response;
    try {
      res = await this.f(method === "GET" ? `${url}?${body}` : url, {
        method,
        signal: ctrl.signal,
        ...(method === "POST" ? { body, headers: { "Content-Type": "application/x-www-form-urlencoded" } } : {}),
      });
    } catch (e) {
      const aborted = e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError");
      throw new GraphError(aborted ? "Meta tardó demasiado en responder. Se reintentará." : "No se pudo conectar con Meta. Se reintentará.", true);
    } finally {
      clearTimeout(timer);
    }
    let json: Record<string, unknown> = {};
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      /* cuerpo no JSON */
    }
    if (!res.ok || json.error) {
      const err = (json.error ?? {}) as MetaError;
      const ex = explainMetaError(err);
      const serverSide = res.status >= 500;
      throw new GraphError(redact(ex.message, token), ex.retryable || serverSide, err.code, err.error_subcode, ex.reset);
    }
    return json;
  }

  createContainer(p: { kind: "REEL" | "POST" | "STORY" | "CAROUSEL_ITEM" | "CAROUSEL"; imageUrl?: string; videoUrl?: string; caption?: string; children?: string[]; isVideo?: boolean }): Promise<string> {
    const params: Record<string, string | undefined> = {};
    if (p.kind === "REEL") Object.assign(params, { media_type: "REELS", video_url: p.videoUrl, caption: p.caption, share_to_feed: "true" });
    else if (p.kind === "STORY") Object.assign(params, { media_type: "STORIES", ...(p.videoUrl ? { video_url: p.videoUrl } : { image_url: p.imageUrl }) });
    else if (p.kind === "POST") Object.assign(params, { image_url: p.imageUrl, caption: p.caption });
    else if (p.kind === "CAROUSEL_ITEM") Object.assign(params, { is_carousel_item: "true", ...(p.videoUrl ? { media_type: "VIDEO", video_url: p.videoUrl } : { image_url: p.imageUrl }) });
    else Object.assign(params, { media_type: "CAROUSEL", children: (p.children ?? []).join(","), caption: p.caption });
    return this.call("POST", `${this.cfg.igUserId}/media`, params).then((j) => {
      if (typeof j.id !== "string") throw new GraphError("Meta no devolvió el identificador del contenedor.", true);
      return j.id;
    });
  }

  async containerStatus(id: string): Promise<{ status: ContainerStatus; detail?: string }> {
    const j = await this.call("GET", id, { fields: "status_code,status" });
    return { status: (j.status_code as ContainerStatus) ?? "IN_PROGRESS", detail: typeof j.status === "string" ? j.status : undefined };
  }

  /** Consulta hasta FINISHED. Devuelve "pending" si se agota el presupuesto de tiempo (se reanuda en la siguiente corrida). */
  async waitFinished(id: string, o: { budgetMs: number; intervalMs?: number; now?: () => number }): Promise<"finished" | "pending"> {
    const now = o.now ?? Date.now;
    const end = now() + o.budgetMs;
    const gap = o.intervalMs ?? 4000;
    for (;;) {
      const s = await this.containerStatus(id);
      if (s.status === "FINISHED" || s.status === "PUBLISHED") return "finished";
      if (s.status === "ERROR") throw new GraphError(`Instagram no pudo procesar el archivo${s.detail ? ` (${s.detail})` : ""}. Revisa formato y proporción.`, false, undefined, undefined, true);
      if (s.status === "EXPIRED") throw new GraphError("El contenedor venció antes de publicarse. Se creará uno nuevo.", true, undefined, undefined, true);
      if (now() + gap >= end) return "pending";
      await this.sleep(gap);
    }
  }

  async publish(containerId: string): Promise<string> {
    const j = await this.call("POST", `${this.cfg.igUserId}/media_publish`, { creation_id: containerId });
    if (typeof j.id !== "string") throw new GraphError("Meta no devolvió el identificador de la publicación.", true);
    return j.id;
  }

  async permalink(mediaId: string): Promise<string | null> {
    try {
      const j = await this.call("GET", mediaId, { fields: "permalink" });
      return typeof j.permalink === "string" ? j.permalink : null;
    } catch {
      return null;
    }
  }

  /** Estado de la conexión: valida el token con debug_token y lee la cuenta. No publica nada. */
  async connectionInfo(app?: { id: string; secret: string }): Promise<ConnectionInfo> {
    const inspector = app ? `${app.id}|${app.secret}` : this.cfg.accessToken;
    const dbg = await this.call("GET", "debug_token", { input_token: this.cfg.accessToken }, inspector);
    const d = (dbg.data ?? {}) as { is_valid?: boolean; scopes?: string[]; expires_at?: number; data_access_expires_at?: number; type?: string; app_id?: string; error?: { message?: string } };
    let account: ConnectionInfo["account"] = null;
    try {
      const a = await this.call("GET", this.cfg.igUserId, { fields: "username,name,followers_count,media_count" });
      account = { username: String(a.username ?? ""), name: a.name ? String(a.name) : undefined, followers: typeof a.followers_count === "number" ? a.followers_count : undefined, media: typeof a.media_count === "number" ? a.media_count : undefined };
    } catch (e) {
      account = null;
      if (d.is_valid) throw e;
    }
    const required = ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement"];
    const scopes = d.scopes ?? [];
    return {
      valid: !!d.is_valid,
      type: d.type,
      scopes,
      missingScopes: required.filter((s) => !scopes.includes(s)),
      expiresAt: d.expires_at ? new Date(d.expires_at * 1000) : null, // 0 = no caduca
      dataAccessExpiresAt: d.data_access_expires_at ? new Date(d.data_access_expires_at * 1000) : null,
      account,
      error: d.error?.message ? redact(d.error.message, this.cfg.accessToken) : undefined,
    };
  }
}

export type ConnectionInfo = {
  valid: boolean;
  type?: string;
  scopes: string[];
  missingScopes: string[];
  expiresAt: Date | null;
  dataAccessExpiresAt: Date | null;
  account: { username: string; name?: string; followers?: number; media?: number } | null;
  error?: string;
};

export function clientFromEnv(): GraphClient | null {
  if (!graphConfigured()) return null;
  return new GraphClient({ igUserId: process.env.IG_USER_ID!, accessToken: process.env.IG_ACCESS_TOKEN! });
}
