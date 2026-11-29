// Página SOLO de desarrollo para ver la interfaz de Redes con datos de ejemplo. En producción da 404.
import { notFound } from "next/navigation";
import { BottomNav } from "@/app/admin/redes/_components/BottomNav";
import { ConnectionView, DetailView, TodayView, WeekView, type DetailData } from "@/app/admin/redes/_components/views";
import type { CardPost } from "@/app/admin/redes/_components/ui";
import type { Kind, Status } from "@/lib/social/status";
import { caracasToUtc } from "@/lib/social/time";

export const dynamic = "force-dynamic";

const svg = (bg: string, label: string, w = 540, h = 960) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${bg}"/><text x="50%" y="50%" fill="white" font-size="48" font-family="sans-serif" text-anchor="middle">${label}</text></svg>`)}`;

const mk = (id: string, pieceId: string, kind: Kind, title: string, status: Status, date: string, time: string, extra: Partial<CardPost> = {}): CardPost => ({
  id, pieceId, kind, title, status, scheduledAt: caracasToUtc(date, time), simulated: false,
  media: [{ publicUrl: svg(kind === "POST" ? "#433ddd" : "#7e2ac0", pieceId, kind === "POST" ? 540 : 540, kind === "POST" ? 675 : 960), kind: "IMAGE", confirmedAt: new Date() }],
  ...extra,
});

const POSTS: CardPost[] = [
  mk("1", "R-001", "REEL", "Inventario: el producto que «seguro quedaban tres»", "PENDIENTE", "2026-11-30", "19:30"),
  mk("2", "S-0001", "STORY", "Arranca la semana de novedades", "APROBADO", "2026-11-30", "08:45"),
  mk("3", "P-001", "CAROUSEL", "Carrusel: unidades paso a paso con ejemplo de limpieza", "PENDIENTE", "2026-12-01", "12:00"),
  mk("4", "P-004", "POST", "Cobrar en bolívares y dólares sin calculadora", "ERROR", "2026-12-02", "12:00", { lastError: "Formato de video no compatible (usa MP4 con H.264 y audio AAC)." }),
  mk("5", "S-0002", "STORY", "¿Qué vendes por litro, por kilo o por metro?", "PUBLICADO", "2026-12-01", "08:45", { simulated: true }),
  mk("6", "R-002", "REEL", "Cierre de caja en dos minutos", "RECHAZADO", "2026-12-03", "19:30"),
];

export default async function DevRedes({ searchParams }: { searchParams: Promise<{ v?: string; k?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { v = "hoy", k = "REEL" } = await searchParams;
  const kind = (["REEL", "POST", "CAROUSEL", "STORY"].includes(k) ? k : "REEL") as Kind;
  const detail: DetailData = {
    id: "1", pieceId: "R-001", kind, title: "Inventario: el producto que «seguro quedaban tres»",
    caption: "Todos tenemos ese producto que «seguro quedaban tres» y no quedaba ninguno.\n\nCon KR POS ves tu inventario al momento.\n\n#krpos #inventario #venezuela",
    status: "PENDIENTE", scheduledAt: caracasToUtc("2026-11-30", "19:30"), weekLabel: "Semana 1", rejectReason: null, notes: "Cambiar el gancho del inicio.",
    lastError: null, attempts: 0, permalink: null, simulated: false, publishedAt: null, approvedBy: null, approvedAt: null,
    media: kind === "CAROUSEL" ? [1, 2, 3].map((n) => ({ publicUrl: svg(["#433ddd", "#7e2ac0", "#e2098c"][n - 1], `Lámina ${n}`, 800, 1000), kind: "IMAGE" as const, confirmedAt: new Date() })) : [{ publicUrl: svg("#7e2ac0", "Vista previa", 540, kind === "POST" ? 675 : 960), kind: "IMAGE", confirmedAt: new Date() }],
    events: [
      { id: "e1", at: caracasToUtc("2026-11-28", "10:02"), actor: "asistente", action: "ingreso", detail: "1 archivo(s)" },
      { id: "e2", at: caracasToUtc("2026-11-28", "10:05"), actor: "asistente", action: "subida completa", detail: null },
    ],
  };
  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-zinc-50/95 dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex min-h-14 max-w-xl items-center justify-between px-4">
          <div><p className="text-base font-bold leading-tight">Redes · @krpos_</p><p className="text-xs text-zinc-600 dark:text-zinc-400">Dueño (ejemplo)</p></div>
          <span className="text-sm font-semibold">Panel</span>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-28 pt-2">
        {v === "hoy" && <TodayView date="2026-11-30" today={POSTS.filter((p) => p.pieceId === "R-001" || p.pieceId === "S-0001")} pending={POSTS.filter((p) => p.status === "PENDIENTE")} errors={POSTS.filter((p) => p.status === "ERROR")} nextUp={POSTS[1]} dry canApprove />}
        {v === "semana" && <WeekView monday="2026-11-30" posts={POSTS} pendingCount={2} canApprove />}
        {v === "pieza" && <DetailView post={detail} canApprove />}
        {v === "error" && <DetailView post={{ ...detail, status: "ERROR", lastError: "El token de Instagram venció o fue revocado. Genera uno nuevo y cámbialo en Vercel.", attempts: 1 }} canApprove />}
        {v === "conexion" && <ConnectionView data={{ dry: true, staffCanApprove: false, cronUrl: "https://krsystem-corp.com/api/cron/social-publish", lastRun: null, checks: [{ label: "IG_USER_ID", ok: false, hint: "Id de la cuenta profesional de @krpos_" }, { label: "R2_BUCKET", ok: true }, { label: "CRON_SECRET", ok: true }] }} />}
      </main>
      <BottomNav />
    </div>
  );
}
