"use client";

import { useMemo, useState } from "react";
import { CalendarPlus, ChevronDown, MapPin, Mic2 } from "lucide-react";
import { KIND_ICON, KIND_LABEL, timeRange } from "@/components/tours/itinerary-labels";
import { buildDays, buildIcs, isUpdatedSince, localDay, longDay, mapsUrl, nextEntry, relativeDay, showStartTime, type DayEntry } from "@/lib/tours/itinerary-days";
import { CrewWeatherCard, WeatherChip } from "@/components/tour-crew/CrewWeather";
import { useTourWeather } from "@/components/tour-crew/useTourWeather";
import type { DayForecast } from "@/lib/tours/weather";
import type { CrewShow, CrewTourView, ItineraryItem } from "@/types/tour-itinerary";

function MapsLink({ address }: { address: string }) {
  return (
    <a href={mapsUrl(address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
      <MapPin className="h-3.5 w-3.5 shrink-0" /> {address}
    </a>
  );
}

function downloadIcs(item: ItineraryItem) {
  if (!item.startTime) return;
  const ics = buildIcs({
    id: item.id,
    title: item.title,
    day: item.day,
    start: item.startTime,
    end: item.endTime,
    location: [item.place, item.address].filter(Boolean).join(", ") || null,
    notes: item.notes,
  });
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "itinerario.ics";
  a.click();
  URL.revokeObjectURL(url);
}

function ItemCard({ item, updated }: { item: ItineraryItem; updated: boolean }) {
  const Icon = KIND_ICON[item.kind];
  return (
    <li className="flex gap-3 px-3 py-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5 text-sm">
        <p className="text-xs text-muted-foreground">
          {item.startTime && <span className="font-medium tabular-nums text-foreground">{timeRange(item.startTime, item.endTime)} · </span>}
          {KIND_LABEL[item.kind]}
          {updated && <span className="ml-2 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">Actualizado</span>}
        </p>
        <p className="font-medium">{item.title}</p>
        {item.place && <p className="text-muted-foreground">{item.place}</p>}
        {item.address && <p><MapsLink address={item.address} /></p>}
        {item.notes && <p className="whitespace-pre-line text-muted-foreground">{item.notes}</p>}
        {item.startTime && (
          <button type="button" onClick={() => downloadIcs(item)} className="inline-flex cursor-pointer items-center gap-1 pt-1 text-xs text-primary hover:underline">
            <CalendarPlus className="h-3.5 w-3.5" /> Agregar a mi calendario
          </button>
        )}
      </div>
    </li>
  );
}

function ShowCard({ show, forecast }: { show: CrewShow; forecast: DayForecast | undefined }) {
  // Sin hora propia del evento se muestra desde cuando empieza su timing.
  const firstTime = showStartTime(show);
  const timeLabel = show.eventTime || (firstTime ? `Desde las ${firstTime}` : "Hora por definir");
  return (
    <li className="flex gap-3 bg-primary/5 px-3 py-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15">
        <Mic2 className="h-4 w-4 text-primary" />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5 text-sm">
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{timeLabel}</span> · Show
          {show.status === "cotizando" && <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium">Por confirmar</span>}
          {forecast && <span className="ml-2"><WeatherChip forecast={forecast} /></span>}
        </p>
        <p className="font-medium">{show.name || `${show.city ?? ""} · ${show.venue ?? ""}`}</p>
        <p className="text-muted-foreground">{[show.venue, show.city].filter(Boolean).join(", ")}</p>
        {show.address && <p><MapsLink address={show.address} /></p>}
        {show.timing.length > 0 && (
          <details className="group pt-1">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-primary">
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" /> Horario del día ({show.timing.length})
            </summary>
            <ul className="mt-1.5 space-y-1.5 border-l pl-3">
              {show.timing.map((t, i) => (
                <li key={i}>
                  <p>
                    {t.timeLabel && <span className="font-medium tabular-nums">{t.timeLabel} · </span>}
                    {t.activity}
                  </p>
                  {(t.responsable || t.notes) && <p className="text-xs text-muted-foreground">{[t.responsable, t.notes].filter(Boolean).join(" · ")}</p>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {show.setlist.length > 0 && (
          <details className="group pt-1">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-primary">
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" /> Setlist ({show.setlist.length})
            </summary>
            <ol className="mt-1.5 list-decimal space-y-0.5 pl-6">
              {show.setlist.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </li>
  );
}

function entryTitle(entry: DayEntry): string {
  if (entry.type === "item") return entry.item.title;
  return `Show en ${entry.show.city ?? entry.show.venue ?? "la gira"}`;
}

// Itinerario dia por dia. Arriba, lo proximo; los dias que ya pasaron quedan plegados.
export function CrewItinerary({ data }: { data: CrewTourView }) {
  const [showPast, setShowPast] = useState(false);
  const days = useMemo(() => buildDays(data.items, data.shows), [data.items, data.shows]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- "ahora" se recalcula con cada refresco de datos
  const now = useMemo(() => new Date(), [data]);
  const today = localDay(now);
  const next = nextEntry(days, now);
  const past = days.filter((d) => d.day < today);
  const upcoming = days.filter((d) => d.day >= today);
  const weather = useTourWeather(data.shows);
  // El clima destacado es el del proximo show que ya tiene pronostico.
  const weatherShow = data.shows.find((s) => s.date.slice(0, 10) >= today && weather.has(s.id)) ?? null;
  const weatherCard = <CrewWeatherCard show={weatherShow} forecast={weatherShow ? weather.get(weatherShow.id) ?? null : null} tips={data.tips} today={today} />;

  if (days.length === 0) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">El itinerario todavía no está cargado. Vuelve a mirar pronto.</p>
        {weatherCard}
      </div>
    );
  }

  const renderDay = (d: (typeof days)[number]) => (
    <section key={d.day} aria-label={longDay(d.day)} className="overflow-hidden rounded-xl border bg-card">
      <h3 className="flex items-baseline justify-between gap-2 border-b bg-muted/50 px-3 py-2 text-sm font-semibold">
        <span className="first-letter:uppercase">{longDay(d.day)}</span>
        <span className={`text-xs font-normal ${d.day === today ? "font-medium text-primary" : "text-muted-foreground"}`}>{relativeDay(d.day, now)}</span>
      </h3>
      <ul className="divide-y">
        {d.entries.map((entry) =>
          entry.type === "item" ? (
            <ItemCard key={entry.key} item={entry.item} updated={isUpdatedSince(entry.item.updatedAt, data.previousSeenAt)} />
          ) : (
            <ShowCard key={entry.key} show={entry.show} forecast={weather.get(entry.show.id)} />
          )
        )}
      </ul>
    </section>
  );

  return (
    <div className="space-y-4">
      {next ? (
        <div className="rounded-xl bg-primary p-4 text-primary-foreground">
          <p className="text-xs uppercase tracking-wide opacity-80">Lo que viene · {relativeDay(next.day, now).toLowerCase()}</p>
          <p className="mt-1 text-lg font-semibold leading-snug">
            {next.entry.time && <span className="tabular-nums">{next.entry.time} · </span>}
            {entryTitle(next.entry)}
          </p>
          <p className="text-sm opacity-90 first-letter:uppercase">{longDay(next.day)}</p>
        </div>
      ) : (
        <p className="rounded-xl border p-4 text-sm text-muted-foreground">No queda nada pendiente en el itinerario.</p>
      )}

      {weatherCard}

      {past.length > 0 && (
        <button type="button" onClick={() => setShowPast((v) => !v)} aria-expanded={showPast} className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showPast ? "rotate-180" : ""}`} />
          {showPast ? "Ocultar días anteriores" : `Ver días anteriores (${past.length})`}
        </button>
      )}
      {showPast && <div className="space-y-4 opacity-70">{past.map(renderDay)}</div>}
      {upcoming.map(renderDay)}
    </div>
  );
}
