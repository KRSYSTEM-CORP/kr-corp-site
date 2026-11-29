// Vistas presentacionales (reciben datos simples): las usan las páginas y la página de desarrollo.
import Link from "next/link";
import { KIND_LABEL, KINDS, STATUSES, availableActions, statusChip, type Kind, type PostAction, type Status } from "@/lib/social/status";
import { addDays, formatDateTime, formatDay, toCaracasParts, toInputValue } from "@/lib/social/time";
import { ActionBar } from "./ActionBar";
import { EditForm } from "./EditForm";
import { MediaPreview } from "./MediaPreview";
import { WeekApprove } from "./WeekApprove";
import { TestConnection, StaffToggle } from "./ConnectionPanel";
import { Card, Chip, Empty, PostCard, type CardPost } from "./ui";

export function DryRunBanner() {
  return (
    <p className="mt-3 rounded-2xl border border-amber-500/50 bg-amber-500/15 p-3 text-sm font-medium text-amber-900 dark:text-amber-200">
      Modo seco: faltan las credenciales de Instagram. Lo que apruebes se marca como «simulado» y NO se publica.
    </p>
  );
}

export function TodayView({ date, today, pending, errors, nextUp, dry, canApprove }: { date: string; today: CardPost[]; pending: CardPost[]; errors: CardPost[]; nextUp: CardPost | null; dry: boolean; canApprove: boolean }) {
  return (
    <div>
      <h1 className="mt-3 text-2xl font-bold">Hoy</h1>
      <p className="text-zinc-600 dark:text-zinc-400">{formatDay(new Date(`${date}T16:00:00Z`))}</p>
      {dry && <DryRunBanner />}
      {errors.length > 0 && (
        <Card title={`Errores (${errors.length})`} tone="err">
          <div className="space-y-2">{errors.map((p) => <PostCard key={p.id} post={p} showDay />)}</div>
        </Card>
      )}
      <Card title={`Esperan tu aprobación (${pending.length})`} tone={pending.length ? "warn" : undefined}>
        {pending.length === 0 ? <Empty>Todo al día. No hay nada por aprobar.</Empty> : (
          <div className="space-y-2">{pending.map((p) => <PostCard key={p.id} post={p} showDay />)}</div>
        )}
        {!canApprove && pending.length > 0 && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Solo puedes ver: el dueño no ha habilitado la aprobación para el equipo.</p>}
      </Card>
      <Card title="Sale hoy">
        {today.length === 0 ? <Empty>Hoy no hay nada programado.</Empty> : <div className="space-y-2">{today.map((p) => <PostCard key={p.id} post={p} />)}</div>}
      </Card>
      {nextUp && (
        <Card title="Lo siguiente en salir">
          <PostCard post={nextUp} showDay />
        </Card>
      )}
    </div>
  );
}

const chipLabel = (s: Status) => statusChip(s).label;

