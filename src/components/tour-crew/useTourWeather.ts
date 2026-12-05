"use client";

import { useEffect, useMemo, useState } from "react";
import { daysBetween, localDay } from "@/lib/tours/itinerary-days";
import { FORECAST_DAYS, forecastUrl, geocodeUrl, parseForecast, pickGeocode, type DayForecast } from "@/lib/tours/weather";
import type { CrewShow } from "@/types/tour-itinerary";

const CACHE_MS = 60 * 60_000;

/** GET con cache de 1 hora en sessionStorage: el clima no cambia tan rapido. */
async function cachedJson(url: string): Promise<unknown> {
  const key = `clima:${url}`;
  try {
    const hit = JSON.parse(sessionStorage.getItem(key) ?? "null") as { at: number; data: unknown } | null;
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  } catch {}
  const res = await fetch(url);
  if (!res.ok) throw new Error(`clima ${res.status}`);
  const data = await res.json();
  try {
    sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
  } catch {}
  return data;
}

// Pronostico del dia de cada show que cae dentro del alcance del servicio
// (16 dias). Lo pide el navegador directo a Open-Meteo, una vez por ciudad.
// Si el venue no tiene ubicacion se busca la ciudad por nombre. Cualquier
// fallo deja el show sin clima: nunca rompe el itinerario.
export function useTourWeather(shows: CrewShow[]): Map<string, DayForecast> {
  const [byShow, setByShow] = useState<Map<string, DayForecast>>(new Map());

  // Clave estable: solo se vuelve a pedir si cambian las fechas o ciudades.
  const wanted = useMemo(() => {
    const today = localDay(new Date());
    return shows
      .filter((s) => {
        const diff = daysBetween(today, s.date.slice(0, 10));
        return diff >= 0 && diff < FORECAST_DAYS && (s.lat !== null || s.city);
      })
      .map((s) => ({ id: s.id, day: s.date.slice(0, 10), lat: s.lat, lng: s.lng, city: s.city, country: s.country }));
  }, [shows]);
  const key = JSON.stringify(wanted);

  useEffect(() => {
    let cancelled = false;
    const list = JSON.parse(key) as typeof wanted;
    Promise.all(
      list.map(async (s) => {
        try {
          let coords = s.lat !== null && s.lng !== null ? { lat: s.lat, lng: s.lng } : null;
          if (!coords && s.city) coords = pickGeocode(await cachedJson(geocodeUrl(s.city)), s.country);
          if (!coords) return null;
          const day = parseForecast(await cachedJson(forecastUrl(coords.lat, coords.lng))).get(s.day);
          return day ? ([s.id, day] as const) : null;
        } catch {
          return null;
        }
      })
    ).then((rows) => {
      if (!cancelled) setByShow(new Map(rows.filter((r): r is readonly [string, DayForecast] => r !== null)));
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return byShow;
}
