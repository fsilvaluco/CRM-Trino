"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CrewShell } from "@/components/tour-crew/CrewShell";
import { CrewItinerary } from "@/components/tour-crew/CrewItinerary";
import { CrewWall } from "@/components/tour-crew/CrewWall";
import { CrewPushToggle } from "@/components/tour-crew/CrewPushToggle";
import { CrewInfo } from "@/components/tour-crew/CrewInfo";
import { shortDate } from "@/components/tours/labels";
import type { CrewTourView } from "@/types/tour-itinerary";

const REFRESH_MS = 5 * 60_000;

// El aviso de una mencion enlaza con ?vista=muro para abrir directo el muro.
const wantsWall = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("vista") === "muro";

// /mi-gira/[id] -- lo que ve quien viaja: itinerario, muro e informacion util.
export default function MiGiraDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<CrewTourView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openOnWall] = useState(wantsWall);
  // La marca "Actualizado" compara contra la visita ANTERIOR a abrir la
  // pagina: los refrescos automaticos no deben borrarla.
  const firstSeen = useRef<{ value: string | null } | null>(null);

  const load = useCallback(() => {
    fetch(`/api/mi-gira/${id}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "No se pudo cargar la gira");
        const view = d as CrewTourView;
        if (!firstSeen.current) firstSeen.current = { value: view.previousSeenAt };
        setData({ ...view, previousSeenAt: firstSeen.current.value });
        setError(null);
      })
      .catch((e: Error) => setError((prev) => prev ?? e.message));
  }, [id]);

  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === "visible" && load(), REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  if (!data) {
    return (
      <CrewShell title="Itinerario">
        <p className={`text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}>{error ?? "Cargando el itinerario…"}</p>
      </CrewShell>
    );
  }

  return (
    <CrewShell title={data.tour.name} subtitle={`${shortDate(data.tour.startDate)} – ${shortDate(data.tour.endDate)} · ${data.me.name}`}>
      {!data.me.isMember && (
        <Link href={`/giras/${id}`} className="mb-3 inline-flex items-center gap-1 rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Vista previa de lo que ve quien viaja. Volver a la gira
        </Link>
      )}
      {data.me.isMember && <CrewPushToggle />}
      <Tabs defaultValue={openOnWall && data.canUseWall ? "muro" : "itinerario"}>
        <TabsList className="w-full">
          <TabsTrigger value="itinerario" className="flex-1">Itinerario</TabsTrigger>
          {data.canUseWall && <TabsTrigger value="muro" className="flex-1">Muro</TabsTrigger>}
          <TabsTrigger value="info" className="flex-1">Info</TabsTrigger>
        </TabsList>
        <TabsContent value="itinerario" className="pt-4">
          <CrewItinerary data={data} />
        </TabsContent>
        {data.canUseWall && (
          <TabsContent value="muro" className="pt-4">
            <CrewWall tourId={id} />
          </TabsContent>
        )}
        <TabsContent value="info" className="pt-4">
          <CrewInfo data={data} />
        </TabsContent>
      </Tabs>
    </CrewShell>
  );
}
