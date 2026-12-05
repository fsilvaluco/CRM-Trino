"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiJson } from "@/components/tours/itinerary-labels";
import { longDay } from "@/lib/tours/itinerary-days";
import type { TourTip } from "@/types/tour-itinerary";

// Consejos del equipo para quienes viajan. Los del clima se generan solos
// en la vista del viajero; estos son los que solo el equipo sabe.
export function TourTipsPanel({ tourId, tips, canEdit, onChanged }: { tourId: string; tips: TourTip[]; canEdit: boolean; onChanged: () => void }) {
  const [body, setBody] = useState("");
  const [day, setDay] = useState("");
  const [saving, setSaving] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiJson(`/api/giras/${tourId}/itinerario/consejos`, "POST", { body, day: day || null });
      setBody("");
      setDay("");
      onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(tip: TourTip) {
    try {
      await apiJson(`/api/giras/${tourId}/itinerario/consejos/${tip.id}`, "DELETE");
      onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <section className="space-y-2">
      <div>
        <h3 className="text-sm font-semibold">Consejos</h3>
        <p className="text-xs text-muted-foreground">
          Quien viaja ya ve el clima de cada ciudad y consejos automáticos según el pronóstico. Agrega aquí lo que solo ustedes saben. Con fecha, aparece solo ese día.
        </p>
      </div>

      {tips.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {tips.map((t) => (
            <li key={t.id} className="flex items-start gap-3 px-3 py-2 text-sm">
              <p className="min-w-0 flex-1">
                {t.body}
                <span className="block text-xs text-muted-foreground first-letter:uppercase">{t.day ? longDay(t.day) : "Toda la gira"}</span>
              </p>
              {canEdit && (
                <Button size="icon-sm" variant="ghost" onClick={() => remove(t)} aria-label={`Eliminar consejo: ${t.body}`} className="cursor-pointer">
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="En Copiapó el agua de la llave no se toma: compren botellas" aria-label="Consejo" maxLength={400} className="min-w-56 flex-1" />
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Día del consejo (opcional)" className="w-40" />
          <Button type="submit" variant="outline" disabled={!body.trim() || saving} className="cursor-pointer">
            <Plus className="h-4 w-4" /> Agregar
          </Button>
        </form>
      )}
    </section>
  );
}
