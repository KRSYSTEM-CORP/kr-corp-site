"use client";

import { useRef, useState } from "react";

type M = { publicUrl: string; kind: "IMAGE" | "VIDEO" };

function Item({ m, className }: { m: M; className: string }) {
  return m.kind === "VIDEO" ? (
    <video src={m.publicUrl} controls playsInline preload="metadata" className={className} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={m.publicUrl} alt="Vista previa de la pieza" className={className} />
  );
}

/** Vista previa grande: video con controles, carrusel deslizable, historia en marco 9:16. */
export function MediaPreview({ kind, media }: { kind: "REEL" | "POST" | "CAROUSEL" | "STORY"; media: M[] }) {
  const [idx, setIdx] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  if (media.length === 0) return <p className="rounded-2xl bg-zinc-200 p-6 text-center text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">Esta pieza no tiene archivos.</p>;

  if (kind === "CAROUSEL") {
    return (
      <div>
        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            setIdx(Math.round(el.scrollLeft / el.clientWidth));
          }}
          className="flex snap-x snap-mandatory overflow-x-auto rounded-3xl bg-black [scrollbar-width:none]"
          aria-label="Carrusel, desliza para ver las láminas"
        >
          {media.map((m, i) => (
            <div key={i} className="flex w-full shrink-0 snap-center items-center justify-center">
              <Item m={m} className="max-h-[70dvh] w-full object-contain" />
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-center gap-1.5" aria-hidden="true">
          {media.map((_, i) => (
            <span key={i} className={`h-2 rounded-full ${i === idx ? "w-5 bg-[#c80000]" : "w-2 bg-zinc-400"}`} />
          ))}
        </div>
        <p className="mt-1 text-center text-sm text-zinc-600 dark:text-zinc-400">Lámina {idx + 1} de {media.length}</p>
      </div>
    );
  }

  if (kind === "STORY" || kind === "REEL") {
    return (
      <div className="mx-auto w-full max-w-[300px]">
        <div className="relative aspect-[9/16] overflow-hidden rounded-[28px] border-4 border-zinc-900 bg-black dark:border-zinc-700">
          <Item m={media[0]} className="h-full w-full object-cover" />
          {kind === "STORY" && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex gap-1 bg-gradient-to-b from-black/60 to-transparent p-3" aria-hidden="true">
              <span className="h-0.5 flex-1 rounded bg-white/90" />
              <span className="h-0.5 flex-1 rounded bg-white/40" />
            </div>
          )}
        </div>
        <p className="mt-2 text-center text-sm text-zinc-600 dark:text-zinc-400">{kind === "STORY" ? "Así se ve en historias (9:16)" : "Así se ve el Reel (9:16)"}</p>
      </div>
    );
  }

  return <Item m={media[0]} className="mx-auto max-h-[70dvh] w-full rounded-3xl bg-black object-contain" />;
}
