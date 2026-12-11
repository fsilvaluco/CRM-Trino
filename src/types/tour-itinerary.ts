import type { PostReactions } from "@/lib/tours/reactions";
// Itinerario de gira, personas que viajan y muro interno.
// Nada de este archivo lleva montos: es lo que ve quien viaja.

export type ItineraryKind =
  | "traslado"
  | "vuelo"
  | "alojamiento"
  | "prueba_sonido"
  | "show"
  | "comida"
  | "prensa"
  | "libre"
  | "otro";

export const ITINERARY_KINDS: ItineraryKind[] = [
  "traslado",
  "vuelo",
  "alojamiento",
  "prueba_sonido",
  "show",
  "comida",
  "prensa",
  "libre",
  "otro",
];

export type TourInfoKind = "contacto" | "alojamiento" | "documento" | "otro";
export const TOUR_INFO_KINDS: TourInfoKind[] = ["contacto", "alojamiento", "documento", "otro"];

export interface ItineraryItem {
  id: string;
  /** "YYYY-MM-DD" */
  day: string;
  /** "HH:MM" o null (todo el dia / sin hora) */
  startTime: string | null;
  endTime: string | null;
  kind: ItineraryKind;
  title: string;
  place: string | null;
  address: string | null;
  notes: string | null;
  showId: string | null;
  /** null = aplica a todos; si no, ids de usuario */
  audience: string[] | null;
  updatedAt: string;
}

export interface TourInfoItem {
  id: string;
  kind: TourInfoKind;
  title: string;
  detail: string | null;
  phone: string | null;
  url: string | null;
}

export interface TourPerson {
  /** id de la fila tour_members */
  id: string;
  userId: string;
  name: string;
  email: string | null;
  roleLabel: string | null;
  /** true si la cuenta solo existe para la gira (no es del equipo de Artist Pro) */
  crewOnly: boolean;
  lastSeenAt: string | null;
}

export interface ShowTimingRow {
  timeLabel: string | null;
  activity: string;
  responsable: string | null;
  notes: string | null;
}

/** Fecha de show tal como la ve quien viaja: logistica, sin plata. */
export interface CrewShow {
  id: string;
  date: string;
  name: string | null;
  city: string | null;
  venue: string | null;
  address: string | null;
  eventTime: string | null;
  status: string;
  /** Ubicacion aproximada del venue (2 decimales) para pedir el clima. null si el venue no la tiene. */
  lat: number | null;
  lng: number | null;
  country: string | null;
  timing: ShowTimingRow[];
  setlist: string[];
}

/** Consejo escrito por el equipo. Sin dia vale para toda la gira. */
export interface TourTip {
  id: string;
  day: string | null;
  body: string;
}

/** Lo que edita el equipo en la pestaña Itinerario de la gira. */
export interface TourItineraryAdmin {
  items: ItineraryItem[];
  info: TourInfoItem[];
  people: TourPerson[];
  tips: TourTip[];
  shows: { id: string; date: string; city: string | null; venue: string | null }[];
  /** Ultimo aviso enviado a quienes viajan y cuantas entradas cambiaron desde entonces. */
  notice: { lastSentAt: string | null; pendingChanges: number };
  canEdit: boolean;
}

/** Lo que recibe la vista del viajero (/mi-gira/[id]). */
export interface CrewTourView {
  tour: { id: string; name: string; startDate: string | null; endDate: string | null };
  me: { userId: string; name: string; isMember: boolean; canEdit: boolean };
  items: ItineraryItem[];
  shows: CrewShow[];
  info: TourInfoItem[];
  tips: TourTip[];
  people: { userId: string; name: string; roleLabel: string | null }[];
  /** Ultima visita ANTERIOR a esta carga: lo editado despues se marca como actualizado. */
  previousSeenAt: string | null;
  canUseWall: boolean;
}

export interface WallComment {
  id: string;
  authorId: string | null;
  authorName: string;
  body: string;
  createdAt: string;
  canDelete: boolean;
}

export interface WallPost {
  id: string;
  authorId: string | null;
  authorName: string;
  body: string | null;
  imageUrl: string | null;
  createdAt: string;
  canDelete: boolean;
  reactions: PostReactions;
  comments: WallComment[];
}

export interface MyTourSummary {
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
}
