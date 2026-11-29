import { describe, expect, it } from "vitest";
import { availableActions, backoffMs, canTransition, assertTransition } from "../status";
import { addDays, caracasToUtc, formatTime, fromInputValue, toCaracasParts, toInputValue, weekRange, weekStartOf } from "../time";
import { IngestSchema, bearerOk, captionIssues, countHashtags, mediaIssues, postMediaIssues, sanitizeText, makeLimiter } from "../validate";

describe("máquina de estados", () => {
  it("permite el camino normal y bloquea saltos", () => {
    expect(canTransition("PENDIENTE", "APROBADO")).toBe(true);
    expect(canTransition("APROBADO", "PUBLICANDO")).toBe(true);
    expect(canTransition("PUBLICANDO", "PUBLICADO")).toBe(true);
    expect(canTransition("PENDIENTE", "PUBLICADO")).toBe(false);
    expect(canTransition("PUBLICADO", "PENDIENTE")).toBe(false);
    expect(() => assertTransition("RECHAZADO", "APROBADO")).toThrow();
  });
  it("las acciones dependen del estado, el permiso y los archivos", () => {
    expect(availableActions("PENDIENTE", { canApprove: true, mediaReady: true })).toContain("aprobar");
    expect(availableActions("PENDIENTE", { canApprove: true, mediaReady: false })).not.toContain("aprobar");
    expect(availableActions("PENDIENTE", { canApprove: false, mediaReady: true })).not.toContain("aprobar");
    expect(availableActions("PUBLICADO", { canApprove: true, mediaReady: true })).toEqual([]);
    expect(availableActions("APROBADO", { canApprove: true, mediaReady: true })).toContain("pausar");
  });
  it("la espera entre reintentos crece", () => {
    expect(backoffMs(1)).toBeLessThan(backoffMs(2));
    expect(backoffMs(2)).toBeLessThan(backoffMs(3));
  });
});

describe("fechas America/Caracas", () => {
  it("19:30 en Caracas son las 23:30 UTC", () => {
    expect(caracasToUtc("2026-11-30", "19:30").toISOString()).toBe("2026-11-30T23:30:00.000Z");
  });
  it("cruza el día: 21:00 en Caracas es 01:00 UTC del día siguiente", () => {
    expect(caracasToUtc("2026-12-31", "21:00").toISOString()).toBe("2027-01-01T01:00:00.000Z");
  });
  it("ida y vuelta coincide con Intl", () => {
    const d = caracasToUtc("2026-12-01", "08:45");
    expect(toCaracasParts(d)).toMatchObject({ date: "2026-12-01", time: "08:45" });
    const intl = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Caracas", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
    expect(intl).toBe("08:45");
    expect(fromInputValue(toInputValue(d)).getTime()).toBe(d.getTime());
  });
  it("rechaza fechas imposibles", () => {
    expect(() => caracasToUtc("2026-02-31", "10:00")).toThrow();
    expect(() => caracasToUtc("2026-11-30", "25:00")).toThrow();
  });
  it("semanas empiezan el lunes", () => {
    expect(weekStartOf(caracasToUtc("2026-12-02", "10:00"))).toBe("2026-11-30"); // miércoles
    expect(weekStartOf(caracasToUtc("2026-12-06", "23:00"))).toBe("2026-11-30"); // domingo
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    const { start, end } = weekRange("2026-11-30");
    expect(end.getTime() - start.getTime()).toBe(7 * 86400_000);
  });
  it("formatea la hora en 12 h", () => {
    expect(formatTime(caracasToUtc("2026-11-30", "19:30"))).toBe("7:30 p. m.");
    expect(formatTime(caracasToUtc("2026-11-30", "00:05"))).toBe("12:05 a. m.");
  });
});

describe("validaciones", () => {
  const vid = { mime: "video/mp4", sizeBytes: 5_000_000, width: 1080, height: 1920, durationMs: 30_000 };
  const img = { mime: "image/jpeg", sizeBytes: 500_000, width: 1080, height: 1350 };
  it("reel 9:16 válido; horizontal no", () => {
    expect(mediaIssues("REEL", vid)).toEqual([]);
    expect(mediaIssues("REEL", { ...vid, width: 1920, height: 1080 }).join()).toMatch(/9:16/);
  });
  it("tamaños y tipos", () => {
    expect(mediaIssues("REEL", { ...vid, sizeBytes: 301 * 1024 * 1024 }).join()).toMatch(/300 MB/);
    expect(mediaIssues("POST", { ...img, sizeBytes: 9 * 1024 * 1024 }).join()).toMatch(/8 MB/);
    expect(mediaIssues("POST", { mime: "image/png", sizeBytes: 10 }).join()).toMatch(/no permitido/);
    expect(mediaIssues("POST", vid).join()).toMatch(/imagen/);
  });
  it("carrusel: 2 a 10 láminas con la misma proporción", () => {
    expect(postMediaIssues("CAROUSEL", [img])).not.toEqual([]);
    expect(postMediaIssues("CAROUSEL", [img, img])).toEqual([]);
    expect(postMediaIssues("CAROUSEL", [img, { ...img, width: 1080, height: 1080 }]).join()).toMatch(/misma proporción/);
    expect(postMediaIssues("REEL", [vid, vid]).join()).toMatch(/exactamente 1/);
  });
  it("texto: 2200 caracteres y 30 hashtags", () => {
    expect(captionIssues("a".repeat(2201))).toHaveLength(1);
    const many = Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ");
    expect(countHashtags(many)).toBe(31);
    expect(captionIssues(many).join()).toMatch(/hashtags/);
    expect(captionIssues("hola #uno #dos")).toEqual([]);
  });
  it("sanea caracteres de control", () => {
    expect(sanitizeText("  hola\u0000 \r\nmundo‮  ")).toBe("hola\nmundo");
  });
  it("el ingreso exige datos válidos", () => {
    const ok = { pieceId: "R-001", kind: "REEL", title: "t", caption: "x", scheduledAt: "2026-11-30T23:30:00Z", media: [vid] };
    expect(IngestSchema.safeParse(ok).success).toBe(true);
    expect(IngestSchema.safeParse({ ...ok, pieceId: "../x" }).success).toBe(false);
    expect(IngestSchema.safeParse({ ...ok, kind: "VIDEO" }).success).toBe(false);
    expect(IngestSchema.safeParse({ ...ok, media: [] }).success).toBe(false);
    expect(IngestSchema.safeParse({ ...ok, scheduledAt: "mañana" }).success).toBe(false);
  });
  it("token Bearer en tiempo constante", () => {
    const secret = "x".repeat(32);
    expect(bearerOk(`Bearer ${secret}`, secret)).toBe(true);
    expect(bearerOk(`Bearer ${secret}y`, secret)).toBe(false);
    expect(bearerOk(null, secret)).toBe(false);
    expect(bearerOk(`Bearer ${secret}`, undefined)).toBe(false);
    expect(bearerOk("Bearer corto", "corto")).toBe(false); // secretos cortos no se aceptan
  });
  it("limitador", () => {
    const l = makeLimiter(2);
    expect([l("a", 0), l("a", 1), l("a", 2)]).toEqual([false, false, true]);
    expect(l("a", 70_000)).toBe(false);
  });
});
