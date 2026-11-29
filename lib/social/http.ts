import "server-only";
import { NextResponse } from "next/server";
import { bearerOk, makeLimiter } from "./validate";
import { IngestError } from "./ingest";

const limited = makeLimiter(60);
const MAX_BODY = 64 * 1024;

/** Límite de solicitudes + Bearer SOCIAL_INGEST_TOKEN. Devuelve la respuesta de rechazo o null. */
export function guard(req: Request): NextResponse | null {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (limited(ip)) return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 });
  if (!bearerOk(req.headers.get("authorization"), process.env.SOCIAL_INGEST_TOKEN)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return null;
}

export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new IngestError("Cuerpo demasiado grande", 413);
  try {
    return JSON.parse(text);
  } catch {
    throw new IngestError("JSON inválido", 400);
  }
}

export function fail(e: unknown): NextResponse {
  if (e instanceof IngestError) return NextResponse.json({ error: e.message, details: e.details }, { status: e.status });
  console.error("[social]", e instanceof Error ? e.message : "error");
  return NextResponse.json({ error: "Error interno" }, { status: 500 });
}
