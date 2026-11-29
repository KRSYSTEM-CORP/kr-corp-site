// Máquina de estados de las piezas (pura: sin base de datos, se prueba sola).

export const STATUSES = ["BORRADOR", "PENDIENTE", "APROBADO", "PROGRAMADO", "PUBLICANDO", "PUBLICADO", "RECHAZADO", "ERROR"] as const;
export type Status = (typeof STATUSES)[number];
export const KINDS = ["REEL", "POST", "CAROUSEL", "STORY"] as const;
export type Kind = (typeof KINDS)[number];

export const MAX_ATTEMPTS = 3;

const T: Record<Status, Status[]> = {
  BORRADOR: ["PENDIENTE"],
  PENDIENTE: ["APROBADO", "RECHAZADO", "BORRADOR"],
  APROBADO: ["PUBLICANDO", "PENDIENTE", "RECHAZADO"],
  PROGRAMADO: ["PUBLICANDO", "PENDIENTE", "RECHAZADO"],
  PUBLICANDO: ["PUBLICADO", "ERROR", "APROBADO"],
  PUBLICADO: [],
  RECHAZADO: ["PENDIENTE", "BORRADOR"],
  ERROR: ["APROBADO", "PENDIENTE", "RECHAZADO"],
};

export function canTransition(from: Status, to: Status): boolean {
  return T[from].includes(to);
}

/** Lanza si el cambio no está permitido. */
export function assertTransition(from: Status, to: Status): void {
  if (!canTransition(from, to)) throw new Error(`Cambio no permitido: ${from} → ${to}`);
}

/** Estados en los que el cron puede tomar la pieza. */
export const PUBLISHABLE: Status[] = ["APROBADO", "PROGRAMADO"];

export type PostAction = "aprobar" | "rechazar" | "cambios" | "pausar" | "publicarAhora" | "editar" | "reabrir" | "reintentar";

/** Qué acciones están disponibles para una pieza (y si el usuario puede aprobar). */
export function availableActions(status: Status, opts: { canApprove: boolean; mediaReady: boolean }): PostAction[] {
  const out: PostAction[] = [];
  const { canApprove, mediaReady } = opts;
  switch (status) {
    case "BORRADOR":
      out.push("editar");
      break;
    case "PENDIENTE":
      out.push("editar", "cambios");
      if (canApprove) out.push("rechazar");
      if (canApprove && mediaReady) out.push("aprobar", "publicarAhora");
      break;
    case "APROBADO":
    case "PROGRAMADO":
      out.push("editar", "pausar");
      if (canApprove) out.push("publicarAhora", "rechazar");
      break;
    case "RECHAZADO":
      out.push("reabrir", "cambios");
      break;
    case "ERROR":
      out.push("editar");
      if (canApprove && mediaReady) out.push("reintentar");
      out.push("pausar");
      break;
    default:
      break;
  }
  return out;
}

/** Etiqueta y tono del chip de estado. */
export function statusChip(status: Status, simulated = false): { label: string; tone: "g" | "w" | "r" | "n" | "b" } {
  switch (status) {
    case "BORRADOR": return { label: "Borrador", tone: "n" };
    case "PENDIENTE": return { label: "Por aprobar", tone: "w" };
    case "APROBADO": return { label: "Aprobado", tone: "b" };
    case "PROGRAMADO": return { label: "Programado", tone: "b" };
    case "PUBLICANDO": return { label: "Publicando…", tone: "b" };
    case "PUBLICADO": return { label: simulated ? "Simulado" : "Publicado", tone: simulated ? "n" : "g" };
    case "RECHAZADO": return { label: "Rechazado", tone: "r" };
    case "ERROR": return { label: "Error", tone: "r" };
  }
}

export const KIND_LABEL: Record<Kind, string> = { REEL: "Reel", POST: "Publicación", CAROUSEL: "Carrusel", STORY: "Historia" };

/** Espera antes del reintento n (1.º fallo → 5 min, 2.º → 20 min). */
export function backoffMs(attempt: number): number {
  return [5, 20, 60][Math.min(Math.max(attempt, 1), 3) - 1] * 60_000;
}
