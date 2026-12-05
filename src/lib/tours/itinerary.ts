import { randomInt } from "crypto";
import {
  ITINERARY_KINDS,
  TOUR_INFO_KINDS,
  type ItineraryItem,
  type ItineraryKind,
  type TourInfoItem,
  type TourInfoKind,
  type TourTip,
} from "@/types/tour-itinerary";

// Logica de servidor del itinerario: validar lo que llega del formulario y
// convertir filas de Supabase (snake_case) a los tipos del front.

export const TOUR_WALL_BUCKET = "tour-wall";
export const WALL_IMAGE_EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Texto opcional: recorta, limita el largo y deja null si queda vacio. */
function optionalText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function isValidDay(value: unknown): value is string {
  if (typeof value !== "string" || !DAY_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

type Parsed = { update: Record<string, unknown>; error: null } | { update: null; error: string };

/**
 * Valida el cuerpo de una entrada del itinerario. Con `partial` (edicion)
 * solo se revisan los campos presentes; sin el, dia y titulo son obligatorios.
 */
export function parseItineraryItem(body: Record<string, unknown>, partial: boolean): Parsed {
  const update: Record<string, unknown> = {};
  const has = (k: string) => k in body;

  if (has("day") || !partial) {
    if (!isValidDay(body.day)) return { update: null, error: "La fecha no es válida" };
    update.day = body.day;
  }
  if (has("title") || !partial) {
    const title = optionalText(body.title, 200);
    if (!title) return { update: null, error: "Falta el título" };
    update.title = title;
  }
  for (const [key, col] of [["startTime", "start_time"], ["endTime", "end_time"]] as const) {
    if (!has(key)) continue;
    const v = body[key];
    if (v === null || v === "") update[col] = null;
    else if (typeof v === "string" && TIME_RE.test(v)) update[col] = v;
    else return { update: null, error: "La hora debe tener formato HH:MM" };
  }
  if (has("kind")) {
    if (!ITINERARY_KINDS.includes(body.kind as ItineraryKind)) return { update: null, error: "Tipo de entrada no válido" };
    update.kind = body.kind;
  }
  if (has("place")) update.place = optionalText(body.place, 200);
  if (has("address")) update.address = optionalText(body.address, 300);
  if (has("notes")) update.notes = optionalText(body.notes, 2000);
  if (has("showId")) {
    if (body.showId === null || body.showId === "") update.show_id = null;
    else if (isUuid(body.showId)) update.show_id = body.showId;
    else return { update: null, error: "Fecha de show no válida" };
  }
  if (has("audience")) {
    const a = body.audience;
    if (a === null || (Array.isArray(a) && a.length === 0)) update.audience = null;
    else if (Array.isArray(a) && a.every(isUuid)) update.audience = Array.from(new Set(a as string[]));
    else return { update: null, error: "La lista de personas no es válida" };
  }

  if (Object.keys(update).length === 0) return { update: null, error: "Nada que guardar" };
  return { update, error: null };
}

export function parseInfoItem(body: Record<string, unknown>): Parsed {
  const title = optionalText(body.title, 200);
  if (!title) return { update: null, error: "Falta el título" };
  const kind = TOUR_INFO_KINDS.includes(body.kind as TourInfoKind) ? body.kind : "otro";
  const url = optionalText(body.url, 500);
  if (url && !/^https?:\/\//i.test(url)) return { update: null, error: "El enlace debe empezar con http:// o https://" };
  return {
    update: { title, kind, detail: optionalText(body.detail, 2000), phone: optionalText(body.phone, 40), url },
    error: null,
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const hhmm = (v: any): string | null => (typeof v === "string" && v.length >= 5 ? v.slice(0, 5) : null);

export function mapItineraryItem(r: any): ItineraryItem {
  return {
    id: r.id,
    day: r.day,
    startTime: hhmm(r.start_time),
    endTime: hhmm(r.end_time),
    kind: r.kind,
    title: r.title,
    place: r.place ?? null,
    address: r.address ?? null,
    notes: r.notes ?? null,
    showId: r.show_id ?? null,
    audience: Array.isArray(r.audience) && r.audience.length > 0 ? r.audience : null,
    updatedAt: r.updated_at,
  };
}

export function mapInfoItem(r: any): TourInfoItem {
  return { id: r.id, kind: r.kind, title: r.title, detail: r.detail ?? null, phone: r.phone ?? null, url: r.url ?? null };
}
export function mapTip(r: any): TourTip {
  return { id: r.id, day: r.day ?? null, body: r.body };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function parseTip(body: Record<string, unknown>): Parsed {
  const text = optionalText(body.body, 400);
  if (!text) return { update: null, error: "Escribe el consejo" };
  if (body.day !== null && body.day !== undefined && body.day !== "" && !isValidDay(body.day)) {
    return { update: null, error: "La fecha no es válida" };
  }
  return { update: { body: text, day: body.day || null }, error: null };
}

// Sin 0/O, 1/l/I: la clave se dicta o se manda por mensaje.
const PASSWORD_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Clave inicial de una cuenta de gira: 12 caracteres faciles de copiar. */
export function generateCrewPassword(): string {
  let out = "";
  for (let i = 0; i < 12; i += 1) out += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  return out;
}

/** Ruta valida de una foto del muro de ESTA gira: "{tourId}/{uuid}.{ext}". */
export function isWallImagePath(tourId: string, path: unknown): path is string {
  if (typeof path !== "string") return false;
  const [folder, file, ...rest] = path.split("/");
  if (rest.length > 0 || folder !== tourId || !file) return false;
  const [name, ext] = file.split(".");
  return isUuid(name) && Object.values(WALL_IMAGE_EXT_BY_MIME).includes(ext);
}
