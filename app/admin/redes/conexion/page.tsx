import { db } from "@/lib/admin/prisma";
import { requireOwner } from "@/lib/admin/session";
import { staffCanApprove } from "@/lib/social/queries";
import { dryRun } from "@/lib/social/store";
import { ConnectionView } from "../_components/views";

export const dynamic = "force-dynamic";

// Solo se muestra si cada variable existe (nunca su valor).
const VARS: [string, string?][] = [
  ["IG_USER_ID", "Id de la cuenta profesional de @krpos_"],
  ["IG_ACCESS_TOKEN", "Token del usuario del sistema"],
  ["R2_ACCOUNT_ID"], ["R2_ACCESS_KEY_ID"], ["R2_SECRET_ACCESS_KEY"], ["R2_BUCKET"], ["R2_PUBLIC_BASE_URL", "Dirección pública del bucket"],
  ["SOCIAL_INGEST_TOKEN", "Para que el asistente suba piezas"],
  ["CRON_SECRET", "Para que el cron pueda llamar al publicador"],
  ["META_APP_ID", "Opcional: mejora la validación del token"], ["META_APP_SECRET", "Opcional"],
];

export default async function RedesConexion() {
  await requireOwner();
  const last = await db.socialEvent.findFirst({ where: { actor: "publicador" }, orderBy: { at: "desc" }, select: { at: true } }).catch(() => null);
  return (
    <ConnectionView
      data={{
        dry: dryRun(),
        checks: VARS.map(([label, hint]) => ({ label, hint, ok: !!process.env[label] })),
        staffCanApprove: await staffCanApprove(),
        cronUrl: "https://krsystem-corp.com/api/cron/social-publish",
        lastRun: last?.at ?? null,
      }}
    />
  );
}
