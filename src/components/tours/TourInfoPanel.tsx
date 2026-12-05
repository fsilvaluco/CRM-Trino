"use client";

import { useState } from "react";
import { ExternalLink, Pencil, Phone, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useConfirm } from "@/components/shared/ConfirmProvider";
import { INFO_KIND_LABEL, apiJson } from "@/components/tours/itinerary-labels";
import { TOUR_INFO_KINDS, type TourInfoItem, type TourInfoKind } from "@/types/tour-itinerary";

function InfoDialog({ tourId, item, onClose, onSaved }: { tourId: string; item: TourInfoItem | null; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<TourInfoKind>(item?.kind ?? "contacto");
  const [title, setTitle] = useState(item?.title ?? "");
  const [detail, setDetail] = useState(item?.detail ?? "");
  const [phone, setPhone] = useState(item?.phone ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const body = { kind, title, detail, phone, url };
      if (item) await apiJson(`/api/giras/${tourId}/itinerario/info/${item.id}`, "PATCH", body);
      else await apiJson(`/api/giras/${tourId}/itinerario/info`, "POST", body);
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? "Editar dato" : "Nuevo dato útil"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={kind} onValueChange={(v) => v && setKind(v as TourInfoKind)}>
                <SelectTrigger className="w-full cursor-pointer">
                  <SelectValue>{INFO_KIND_LABEL[kind]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {TOUR_INFO_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>{INFO_KIND_LABEL[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="info-title">Título</Label>
              <Input id="info-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Road manager, Hotel Valdivia, Seguro de viaje…" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="info-detail">Detalle</Label>
            <Textarea id="info-detail" value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Nombre, dirección, horario de entrada, lo que haga falta" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="info-phone">Teléfono</Label>
              <Input id="info-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+56 9 1234 5678" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-url">Enlace</Label>
              <Input id="info-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} className="cursor-pointer">Cancelar</Button>
            <Button onClick={save} disabled={!title.trim() || saving} className="cursor-pointer">Guardar</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Informacion util que ve quien viaja: contactos de produccion, alojamientos, documentos.
export function TourInfoPanel({ tourId, info, canEdit, onChanged }: { tourId: string; info: TourInfoItem[]; canEdit: boolean; onChanged: () => void }) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<TourInfoItem | "new" | null>(null);

  async function remove(item: TourInfoItem) {
    if (!(await confirm({ title: `¿Eliminar "${item.title}"?`, confirmLabel: "Eliminar" }))) return;
    try {
      await apiJson(`/api/giras/${tourId}/itinerario/info/${item.id}`, "DELETE");
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Información útil</h3>
          <p className="text-xs text-muted-foreground">Contactos de producción, alojamientos y documentos que conviene tener a mano.</p>
        </div>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => setEditing("new")} className="cursor-pointer">
            <Plus className="h-4 w-4" /> Agregar dato
          </Button>
        )}
      </div>

      {info.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Sin datos todavía.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {info.map((i) => (
            <li key={i.id} className="flex items-start gap-3 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {i.title} <span className="text-xs font-normal text-muted-foreground">· {INFO_KIND_LABEL[i.kind]}</span>
                </p>
                {i.detail && <p className="whitespace-pre-line text-muted-foreground">{i.detail}</p>}
                <p className="flex flex-wrap gap-x-3 text-xs">
                  {i.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{i.phone}</span>}
                  {i.url && (
                    <a href={i.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                      Abrir enlace <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </p>
              </div>
              {canEdit && (
                <div className="flex gap-1">
                  <Button size="icon-sm" variant="ghost" onClick={() => setEditing(i)} aria-label={`Editar ${i.title}`} className="cursor-pointer">
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="icon-sm" variant="ghost" onClick={() => remove(i)} aria-label={`Eliminar ${i.title}`} className="cursor-pointer">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing && <InfoDialog tourId={tourId} item={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={onChanged} />}
    </section>
  );
}
