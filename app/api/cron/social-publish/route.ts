import { NextResponse } from "next/server";
import { bearerOk } from "@/lib/social/validate";
import { dryRun, runCron } from "@/lib/social/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(req: Request) {
  // Vercel Cron envía «Authorization: Bearer $CRON_SECRET»; el cron externo usa el mismo encabezado.
  if (!bearerOk(req.headers.get("authorization"), process.env.CRON_SECRET)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const r = await runCron();
    return NextResponse.json({ ok: true, dryRun: dryRun(), ...r });
  } catch (e) {
    console.error("[cron/social-publish]", e instanceof Error ? e.message : "error");
    return NextResponse.json({ ok: false, error: "Error interno" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
