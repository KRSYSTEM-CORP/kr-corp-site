// Fechas del módulo Redes: se guardan en UTC y se muestran/introducen en America/Caracas
// (UTC-4 fijo: Venezuela no usa horario de verano).

export const TZ = "America/Caracas";
const OFFSET_MIN = -4 * 60;

/** «2026-11-30» + «19:30» (hora de Caracas) → Date UTC. */
export function caracasToUtc(date: string, time: string): Date {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) throw new Error(`Fecha u hora inválida: «${date} ${time}»`);
  const [y, mo, da, h, mi] = [+d[1], +d[2], +d[3], +t[1], +t[2]];
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || h > 23 || mi > 59) throw new Error(`Fecha u hora inválida: «${date} ${time}»`);
  const ms = Date.UTC(y, mo - 1, da, h, mi) - OFFSET_MIN * 60_000;
  const out = new Date(ms);
  // rechaza 31 de febrero, etc.
  const back = toCaracasParts(out);
  if (back.date !== date.trim()) throw new Error(`Fecha inválida: «${date}»`);
  return out;
}

export function toCaracasParts(d: Date): { date: string; time: string; weekday: number } {
  const s = new Date(d.getTime() + OFFSET_MIN * 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${s.getUTCFullYear()}-${p(s.getUTCMonth() + 1)}-${p(s.getUTCDate())}`,
    time: `${p(s.getUTCHours())}:${p(s.getUTCMinutes())}`,
    weekday: s.getUTCDay(), // 0 = domingo
  };
}

/** Valor para <input type="datetime-local"> en hora de Caracas. */
export const toInputValue = (d: Date) => {
  const p = toCaracasParts(d);
  return `${p.date}T${p.time}`;
};
export const fromInputValue = (v: string): Date => {
  const [date, time] = v.split("T");
  return caracasToUtc(date, time ?? "");
};

const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function formatTime(d: Date): string {
  const { time } = toCaracasParts(d);
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}
export function formatDay(d: Date): string {
  const p = toCaracasParts(d);
  const [, mo, da] = p.date.split("-").map(Number);
  return `${DAYS[p.weekday]} ${da} ${MONTHS[mo - 1]}`;
}
export const formatDateTime = (d: Date) => `${formatDay(d)}, ${formatTime(d)}`;

/** Lunes (fecha de Caracas, «YYYY-MM-DD») de la semana que contiene a d. */
export function weekStartOf(d: Date): string {
  const p = toCaracasParts(d);
  return addDays(p.date, -((p.weekday + 6) % 7));
}
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}
/** Rango UTC [inicio, fin) de un día de Caracas. */
export function dayRange(date: string): { start: Date; end: Date } {
  return { start: caracasToUtc(date, "00:00"), end: caracasToUtc(addDays(date, 1), "00:00") };
}
export function weekRange(monday: string): { start: Date; end: Date } {
  return { start: caracasToUtc(monday, "00:00"), end: caracasToUtc(addDays(monday, 7), "00:00") };
}