export function WeekView({ monday, posts, status, kind, pendingCount, canApprove }: { monday: string; posts: CardPost[]; status?: string; kind?: string; pendingCount: number; canApprove: boolean }) {
  const q = (o: { w?: string; estado?: string; tipo?: string }) => {
    const p = new URLSearchParams();
    const w = o.w ?? monday;
    p.set("w", w);
    if (o.estado ?? status) p.set("estado", (o.estado ?? status)!);
    if (o.tipo ?? kind) p.set("tipo", (o.tipo ?? kind)!);
    return `/admin/redes/semana?${p}`;
  };
  const clear = (k: "estado" | "tipo") => `/admin/redes/semana?${new URLSearchParams({ w: monday, ...(k === "estado" ? (kind ? { tipo: kind } : {}) : status ? { estado: status } : {}) })}`;
  const byDay = new Map<string, CardPost[]>();
  for (const p of posts) {
    const k = toCaracasParts(p.scheduledAt).date;
    byDay.set(k, [...(byDay.get(k) ?? []), p]);
  }
  const lastDay = addDays(monday, 6);
  const pill = (active: boolean) => `inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${active ? "border-[#c80000] bg-[#c80000] !text-white" : "border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"}`;
  return (
    <div>
      <h1 className="mt-3 text-2xl font-bold">Semana</h1>
      <div className="mt-2 flex items-center justify-between">
        <Link href={q({ w: addDays(monday, -7) })} className="flex min-h-12 items-center rounded-2xl border border-zinc-300 px-4 font-semibold dark:border-zinc-700" aria-label="Semana anterior">←</Link>
        <p className="text-center font-semibold">{formatDay(new Date(`${monday}T16:00:00Z`))} – {formatDay(new Date(`${lastDay}T16:00:00Z`))}</p>
        <Link href={q({ w: addDays(monday, 7) })} className="flex min-h-12 items-center rounded-2xl border border-zinc-300 px-4 font-semibold dark:border-zinc-700" aria-label="Semana siguiente">→</Link>
      </div>
      {canApprove && <WeekApprove monday={monday} count={pendingCount} />}
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" aria-label="Filtrar por estado">
        <Link href={clear("estado")} className={pill(!status)}>Todos</Link>
        {STATUSES.filter((s) => s !== "PROGRAMADO").map((s) => <Link key={s} href={q({ estado: s })} className={pill(status === s)}>{chipLabel(s)}</Link>)}
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" aria-label="Filtrar por tipo">
        <Link href={clear("tipo")} className={pill(!kind)}>Todo tipo</Link>
        {KINDS.map((k) => <Link key={k} href={q({ tipo: k })} className={pill(kind === k)}>{KIND_LABEL[k]}</Link>)}
      </div>
      {posts.length === 0 && <div className="mt-4"><Empty>No hay piezas con estos filtros en esta semana.</Empty></div>}
      {[...byDay.entries()].map(([day, list]) => (
        <section key={day} className="mt-5">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">{formatDay(list[0].scheduledAt)}</h2>
          <div className="space-y-2">{list.map((p) => <PostCard key={p.id} post={p} />)}</div>
        </section>
      ))}
    </div>
  );
}

export type DetailData = {
  id: string; pieceId: string; kind: Kind; title: string; caption: string; status: Status; scheduledAt: Date; weekLabel: string | null;
  rejectReason: string | null; notes: string | null; lastError: string | null; attempts: number; permalink: string | null; simulated: boolean; publishedAt: Date | null;
  approvedBy: string | null; approvedAt: Date | null;
  media: { publicUrl: string; kind: "IMAGE" | "VIDEO"; confirmedAt: Date | null }[];
  events: { id: string; at: Date; actor: string; action: string; detail: string | null }[];
};

