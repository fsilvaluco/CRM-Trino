"use client";

import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, Lightbulb, Sun, Wind, type LucideIcon } from "lucide-react";
import { longDay } from "@/lib/tours/itinerary-days";
import { dailyTip, weatherKind, weatherTips, type DayForecast, type WeatherKind } from "@/lib/tours/weather";
import type { CrewShow, TourTip } from "@/types/tour-itinerary";

const ICON: Record<WeatherKind, LucideIcon> = {
  despejado: Sun,
  parcial: CloudSun,
  nublado: Cloud,
  niebla: CloudFog,
  llovizna: CloudDrizzle,
  lluvia: CloudRain,
  nieve: CloudSnow,
  tormenta: CloudLightning,
};

/** Clima resumido de un show: icono, maxima y minima. */
export function WeatherChip({ forecast }: { forecast: DayForecast }) {
  const { kind, label } = weatherKind(forecast.code);
  const Icon = ICON[kind];
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs" title={label}>
      <Icon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden />
      <span className="sr-only">{label}, </span>
      <span className="tabular-nums">
        <span className="font-medium">{forecast.tMax}°</span> <span className="text-muted-foreground">/ {forecast.tMin}°</span>
      </span>
    </span>
  );
}

// Tarjeta "Clima y consejos": el clima del proximo show con pronostico,
// los consejos que salen de ese clima, los que escribio el equipo para hoy
// o para toda la gira, y un consejo general del dia.
export function CrewWeatherCard({
  show,
  forecast,
  tips,
  today,
}: {
  show: CrewShow | null;
  forecast: DayForecast | null;
  tips: TourTip[];
  today: string;
}) {
  const teamTips = tips.filter((t) => t.day === null || t.day === today).map((t) => t.body);
  const auto = forecast ? weatherTips(forecast, show?.city ?? null) : [];
  const all = [...teamTips, ...auto, dailyTip(today)];
  const kind = forecast ? weatherKind(forecast.code) : null;
  const Icon = kind ? ICON[kind.kind] : null;

  return (
    <section aria-label="Clima y consejos" className="overflow-hidden rounded-xl border bg-card">
      {forecast && show && kind && Icon && (
        <div className="flex items-center gap-3 border-b bg-sky-500/10 px-3 py-3">
          <Icon className="h-9 w-9 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground first-letter:uppercase">
              {show.city} · {longDay(forecast.day)}
            </p>
            <p className="text-sm font-medium">{kind.label}</p>
            <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
              {forecast.rainPct !== null && (
                <span className="inline-flex items-center gap-1"><Droplets className="h-3 w-3" aria-hidden />Lluvia {Math.round(forecast.rainPct)} %</span>
              )}
              {forecast.windKmh !== null && (
                <span className="inline-flex items-center gap-1"><Wind className="h-3 w-3" aria-hidden />Viento {Math.round(forecast.windKmh)} km/h</span>
              )}
            </p>
          </div>
          <p className="text-right tabular-nums">
            <span className="text-2xl font-semibold">{forecast.tMax}°</span>
            <span className="block text-xs text-muted-foreground">mín. {forecast.tMin}°</span>
          </p>
        </div>
      )}
      <ul className="space-y-2 px-3 py-3 text-sm">
        {all.map((tip, i) => (
          <li key={i} className="flex gap-2">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden />
            <span>{tip}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
