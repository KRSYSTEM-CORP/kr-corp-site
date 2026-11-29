import Link from "next/link";
import type { ReactNode } from "react";
import { KIND_LABEL, statusChip, type Kind, type Status } from "@/lib/social/status";
import { formatDateTime, formatTime } from "@/lib/social/time";

// Botones de 48 px (un solo pulgar). Claro/oscuro con las variantes dark: del sistema.
export const btn = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold active:scale-[0.98] disabled:opacity-50";
export const btnPrimary = `${btn} bg-[#c80000] !text-white`;
export const btnGreen = `${btn} bg-emerald-600 !text-white`;
export const btnGhost = `${btn} border-2 border-zinc-300 text-zinc-900 dark:border-zinc-600 dark:text-zinc-100`;
export const fieldCls = "mt-1 min-h-12 w-full rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

const TONES = {
  g: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  w: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  r: "bg-red-500/15 text-red-700 dark:text-red-300",
  n: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300",
  b: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
} as const;

export function Chip({ status, simulated }: { status: Status; simulated?: boolean }) {
  const c = statusChip(status, simulated);
  return <span className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${TONES[c.tone]}`}>{c.label}</span>;
}

export function Card({ title, children, tone }: { title?: string; children: ReactNode; tone?: "warn" | "err" }) {
  const border = tone === "err" ? "border-red-500/50" : tone === "warn" ? "border-amber-500/50" : "border-zinc-200 dark:border-zinc-800";
  return (
    <section className={`mt-4 rounded-3xl border ${border} bg-white p-4 dark:bg-zinc-900`}>
      {title && <h2 className="mb-3 text-lg font-bold">{title}</h2>}
      {children}
    </section>
  );
}

export type CardPost = {
  id: string;
  pieceId: string;
  kind: Kind;
  title: string;
  status: Status;
  scheduledAt: Date;
  lastError?: string | null;
  simulated?: boolean;
  media: { publicUrl: string; kind: "IMAGE" | "VIDEO"; confirmedAt: Date | null }[];
};

export function Thumb({ post }: { post: CardPost }) {
  const m = post.media[0];
  return (
    <div className="relative h-[72px] w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-200 dark:bg-zinc-800">
      {m?.kind === "IMAGE" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={m.publicUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
      )}
      {m?.kind === "VIDEO" && <video src={`${m.publicUrl}#t=0.5`} className="h-full w-full object-cover" preload="metadata" muted playsInline />}
      {!m && <span className="flex h-full items-center justify-center text-xs text-zinc-500">Sin archivo</span>}
      {post.media.length > 1 && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] font-bold text-white">{post.media.length}</span>}
    </div>
  );
}

export function PostCard({ post, showDay = false }: { post: CardPost; showDay?: boolean }) {
  return (
    <Link
      href={`/admin/redes/pieza/${post.id}`}
      className="flex min-h-[88px] items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-3 active:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:active:bg-zinc-800"
    >
      <Thumb post={post} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-semibold">{post.title}</p>
        <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
          {KIND_LABEL[post.kind]} · {post.pieceId} · {showDay ? formatDateTime(post.scheduledAt) : formatTime(post.scheduledAt)}
        </p>
        {post.status === "ERROR" && post.lastError && <p className="mt-1 line-clamp-2 text-xs text-red-600 dark:text-red-300">{post.lastError}</p>}
      </div>
      <Chip status={post.status} simulated={post.simulated} />
    </Link>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-zinc-300 p-4 text-center text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">{children}</p>;
}
