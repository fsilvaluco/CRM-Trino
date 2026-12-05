"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Route } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/EmptyState";
import { useProject } from "@/lib/project-context";
import { TourSummaryTab } from "@/components/tours/TourSummaryTab";
import { TourDatesTab } from "@/components/tours/TourDatesTab";
import { TourSalesTab } from "@/components/tours/TourSalesTab";
import { SponsorshipsTab } from "@/components/tours/SponsorshipsTab";
import { TourBudgetTab } from "@/components/tours/TourBudgetTab";
import { TourTasksTab } from "@/components/tours/TourTasksTab";
import { TourItineraryTab } from "@/components/tours/TourItineraryTab";
import { shortDate } from "@/components/tours/labels";
import { useTourLive } from "@/components/tours/useTourLive";
import { updatedAgo } from "@/lib/tours/live";

type TabKey = "resumen" | "fechas" | "itinerario" | "venta" | "auspicios" | "presupuesto" | "tareas";

export default function GiraPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { activeProject } = useProject();
  const [tab, setTab] = useState<TabKey>("resumen");
  // Se refresca sola cada 60 s y al volver a la pestaña (ver useTourLive).
  const { data, points, loadError, reload: load } = useTourLive(id, activeProject?.id);

  // Recordar la última pestaña por gira (comodidad local, no crítico).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`gira-tab-${id}`) as TabKey | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador; leerlo en el render rompe la hidratacion
      if (saved) setTab(saved);
    } catch {}
  }, [id]);
  function changeTab(v: TabKey) {
    setTab(v);
    try {
      localStorage.setItem(`gira-tab-${id}`, v);
    } catch {}
  }

  if (loadError) return <EmptyState icon={Route} title="No se pudo abrir la gira" description={loadError} />;
  if (!data) return <p className="text-sm text-muted-foreground">Cargando gira…</p>;

  const { tour } = data;
  const openAlerts = data.alerts.length;
  const ticketsUpdatedAt = data.dates.reduce<string | null>(
    (max, d) => (d.ticketsUpdatedAt && (!max || d.ticketsUpdatedAt > max) ? d.ticketsUpdatedAt : max),
    null
  );

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Link href="/giras" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Giras
        </Link>
        <h1 className="text-2xl font-semibold">{tour.name}</h1>
        <p className="text-sm text-muted-foreground">
          {shortDate(tour.startDate)} – {shortDate(tour.endDate)}
          {tour.folio && <> · Folio {tour.folio}</>}
          {" · "}
          <span title={ticketsUpdatedAt ? new Date(ticketsUpdatedAt).toLocaleString("es-CL") : undefined}>{updatedAgo(ticketsUpdatedAt)}</span>
          {tour.canvaFolderUrl && (
            <>
              {" · "}
              <a href={tour.canvaFolderUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline">
                Dossiers en Canva <ExternalLink className="h-3 w-3" />
              </a>
            </>
          )}
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => changeTab(v as TabKey)}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="resumen">
            Resumen{openAlerts > 0 && <span className="ml-1 rounded-full bg-red-500/15 px-1.5 text-[10px] text-red-700">{openAlerts}</span>}
          </TabsTrigger>
          <TabsTrigger value="fechas">Fechas</TabsTrigger>
          <TabsTrigger value="itinerario">Itinerario</TabsTrigger>
          <TabsTrigger value="venta">Venta</TabsTrigger>
          <TabsTrigger value="auspicios">Auspicios</TabsTrigger>
          {data.canViewCosts && <TabsTrigger value="presupuesto">Presupuesto</TabsTrigger>}
          <TabsTrigger value="tareas">Tareas</TabsTrigger>
        </TabsList>

        <TabsContent value="resumen" className="pt-4">
          <TourSummaryTab data={data} points={points} onNavigate={changeTab} />
        </TabsContent>
        <TabsContent value="fechas" className="pt-4">
          <TourDatesTab data={data} onChanged={load} />
        </TabsContent>
        <TabsContent value="itinerario" className="pt-4">
          <TourItineraryTab tourId={tour.id} tourStart={tour.startDate} />
        </TabsContent>
        <TabsContent value="venta" className="pt-4">
          <TourSalesTab data={data} points={points} />
        </TabsContent>
        <TabsContent value="auspicios" className="pt-4">
          <SponsorshipsTab data={data} onChanged={load} />
        </TabsContent>
        {data.canViewCosts && (
          <TabsContent value="presupuesto" className="pt-4">
            <TourBudgetTab data={data} onChanged={load} />
          </TabsContent>
        )}
        <TabsContent value="tareas" className="pt-4">
          <TourTasksTab data={data} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
