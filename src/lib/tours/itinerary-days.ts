import type { CrewShow, ItineraryItem } from "@/types/tour-itinerary";

// Logica pura de la vista del itinerario: agrupar por dia, ordenar por hora
// y encontrar lo proximo. Sin dependencias de navegador ni de servidor.

export type DayEntry =
  | { type: "item"; key: string; time: string | null; item: ItineraryItem }
  | { type: "show"; key: string; time: string | null; show: CrewShow };

export interface ItineraryDay {
  /** "YYYY-MM-DD" */
  day: string;
  entries: DayEntry[];
}

/** "21:00 hrs" -> "21:00"; "9:30" -> "09:30"; texto sin hora -> null. */
export function parseTimeLabel(label: string | null | undefined): string | null {
  const m = /(\d{1,2})[:.h](\d{2})/.exec(label ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/**
 * Hora con la que se ubica un show en el dia: la del evento y, si no esta
 * cargada, la primera del timing (normalmente el montaje). Asi el show no
 * queda arriba de lo que pasa en la mañana solo por no tener hora propia.
 */
export function showStartTime(show: Pick<CrewShow, "eventTime" | "timing">): string | null {
  const own = parseTimeLabel(show.eventTime);
  if (own) return own;
  const times = show.timing.map((t) => parseTimeLabel(t.timeLabel)).filter((t): t is string => t !== null);
  return times.length ? times.sort()[0] : null;
}

/** Posicion dentro del dia: lo que no tiene hora va primero, salvo el alojamiento, que va al final (se llega a dormir). */
function sortKey(entry: DayEntry): string {
  if (entry.time) return `1${entry.time}`;
  return entry.type === "item" && entry.item.kind === "alojamiento" ? "2" : "0";
}

/** Dias con algo que mostrar, en orden. Dentro del dia: por hora; ver sortKey para lo que no tiene hora. */
export function buildDays(items: ItineraryItem[], shows: CrewShow[]): ItineraryDay[] {
  const byDay = new Map<string, DayEntry[]>();
  const push = (day: string, entry: DayEntry) => {
    const list = byDay.get(day);
    if (list) list.push(entry);
    else byDay.set(day, [entry]);
  };
  for (const item of items) push(item.day, { type: "item", key: `i-${item.id}`, time: item.startTime, item });
  for (const show of shows) push(show.date.slice(0, 10), { type: "show", key: `s-${show.id}`, time: showStartTime(show), show });

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, entries]) => ({
      day,
      entries: entries
        .map((entry, index) => ({ entry, index }))
        .sort((a, b) => sortKey(a.entry).localeCompare(sortKey(b.entry)) || a.index - b.index)
        .map(({ entry }) => entry),
    }));
}

/** Fecha local del dispositivo como "YYYY-MM-DD". */
export function localDay(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/**
 * Lo proximo en el itinerario: la primera entrada de hoy que todavia no
 * empieza (o sin hora) y, si hoy ya no queda nada, la primera de un dia
 * siguiente. null si la gira ya termino.
 */
export function nextEntry(days: ItineraryDay[], now: Date): { day: string; entry: DayEntry } | null {
  const today = localDay(now);
  const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  for (const d of days) {
    if (d.day < today) continue;
    for (const entry of d.entries) {
      if (d.day > today || entry.time === null || entry.time >= nowTime) return { day: d.day, entry };
    }
  }
  return null;
}

/** true si la entrada se edito despues de la ultima visita de la persona. */
export function isUpdatedSince(updatedAt: string, previousSeenAt: string | null): boolean {
  if (!previousSeenAt) return false;
  return new Date(updatedAt).getTime() > new Date(previousSeenAt).getTime();
}

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-12-11" -> "viernes 11 de diciembre" (sin desfase de zona horaria). */
export function longDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[weekday]} ${d} de ${MONTHS[m - 1]}`;
}

/** Dias entre dos fechas "YYYY-MM-DD" (b - a). */
export function daysBetween(a: string, b: string): number {
  const toUtc = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** "Hoy", "Mañana", "En 5 días", "Hace 2 días". */
export function relativeDay(day: string, now: Date): string {
  const diff = daysBetween(localDay(now), day);
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Mañana";
  if (diff === -1) return "Ayer";
  return diff > 0 ? `En ${diff} días` : `Hace ${-diff} días`;
}

export function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/**
 * Evento .ics de una entrada con hora, en hora local "flotante" (sin zona):
 * el calendario del telefono lo muestra a esa misma hora donde este la persona.
 * Sin hora de termino se asume una hora de duracion.
 */
export function buildIcs(e: { id: string; title: string; day: string; start: string; end: string | null; location: string | null; notes: string | null }): string {
  const stamp = (day: string, time: string) => `${day.replace(/-/g, "")}T${time.replace(":", "")}00`;
  const [h, m] = e.start.split(":").map(Number);
  const fallbackEnd = `${String(Math.min(h + 1, 23)).padStart(2, "0")}:${h === 23 ? "59" : String(m).padStart(2, "0")}`;
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Artist Pro//Itinerario//ES",
    "BEGIN:VEVENT",
    `UID:${e.id}@artistpro`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART:${stamp(e.day, e.start)}`,
    `DTEND:${stamp(e.day, e.end && e.end > e.start ? e.end : fallbackEnd)}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
    ...(e.notes ? [`DESCRIPTION:${esc(e.notes)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