export function DetailView({ post, canApprove }: { post: DetailData; canApprove: boolean }) {
  const mediaReady = post.media.length > 0 && post.media.every((m) => m.confirmedAt);
  const actions: PostAction[] = availableActions(post.status, { canApprove, mediaReady });
  const attempts = post.events.filter((e) => e.action === "intento" || e.action === "publicado" || e.action === "espera");
  return (
    <div>
      <Link href="/admin/redes/semana" className="mt-2 inline-flex min-h-12 items-center text-sm font-semibold text-zinc-700 dark:text-zinc-300">← Volver</Link>
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-bold">{post.title}</h1>
        <Chip status={post.status} simulated={post.simulated} />
      </div>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">{KIND_LABEL[post.kind]} · {post.pieceId}{post.weekLabel ? ` · ${post.weekLabel}` : ""}</p>
      <p className="mt-1 text-lg font-semibold">{formatDateTime(post.scheduledAt)} <span className="text-sm font-normal text-zinc-600 dark:text-zinc-400">(Caracas)</span></p>

      {!mediaReady && <p className="mt-3 rounded-2xl bg-amber-500/15 p-3 font-medium text-amber-900 dark:text-amber-200">La subida de los archivos no está completa; no se puede aprobar todavía.</p>}
      {post.status === "ERROR" && <Card title="El publicador falló" tone="err"><p>{post.lastError ?? "Error sin detalle."}</p><p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Intentos: {post.attempts}</p></Card>}
      {post.status === "APROBADO" && post.lastError && <Card title="Último intento falló (se reintenta solo)" tone="warn"><p>{post.lastError}</p></Card>}
      {post.rejectReason && post.status === "RECHAZADO" && <Card title="Motivo del rechazo" tone="warn"><p>{post.rejectReason}</p></Card>}
      {post.notes && <Card title="Nota para el asistente" tone="warn"><p>{post.notes}</p></Card>}

      <div className="mt-4"><MediaPreview kind={post.kind} media={post.media} /></div>
      <ActionBar id={post.id} actions={actions} />

      <Card title="Texto y horario">
        {actions.includes("editar") ? <EditForm id={post.id} caption={post.caption} scheduledLocal={toInputValue(post.scheduledAt)} /> : <p className="whitespace-pre-wrap">{post.caption || "Sin texto"}</p>}
      </Card>
      {post.permalink && <Card title="Publicada"><a href={post.permalink} className="font-semibold underline" rel="noopener noreferrer" target="_blank">Ver en Instagram</a></Card>}
      {post.approvedAt && post.approvedBy && <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">Aprobada por {post.approvedBy} el {formatDateTime(post.approvedAt)}.</p>}

      {attempts.length > 0 && (
        <Card title="Intentos de publicación">
          <ul className="space-y-2 text-sm">{attempts.map((e) => <li key={e.id}><b>{formatDateTime(e.at)}</b> · {e.detail}</li>)}</ul>
        </Card>
      )}
      <Card title="Historial">
        <ul className="space-y-2 text-sm">
          {post.events.length === 0 && <li className="text-zinc-600 dark:text-zinc-400">Sin movimientos.</li>}
          {post.events.map((e) => <li key={e.id}><b>{formatDateTime(e.at)}</b> · {e.actor} · {e.action}{e.detail ? ` — ${e.detail}` : ""}</li>)}
        </ul>
      </Card>
    </div>
  );
}

export type ConnectionData = {
  dry: boolean;
  checks: { label: string; ok: boolean; hint?: string }[];
  staffCanApprove: boolean;
  cronUrl: string;
  lastRun: Date | null;
};

export function ConnectionView({ data }: { data: ConnectionData }) {
  return (
    <div>
      <h1 className="mt-3 text-2xl font-bold">Estado de la conexión</h1>
      <p className={`mt-3 rounded-2xl p-3 font-semibold ${data.dry ? "bg-amber-500/15 text-amber-900 dark:text-amber-200" : "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"}`}>
        {data.dry ? "Modo seco: no se publica nada en Instagram." : "Conectado: las piezas aprobadas se publican de verdad."}
      </p>
      <Card title="Variables en Vercel">
        <ul className="space-y-2">
          {data.checks.map((c) => (
            <li key={c.label} className="flex items-start justify-between gap-3 text-sm">
              <span><code>{c.label}</code>{!c.ok && c.hint && <span className="block text-zinc-600 dark:text-zinc-400">{c.hint}</span>}</span>
              <span className={`shrink-0 font-bold ${c.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{c.ok ? "Lista" : "Falta"}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Probar el token"><TestConnection /></Card>
      <Card title="Aprobación del equipo"><StaffToggle enabled={data.staffCanApprove} /></Card>
      <Card title="Publicador automático">
        <p className="text-sm">Última actividad: <b>{data.lastRun ? formatDateTime(data.lastRun) : "ninguna todavía"}</b></p>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">El cron externo debe llamar cada 5 minutos a:</p>
        <code className="mt-1 block break-all rounded-xl bg-zinc-100 p-3 text-xs dark:bg-zinc-800">{data.cronUrl}</code>
      </Card>
    </div>
  );
}
