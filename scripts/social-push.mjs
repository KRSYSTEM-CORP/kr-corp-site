#!/usr/bin/env node
// Sube piezas de Instagram al módulo «Redes» (quedan POR APROBAR en el teléfono del dueño).
//
//   SOCIAL_INGEST_TOKEN=... node scripts/social-push.mjs <carpeta> [--manifest archivo] [--textos carpeta] [--base URL] [--solo R-001,P-004] [--dry-run]
//
// Manifiesto (CSV o JSON). Dos formatos:
//  1) Propio, columnas: pieza, tipo, fecha_hora, titulo, texto, archivos
//       pieza      R-001, P-004, S-0003…           tipo  REEL | POST | CARRUSEL | HISTORIA (también en inglés)
//       fecha_hora «2026-11-30 19:30» (hora de Caracas) o ISO con zona   texto  pie de foto (o ruta a un .md/.txt)
//       archivos   nombres dentro de la carpeta separados por | (si se omite, se buscan los que empiecen por la pieza)
//  2) control/CALENDARIO.csv de marketing/instagram (fecha,día,formato,pilar,id_pieza,tema,gancho,estado,hora_publicacion,notas):
//     el texto sale de los .md de la carpeta (### id-pieza → pie de foto) y los archivos se buscan por id_pieza.
// Nunca imprime el token. Variables: SOCIAL_INGEST_TOKEN, SOCIAL_BASE_URL (por defecto https://krsystem-corp.com).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const has = (n) => args.includes(`--${n}`);
const VALUE_FLAGS = ["--manifest", "--textos", "--base", "--solo"];
const positional = args.filter((a, i) => !a.startsWith("--") && !VALUE_FLAGS.includes(args[i - 1]));
const folder = positional[0] ? resolve(positional[0]) : null;
if (!folder || !existsSync(folder)) { console.error("Uso: node scripts/social-push.mjs <carpeta> [--manifest archivo] [--textos carpeta] [--solo ID,ID] [--dry-run]"); process.exit(1); }
const DRY = has("dry-run");
const BASE = (flag("base") ?? process.env.SOCIAL_BASE_URL ?? "https://krsystem-corp.com").replace(/\/+$/, "");
const TOKEN = process.env.SOCIAL_INGEST_TOKEN;
if (!DRY && !TOKEN) { console.error("Falta SOCIAL_INGEST_TOKEN en el entorno."); process.exit(1); }

// ---------- lectura de CSV / JSON ----------
function parseCsv(text) {
  const rows = []; let row = [], cur = "", q = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((c) => c.trim())) rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); if (row.some((c) => c.trim())) rows.push(row); }
  const [head, ...body] = rows;
  const keys = head.map((h) => h.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

function findManifest() {
  const explicit = flag("manifest");
  if (explicit) return resolve(explicit);
  for (const n of ["manifiesto.csv", "manifiesto.json", "manifest.csv", "manifest.json"]) if (existsSync(join(folder, n))) return join(folder, n);
  return null;
}

// ---------- textos .md (### id → pie de foto) ----------
function loadTexts(dirs) {
  const map = new Map();
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.toLowerCase().endsWith(".md"))) {
      const lines = readFileSync(join(dir, f), "utf8").split(/\r?\n/);
      let key = null, buf = [];
      const flush = () => { if (key) map.set(key, buf.join("\n").split(/\n(?=Comentario fijado:)/i)[0].trim()); };
      for (const line of lines) {
        const h = /^#{2,4}\s+(.+?)\s*$/.exec(line);
        if (h) { flush(); key = h[1].toLowerCase().split(/\s+/)[0].replace(/[·:]+$/, ""); buf = []; } else buf.push(line);
      }
      flush();
    }
  }
  return map;
}
function textFor(id, texts) {
  const k = id.toLowerCase();
  if (texts.has(k)) return texts.get(k);
  for (const [key, v] of texts) if (key === k || key.startsWith(`${k}-`)) return v;
  return null;
}

// ---------- normalización ----------
const KIND = { reel: "REEL", reels: "REEL", post: "POST", publicacion: "POST", foto: "POST", imagen: "POST", carrusel: "CAROUSEL", carousel: "CAROUSEL", historia: "STORY", historias: "STORY", story: "STORY", stories: "STORY" };
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
function toUtcIso(v) {
  const s = String(v).trim();
  if (/[zZ]$|[+-]\d\d:?\d\d$/.test(s) && s.includes("T")) return new Date(s).toISOString();
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(s);
  if (!m) throw new Error(`fecha_hora inválida: «${s}» (usa 2026-11-30 19:30, hora de Caracas)`);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 4, +m[5])).toISOString(); // Caracas = UTC-4
}
function entriesFromManifest(file, texts) {
  if (file.endsWith(".json")) return JSON.parse(readFileSync(file, "utf8")).map((r) => ({ pieceId: r.pieza ?? r.pieceId, kind: KIND[norm(r.tipo ?? r.kind)], when: r.fecha_hora ?? r.scheduledAt, title: r.titulo ?? r.title, caption: r.texto ?? r.caption, files: r.archivos ?? r.files, week: r.semana }));
  const rows = parseCsv(readFileSync(file, "utf8"));
  if (rows[0] && "id_pieza" in rows[0]) {
    // formato CALENDARIO.csv
    return rows.filter((r) => r.id_pieza).map((r) => {
      const t = /(\d{1,2}):(\d{2})/.exec(r.hora_publicacion ?? "");
      return { pieceId: r.id_pieza, kind: KIND[norm(r.formato)], when: t ? `${r.fecha} ${t[1]}:${t[2]}` : null, title: r.tema, caption: textFor(r.id_pieza, texts) ?? r.gancho, files: null, week: null, note: r.notas };
    });
  }
  return rows.map((r) => ({ pieceId: r.pieza, kind: KIND[norm(r.tipo)], when: r.fecha_hora, title: r.titulo, caption: r.texto, files: r.archivos, week: r.semana }));
}

