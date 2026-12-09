"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BellRing, ExternalLink, Eye, Mic2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/shared/ConfirmProvider";
import { ItineraryItemDialog } from "@/components/tours/ItineraryItemDialog";
import { TourPeoplePanel } from "@/components/tours/TourPeoplePanel";
import { TourInfoPanel } from "@/components/tours/TourInfoPanel";
import { TourNoticeDialog } from "@/components/tours/TourNoticeDialog";
import { TourTipsPanel } from "@/components/tours/TourTipsPanel";
import { KIND_ICON, KIND_LABEL, apiJson, timeRange } from "@/components/tours/itinerary-labels";
import { localDay, longDay } from "@/lib/tours/itinerary-days";
import type { ItineraryItem, TourItineraryAdmin } from "@/types/tour-itinerary";

type Row = { type: "item"; item: ItineraryItem } | { type: "show"; show: TourItineraryAdmin["shows"][number] };

// Pestaña Itinerario de la gira (equipo): el timing general dia por dia,
// quienes viajan y la informacion util. Es lo que alimenta /mi-gira.
export function TourItineraryTab({ tourId, tourStart }: { tourId: string; tourStart: string | null }) {
  const confirm = useConfirm();
  const [data, setData] = useState<TourItineraryAdmin | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ItineraryItem | "new" | null>(null);
  const [newDay, setNewDay] = useState<string | null>(null);
  const [notifying, setNotifying] = useState(false);

  const load = useCallback(() => {
    fetch(`/api/giras/${tourId}/itinerario`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "No se pudo cargar el itinerario");
        setData(d as TourItineraryAdmin);
        setLoadError(null);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [tourId]);

  useEffect(() => {
    load();
  }, [load]);

  const days = useMemo(() => {
    if (!data) return [];
    const byDay = new Map<string, Row[]>();
    const push = (day: string, row: Row) => byDay.set(day, [...(byDay.get(day) ?? []), row]);
    data.shows.forEach((show) => push(show.date.slice(0, 10), { type: "show", show }));
    data.items.forEach((item) => push(item.day, { type: "item", item }));
    return Array.from(byDay.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [data]);

  if (loadError) return <p className="text-sm text-destructive">{loadError}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Cargando itinerario…</p>;
  const { canEdit, people } = data;
  const nameOf = new Map(people.map((p) => [p.userId, p.name]));

  async function remove(item: ItineraryItem) {
    if (!(await confirm({ title: `¿Eliminar "${item.title}"?`, confirmLabel: "Eliminar" }))) return;
    try {
      await apiJson(`/api/giras/${tourId}/itinerario/${item.id}`, "DELETE");
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  function openNew(day: string | null) {
    setNewDay(day);
    setEditing("new");
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-xl text-xs text-muted-foreground">
            Traslados, alojamientos, comidas y días libres. El horario de cada show se toma del timing de su evento, no hace falta repetirlo aquí.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/mi-gira/${tourId}`} className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[0.8rem] hover:bg-muted">
              <Eye className="h-3.5 w-3.5" /> Ver como viajero
            </Link>
            {canEdit && people.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => setNotifying(true)} className="cursor-pointer">
                <BellRing className="h-4 w-4" /> Avisar cambios
                {data.notice.lastSentAt !== null && data.notice.pendingChanges > 0 && (
                  <span className="rounded-full bg-primary px-1.5 text-[0.7rem] font-semibold text-primary-foreground">{data.notice.pendingChanges}</span>
                )}
              </Button>
            )}
            {canEdit && (
              <Button size="sm" onClick={() => openNew(null)} className="cursor-pointer">
                <Plus className="h-4 w-4" /> Agregar entrada
              </Button>
            )}
          </div>
        </div>

        {days.length === 0 && <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">El itinerario está vacío. Agrega la primera entrada.</p>}

        {days.map(([day, rows]) => (
          <div key={day} className="rounded-xl border">
            <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-3 py-1.5">
              <h3 className="text-sm font-semibold first-letter:uppercase">{longDay(day)}</h3>
              {canEdit && (
                <Button size="xs" variant="ghost" onClick={() => openNew(day)} className="cursor-pointer">
                  <Plus className="h-3 w-3" /> Agregar
                </Button>
              )}
            </div>
            <ul className="divide-y">
              {rows.map((row) => {
                if (row.type === "show") {
                  return (
                    <li key={`s-${row.show.id}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <Mic2 className="h-4 w-4 shrink-0 text-primary" />
                      <p className="min-w-0 flex-1">
                        <span className="font-medium">Show · {row.show.city}</span>
                        <span className="text-muted-foreground"> · {row.show.venue}</span>
                      </p>
                      <Link href={`/eventos/${row.show.id}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                        Timing del evento <ExternalLink className="h-3 w-3" />
                      </Link>
                    </li>
                  );
                }
                const { item } = row;
                const Icon = KIND_ICON[item.kind];
                return (
                  <li key={item.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p>
                        <span className="tabular-nums text-muted-foreground">{timeRange(item.startTime, item.endTime)}</span>
                        <span className="font-medium"> · {item.title}</span>
                        <span className="text-xs text-muted-foreground"> · {KIND_LABEL[item.kind]}</span>
                      </p>
                      {(item.place || item.address) && <p className="text-xs text-muted-foreground">{[item.place, item.address].filter(Boolean).join(" · ")}</p>}
                      {item.notes && <p className="whitespace-pre-line text-xs text-muted-foreground">{item.notes}</p>}
                      {item.audience && (
                        <p className="text-xs text-muted-foreground">Solo para: {item.audience.map((u) => nameOf.get(u) ?? "persona fuera de la gira").join(", ")}</p>
                      )}
                    </div>
                    {canEdit && (
                      <div className="flex gap-1">
                        <Button size="icon-sm" variant="ghost" onClick={() => setEditing(item)} aria-label={`Editar ${item.title}`} className="cursor-pointer">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon-sm" variant="ghost" onClick={() => remove(item)} aria-label={`Eliminar ${item.title}`} className="cursor-pointer">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      <TourPeoplePanel tourId={tourId} people={people} canEdit={canEdit} onChanged={load} />
      <TourInfoPanel tourId={tourId} info={data.info} canEdit={canEdit} onChanged={load} />
      <TourTipsPanel tourId={tourId} tips={data.tips} canEdit={canEdit} onChanged={load} />

      {notifying && (
        <TourNoticeDialog tourId={tourId} notice={data.notice} peopleCount={people.length} onClose={() => setNotifying(false)} onSent={load} />
      )}

      {editing && (
        <ItineraryItemDialog
          tourId={tourId}
          item={editing === "new" ? null : editing}
          defaultDay={newDay ?? tourStart ?? localDay(new Date())}
          people={people}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
