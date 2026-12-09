import { longDay } from "@/lib/tours/itinerary-days";
import type { ItineraryItem } from "@/types/tour-itinerary";

// Avisos de cambios del itinerario (migracion 120). Logica pura: que cambio
// desde el ultimo aviso y como se le cuenta a cada persona.

export const NOTICE_COOLDOWN_SECONDS = 60;
export const NOTICE_MAX_LINES = 8;
export const NOTICE_MESSAGE_MAX = 500;

type NoticeItem = Pick<ItineraryItem, "day" | "startTime" | "title" | "audience" | "updatedAt">;

/** Entradas creadas o editadas despues del ultimo aviso. Sin aviso previo, todas. */
export function changedSince<T extends { updatedAt: string }>(items: T[], lastSentAt: string | null): T[] {
  if (!lastSentAt) return items;
  const since = new Date(lastSentAt).getTime();
  return items.filter((i) => new Date(i.updatedAt).getTime() > since);
}

/** Una entrada con `audience` solo se le cuenta a esas personas. */
export function visibleTo(item: Pick<ItineraryItem, "audience">, userId: string): boolean {
  return !item.audience || item.audience.includes(userId);
}

/** "viernes 11 de diciembre · 09:00 · Traslado a Valdivia", en orden de fecha. */
export function noticeLines(items: NoticeItem[], userId: string): { lines: string[]; more: number } {
  const mine = items
    .filter((i) => visibleTo(i, userId))
    .sort((a, b) => `${a.day} ${a.startTime ?? ""}`.localeCompare(`${b.day} ${b.startTime ?? ""}`));
  const lines = mine.slice(0, NOTICE_MAX_LINES).map((i) => [longDay(i.day), i.startTime, i.title].filter(Boolean).join(" · "));
  return { lines, more: Math.max(0, mine.length - NOTICE_MAX_LINES) };
}

const escapeHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildTourNoticeEmailHtml(params: {
  name: string | null;
  tourName: string;
  message: string | null;
  lines: string[];
  more: number;
  url: string;
}): string {
  const firstName = params.name?.trim().split(" ")[0];
  const list = params.lines.length
    ? `<p style="font-size: 13px; color: #14162B99; margin: 20px 0 6px;">Lo que cambió:</p>
       <ul style="font-size: 14px; color: #14162B; line-height: 1.6; padding-left: 18px; margin: 0;">
         ${params.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}
         ${params.more > 0 ? `<li>y ${params.more} más</li>` : ""}
       </ul>`
    : "";
  const message = params.message
    ? `<p style="font-size: 15px; color: #14162B; line-height: 1.5; background: #F4F4F8; border-radius: 12px; padding: 14px 16px; white-space: pre-line;">${escapeHtml(params.message)}</p>`
    : "";
  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      <p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola${firstName ? ` ${escapeHtml(firstName)}` : ""},</p>
      <p style="font-size: 15px; color: #14162B; line-height: 1.5;">
        Hay novedades en el itinerario de <strong>${escapeHtml(params.tourName)}</strong>.
      </p>
      ${message}
      ${list}
      <p style="margin: 24px 0;">
        <a href="${params.url}" style="background: #4338CA; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 600; padding: 12px 22px; border-radius: 10px; display: inline-block;">Ver el itinerario</a>
      </p>
      <p style="font-size: 12px; color: #14162B66; margin-top: 28px;">
        Recibes este correo porque viajas en esta gira.
      </p>
    </div>
  `;
}
