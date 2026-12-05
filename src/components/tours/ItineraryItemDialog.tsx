"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KIND_LABEL, apiJson } from "@/components/tours/itinerary-labels";
import { ITINERARY_KINDS, type ItineraryItem, type ItineraryKind, type TourPerson } from "@/types/tour-itinerary";

// Crear o editar una entrada del itinerario. "Aplica a" vacio = todos.
export function ItineraryItemDialog({
  tourId,
  item,
  defaultDay,
  people,
  onClose,
  onSaved,
}: {
  tourId: string;
  item: ItineraryItem | null;
  defaultDay: string;
  people: TourPerson[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [day, setDay] = useState(item?.day ?? defaultDay);
  const [startTime, setStartTime] = useState(item?.startTime ?? "");
  const [endTime, setEndTime] = useState(item?.endTime ?? "");
  const [kind, setKind] = useState<ItineraryKind>(item?.kind ?? "traslado");
  const [title, setTitle] = useState(item?.title ?? "");
  const [place, setPlace] = useState(item?.place ?? "");
  const [address, setAddress] = useState(item?.address ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [audience, setAudience] = useState<string[]>(item?.audience ?? []);
  const [saving, setSaving] = useState(false);

  function toggle(userId: string, checked: boolean) {
    setAudience((prev) => (checked ? [...prev, userId] : prev.filter((u) => u !== userId)));
  }

  async function save() {
    setSaving(true);
    try {
      const body = { day, startTime: startTime || null, endTime: endTime || null, kind, title, place, address, notes, audience };
      if (item) await apiJson(`/api/giras/${tourId}/itinerario/${item.id}`, "PATCH", body);
      else await apiJson(`/api/giras/${tourId}/itinerario`, "POST", body);
      onSaved();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? "Editar entrada" : "Nueva entrada del itinerario"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="it-day">Fecha</Label>
              <Input id="it-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="it-start">Desde</Label>
              <Input id="it-start" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="it-end">Hasta</Label>
              <Input id="it-end" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={kind} onValueChange={(v) => v && setKind(v as ItineraryKind)}>
                <SelectTrigger className="w-full cursor-pointer">
                  <SelectValue>{KIND_LABEL[kind]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ITINERARY_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>{KIND_LABEL[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="it-title">Título</Label>
              <Input id="it-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Salida al aeropuerto" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="it-place">Lugar</Label>
              <Input id="it-place" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Hotel, terminal, sala…" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="it-address">Dirección</Label>
              <Input id="it-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Calle y número, ciudad" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="it-notes">Notas</Label>
            <Textarea id="it-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Número de vuelo, código de reserva, qué llevar…" />
          </div>
          {people.length > 0 && (
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">Aplica a</legend>
              <p className="text-xs text-muted-foreground">Sin marcar a nadie, la ven todos los que viajan.</p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {people.map((p) => (
                  <label key={p.userId} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={audience.includes(p.userId)} onCheckedChange={(c) => toggle(p.userId, c === true)} />
                    <span className="truncate">{p.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} className="cursor-pointer">Cancelar</Button>
            <Button onClick={save} disabled={!day || !title.trim() || saving} className="cursor-pointer">Guardar</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
