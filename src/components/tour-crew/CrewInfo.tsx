"use client";

import { ExternalLink, Phone } from "lucide-react";
import { INFO_KIND_LABEL } from "@/components/tours/itinerary-labels";
import type { CrewTourView } from "@/types/tour-itinerary";

// Informacion util y quienes van en la gira.
export function CrewInfo({ data }: { data: CrewTourView }) {
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Información útil</h3>
        {data.info.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Todavía no hay datos cargados.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {data.info.map((i) => (
              <li key={i.id} className="space-y-1 px-3 py-3 text-sm">
                <p className="text-xs text-muted-foreground">{INFO_KIND_LABEL[i.kind]}</p>
                <p className="font-medium">{i.title}</p>
                {i.detail && <p className="whitespace-pre-line text-muted-foreground">{i.detail}</p>}
                <p className="flex flex-wrap gap-x-4 gap-y-1">
                  {i.phone && (
                    <a href={`tel:${i.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                      <Phone className="h-3.5 w-3.5" /> {i.phone}
                    </a>
                  )}
                  {i.url && (
                    <a href={i.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                      Abrir enlace <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Quiénes van ({data.people.length})</h3>
        <ul className="divide-y rounded-xl border bg-card">
          {data.people.map((p) => (
            <li key={p.userId} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium uppercase">
                {p.name.slice(0, 2)}
              </span>
              <p className="min-w-0 flex-1 truncate">
                <span className="font-medium">{p.name}</span>
                {p.userId === data.me.userId && <span className="text-muted-foreground"> (tú)</span>}
                {p.roleLabel && <span className="text-muted-foreground"> · {p.roleLabel}</span>}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