// ---------- archivos ----------
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4", ".mov": "video/quicktime" };
function listFor(id) {
  const k = id.toLowerCase();
  return readdirSync(folder).filter((f) => !f.startsWith(".") && !f.startsWith("_") && MIME[extname(f).toLowerCase()] && f.toLowerCase().startsWith(k)).sort();
}
function imageSize(buf) {
  if (buf.readUInt32BE(0) === 0x89504e47) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let o = 2;
    while (o < buf.length) {
      if (buf[o] !== 0xff) { o++; continue; }
      const m = buf[o + 1], len = buf.readUInt16BE(o + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { height: buf.readUInt16BE(o + 5), width: buf.readUInt16BE(o + 7) };
      o += 2 + len;
    }
  }
  return {};
}
function videoInfo(path) {
  try {
    const out = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", path], { encoding: "utf8" });
    const j = JSON.parse(out);
    return { width: j.streams?.[0]?.width, height: j.streams?.[0]?.height, durationMs: j.format?.duration ? Math.round(parseFloat(j.format.duration) * 1000) : undefined };
  } catch { return {}; }
}
let tmp;
function toJpeg(path) { // Instagram solo acepta JPEG por la API: se convierte el PNG
  tmp ??= mkdtempSync(join(tmpdir(), "social-push-"));
  const out = join(tmp, `${basename(path, extname(path))}.jpg`);
  try { execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "92", path, "--out", out], { stdio: "ignore" }); }
  catch { execFileSync("ffmpeg", ["-y", "-v", "error", "-i", path, "-q:v", "2", out]); }
  return out;
}
function prepareFile(path) {
  let p = path, ext = extname(path).toLowerCase();
  if (ext === ".png") { p = toJpeg(path); ext = ".jpg"; }
  const bytes = readFileSync(p);
  const mime = MIME[ext];
  const dims = mime.startsWith("image/") ? imageSize(bytes) : videoInfo(p);
  return { path: p, bytes, meta: { mime, sizeBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), ...Object.fromEntries(Object.entries(dims).filter(([, v]) => v)) } };
}

// ---------- red ----------
async function api(path, body) {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} → ${res.status} ${j.error ?? ""} ${(j.details ?? []).join(" | ")}`);
  return j;
}
async function put(url, headers, bytes) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { method: "PUT", headers: { ...headers, "Content-Length": String(bytes.length) }, body: bytes });
      if (r.ok) return;
      if (i === 3) throw new Error(`subida rechazada (${r.status})`);
    } catch (e) { if (i === 3) throw e; await new Promise((r) => setTimeout(r, 1500 * i)); }
  }
}

// ---------- principal ----------
const manifestFile = findManifest();
if (!manifestFile) { console.error("No encontré manifiesto. Pásalo con --manifest (CSV o JSON)."); process.exit(1); }
const texts = loadTexts([folder, ...(flag("textos") ? [resolve(flag("textos"))] : [])]);
const only = flag("solo")?.split(",").map((s) => s.trim().toLowerCase());
const entries = entriesFromManifest(manifestFile, texts).filter((e) => !only || only.includes(String(e.pieceId).toLowerCase()));

let okCount = 0; const failed = [];
for (const e of entries) {
  try {
    if (!e.pieceId || !e.kind || !e.when) throw new Error("faltan pieza, tipo o fecha_hora");
    let caption = e.caption ?? "";
    if (caption && /\.(md|txt)$/i.test(caption) && existsSync(join(folder, caption))) caption = readFileSync(join(folder, caption), "utf8").trim();
    const names = (e.files ? String(Array.isArray(e.files) ? e.files.join("|") : e.files).split(/[|;]/).map((s) => s.trim()).filter(Boolean) : listFor(e.pieceId));
    if (names.length === 0) throw new Error("no hay archivos para esta pieza en la carpeta");
    const files = names.map((n) => { const p = join(folder, n); if (!existsSync(p) || !statSync(p).isFile()) throw new Error(`no existe ${n}`); return prepareFile(p); });
    const payload = { pieceId: e.pieceId, kind: e.kind, title: e.title || e.pieceId, caption, scheduledAt: toUtcIso(e.when), ...(e.week ? { weekLabel: e.week } : {}), media: files.map((f) => f.meta) };
    if (DRY) { console.log(`[simulacro] ${e.pieceId} ${e.kind} ${payload.scheduledAt} · ${files.length} archivo(s) · ${caption.length} caracteres`); okCount++; continue; }
    const res = await api("/api/social/ingest", payload);
    for (const u of res.uploads) await put(u.uploadUrl, u.headers, files[u.order].bytes);
    const done = await api("/api/social/ingest/complete", { pieceId: e.pieceId, files: files.map((f, order) => ({ order, sha256: f.meta.sha256 })) });
    if (!done.ready) throw new Error(`subida incompleta: ${done.files.filter((f) => !f.ok).map((f) => f.problem).join(" ")}`);
    console.log(`OK  ${e.pieceId}  (${files.length} archivo(s)) → por aprobar`);
    okCount++;
  } catch (err) {
    failed.push(e.pieceId);
    console.error(`ERR ${e.pieceId ?? "?"}: ${err.message}`);
  }
}
console.log(`\n${okCount} pieza(s) subida(s)${DRY ? " (simulacro)" : ""}; ${failed.length} con error${failed.length ? `: ${failed.join(", ")}` : ""}.`);
process.exit(failed.length ? 2 : 0);
