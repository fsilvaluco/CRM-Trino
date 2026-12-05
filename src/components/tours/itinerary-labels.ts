import { BedDouble, Bus, CalendarDays, Coffee, Mic2, Newspaper, Plane, SlidersHorizontal, Utensils, type LucideIcon } from "lucide-react";
import type { ItineraryKind, TourInfoKind } from "@/types/tour-itinerary";

export const KIND_LABEL: Record<ItineraryKind, string> = {
  traslado: "Traslado",
  vuelo: "Vuelo",
  alojamiento: "Alojamiento",
  prueba_sonido: "Prueba de sonido",
  show: "Show",
  comida: "Comida",
  prensa: "Prensa",
  libre: "Día libre",
  otro: "Otro",
};

export const KIND_ICON: Record<ItineraryKind, LucideIcon> = {
  traslado: Bus,
  vuelo: Plane,
  alojamiento: BedDouble,
  prueba_sonido: SlidersHorizontal,
  show: Mic2,
  comida: Utensils,
  prensa: Newspaper,
  libre: Coffee,
  otro: CalendarDays,
};

export const INFO_KIND_LABEL: Record<TourInfoKind, string> = {
  contacto: "Contacto",
  alojamiento: "Alojamiento",
  documento: "Documento",
  otro: "Otro",
};

/** "07:30" o "07:30 – 09:00"; sin hora -> "Sin hora". */
export function timeRange(start: string | null, end: string | null): string {
  if (!start) return "Sin hora";
  return end ? `${start} – ${end}` : start;
}

export async function apiJson(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "No se pudo guardar");
  return data;
}
