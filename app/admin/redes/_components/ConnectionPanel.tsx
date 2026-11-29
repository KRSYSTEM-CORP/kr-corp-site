"use client";

import { useState, useTransition } from "react";
import { setStaffCanApprove, testConnection, type ConnectionResult } from "@/lib/social/actions";
import { btnGhost, btnPrimary } from "./ui";

export function TestConnection() {
  const [pending, start] = useTransition();
  const [r, setR] = useState<ConnectionResult | null>(null);
  const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-VE", { timeZone: "America/Caracas", dateStyle: "long" }) : "No caduca");
  return (
    <div className="space-y-3">
      <button className={btnPrimary} disabled={pending} onClick={() => start(async () => setR(await testConnection().catch(() => ({ ok: false, msg: "No se pudo hacer la prueba." }))))}>
        {pending ? "Probando…" : "Probar conexión (no publica)"}
      </button>
      {r && (
        <div role="status" className={`rounded-2xl p-3 ${r.ok ? "bg-emerald-500/15" : "bg-red-500/15"}`}>
          <p className="font-semibold">{r.msg}</p>
          {r.info && (
            <dl className="mt-2 space-y-1 text-sm">
              <div>Cuenta: <b>{r.info.account ? `@${r.info.account.username}` : "no se pudo leer"}</b>{r.info.account?.followers != null && ` · ${r.info.account.followers} seguidores`}</div>
              <div>Token caduca: <b>{fmt(r.info.expiresAt)}</b></div>
              <div>Acceso a datos hasta: <b>{fmt(r.info.dataAccessExpiresAt)}</b></div>
              <div>Permisos: {r.info.scopes.length ? r.info.scopes.join(", ") : "ninguno"}</div>
              {r.info.missingScopes.length > 0 && <div className="font-semibold text-red-700 dark:text-red-300">Faltan: {r.info.missingScopes.join(", ")}</div>}
              {r.info.error && <div className="text-red-700 dark:text-red-300">{r.info.error}</div>}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}

export function StaffToggle({ enabled }: { enabled: boolean }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useState(enabled);
  return (
    <button
      className={btnGhost}
      disabled={pending}
      aria-pressed={on}
      onClick={() => start(async () => { const r = await setStaffCanApprove(!on).catch(() => null); if (r?.ok) setOn(!on); })}
    >
      {on ? "El equipo puede aprobar: desactivar" : "Solo el dueño aprueba: permitir al equipo"}
    </button>
  );
}
