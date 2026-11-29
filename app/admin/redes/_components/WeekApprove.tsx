"use client";

import { useState, useTransition } from "react";
import { approveWeek, type ActionResult } from "@/lib/social/actions";
import { btnGhost, btnGreen } from "./ui";

export function WeekApprove({ monday, count }: { monday: string; count: number }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  if (count === 0 && !result) return null;
  return (
    <div className="mt-4">
      {result && <p role="status" className={`mb-3 rounded-2xl p-3 font-medium ${result.ok ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" : "bg-red-500/15 text-red-800 dark:text-red-300"}`}>{result.msg}</p>}
      {count > 0 && <button className={btnGreen} onClick={() => setOpen(true)}>Aprobar toda la semana ({count})</button>}
      {open && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-end bg-black/60 sm:items-center sm:justify-center" onClick={() => setOpen(false)}>
          <div className="w-full rounded-t-3xl bg-white p-5 pb-[max(20px,env(safe-area-inset-bottom))] dark:bg-zinc-900 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold">¿Aprobar {count} pieza{count === 1 ? "" : "s"}?</h3>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">Saldrán solas a la hora de cada una. Las que tengan algún problema quedan por aprobar y te avisamos.</p>
            <div className="mt-4 grid gap-3">
              <button className={btnGreen} disabled={pending} onClick={() => start(async () => { setResult(await approveWeek(monday).catch(() => ({ ok: false, msg: "No se pudo aprobar." }))); setOpen(false); })}>
                {pending ? "Aprobando…" : "Sí, aprobar todo"}
              </button>
              <button className={btnGhost} onClick={() => setOpen(false)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
