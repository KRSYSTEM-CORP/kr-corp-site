"use client";

import { useState, useTransition } from "react";
import { approvePost, pausePost, publishNowAction, rejectPost, reopenPost, requestChanges, retryPost, type ActionResult } from "@/lib/social/actions";
import type { PostAction } from "@/lib/social/status";
import { btnGhost, btnGreen, btnPrimary, fieldCls } from "./ui";

type Sheet = null | "rechazar" | "cambios" | "ahora";

export function ActionBar({ id, actions }: { id: string; actions: PostAction[] }) {
  const [pending, start] = useTransition();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [text, setText] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);

  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      try {
        setResult(await fn());
      } catch {
        setResult({ ok: false, msg: "No se pudo completar. Revisa tu conexión e intenta de nuevo." });
      }
      setSheet(null);
      setText("");
    });
  const has = (a: PostAction) => actions.includes(a);

  return (
    <div className="mt-4 space-y-3">
      {result && (
        <p role="status" className={`rounded-2xl p-3 text-base font-medium ${result.ok ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" : "bg-red-500/15 text-red-800 dark:text-red-300"}`}>
          {result.msg}
        </p>
      )}
      {has("aprobar") && (
        <button className={btnGreen} disabled={pending} onClick={() => run(() => approvePost(id))}>
          {pending ? "Aprobando…" : "Aprobar"}
        </button>
      )}
      {has("reintentar") && (
        <button className={btnGreen} disabled={pending} onClick={() => run(() => retryPost(id))}>Reintentar</button>
      )}
      {has("reabrir") && (
        <button className={btnGhost} disabled={pending} onClick={() => run(() => reopenPost(id))}>Volver a «por aprobar»</button>
      )}
      <div className="grid grid-cols-2 gap-3">
        {has("cambios") && <button className={btnGhost} disabled={pending} onClick={() => setSheet("cambios")}>Pedir cambios</button>}
        {has("rechazar") && <button className={btnGhost} disabled={pending} onClick={() => setSheet("rechazar")}>Rechazar</button>}
        {has("pausar") && <button className={btnGhost} disabled={pending} onClick={() => run(() => pausePost(id))}>Pausar</button>}
        {has("publicarAhora") && <button className={`${btnPrimary} col-span-2`} disabled={pending} onClick={() => setSheet("ahora")}>Publicar ahora</button>}
      </div>

      {sheet && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-end bg-black/60 sm:items-center sm:justify-center" onClick={() => setSheet(null)}>
          <div className="w-full rounded-t-3xl bg-white p-5 pb-[max(20px,env(safe-area-inset-bottom))] dark:bg-zinc-900 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            {sheet === "ahora" ? (
              <>
                <h3 className="text-lg font-bold">¿Publicar ahora en Instagram?</h3>
                <p className="mt-1 text-zinc-600 dark:text-zinc-400">Sale en este momento y no se puede deshacer desde aquí.</p>
                <div className="mt-4 grid gap-3">
                  <button className={btnPrimary} disabled={pending} onClick={() => run(() => publishNowAction(id))}>{pending ? "Publicando…" : "Sí, publicar ahora"}</button>
                  <button className={btnGhost} onClick={() => setSheet(null)}>Cancelar</button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-lg font-bold">{sheet === "rechazar" ? "Motivo del rechazo" : "¿Qué debe cambiar?"}</h3>
                <label className="mt-2 block text-sm text-zinc-600 dark:text-zinc-400">
                  {sheet === "rechazar" ? "Queda guardado en el historial." : "El asistente lo lee y corrige la pieza."}
                  <textarea className={fieldCls} rows={4} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} autoFocus />
                </label>
                <div className="mt-4 grid gap-3">
                  <button
                    className={btnPrimary}
                    disabled={pending || !text.trim()}
                    onClick={() => run(() => (sheet === "rechazar" ? rejectPost(id, text) : requestChanges(id, text)))}
                  >
                    {sheet === "rechazar" ? "Rechazar" : "Enviar nota"}
                  </button>
                  <button className={btnGhost} onClick={() => setSheet(null)}>Cancelar</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
