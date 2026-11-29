import { NextResponse } from "next/server";
import { getStorage } from "@/lib/social/storage";
import { IngestError, completeUploads } from "@/lib/social/ingest";
import { fail, guard, readJson } from "@/lib/social/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    const storage = getStorage();
    if (!storage) throw new IngestError("El almacenamiento (R2) no está configurado", 503);
    return NextResponse.json(await completeUploads(await readJson(req), storage));
  } catch (e) {
    return fail(e);
  }
}
