import { NextResponse } from "next/server";
import { getStorage } from "@/lib/social/storage";
import { IngestError, feedbackForAssistant, ingestPost } from "@/lib/social/ingest";
import { fail, guard, readJson } from "@/lib/social/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    const storage = getStorage();
    if (!storage) throw new IngestError("El almacenamiento (R2) no está configurado", 503);
    return NextResponse.json(await ingestPost(await readJson(req), storage));
  } catch (e) {
    return fail(e);
  }
}

/** El asistente consulta qué piezas necesitan cambios o fueron rechazadas. */
export async function GET(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    return NextResponse.json({ feedback: await feedbackForAssistant() });
  } catch (e) {
    return fail(e);
  }
}
