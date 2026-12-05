"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Route } from "lucide-react";
import { CrewShell } from "@/components/tour-crew/CrewShell";
import { shortDate } from "@/components/tours/labels";
import type { MyTourSummary } from "@/types/tour-itinerary";

// /mi-gira -- giras en las que viaja la persona. Con una sola, entra directo.
export default function MiGiraPage() {
  const router = useRouter();
  const [tours, setTours] = useState<MyTourSummary[] | null>(null);
  const [crewOnly, setCrewOnly] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/mi-gira", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "No se pudieron cargar tus giras");
        const list = (d.tours ?? []) as MyTourSummary[];
        if (list.length === 1) router.replace(`/mi-gira/${list[0].id}`);
        else {
          setTours(list);
          setCrewOnly(Boolean(d.crewOnly));
        }
      })
      .catch((e: Error) => setError(e.message));
  }, [router]);

  return (
    <CrewShell title="Mis giras">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!tours && !error && <p className="text-sm text-muted-foreground">Cargando…</p>}
      {tours?.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-12 text-center">
          <Route className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No estás en ninguna gira activa</p>
          <p className="max-w-xs text-sm text-muted-foreground">Cuando el equipo te sume a una gira, su itinerario va a aparecer aquí.</p>
          {!crewOnly && <Link href="/" className="text-sm text-primary hover:underline">Volver a Artist Pro</Link>}
        </div>
      )}
      {tours && tours.length > 1 && (
        <ul className="divide-y rounded-xl border bg-card">
          {tours.map((t) => (
            <li key={t.id}>
              <Link href={`/mi-gira/${t.id}`} className="flex items-center gap-3 px-3 py-3 hover:bg-muted/50">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.name}</p>
                  <p className="text-xs text-muted-foreground">{shortDate(t.startDate)} – {shortDate(t.endDate)}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CrewShell>
  );
}
