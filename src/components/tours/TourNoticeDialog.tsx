"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiJson } from "@/components/tours/itinerary-labels";
import { daysAgo } from "@/components/tours/labels";
import type { TourItineraryAdmin } from "@/types/tour-itinerary";

function lastNotice(iso: string | null): string {
  const ago = daysAgo(iso);
  if (ago === null) return "Todavía no se ha enviado ningún aviso.";
  return ago === 0 ? "El último aviso se envió hoy." : `El último aviso se envió hace ${ago} d.`;
}

// Aviso a quienes viajan: correo y notificacion en el telefono. Lo dispara el
// equipo cuando termina de editar, no cada guardado.
export function TourNoticeDialog({
  tourId,
  notice,
  peopleCount,
  onClose,
  onSent,
}: {
  tourId: string;
  notice: TourItineraryAdmin["notice"];
  peopleCount: number;
  onClose: () => void;
  onSent: () => void;
}) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const firstNotice = notice.lastSentAt === null;
  const nothingToSay = !firstNotice && notice.pendingChanges === 0 && !message.trim();

  async function send() {
    setSending(true);
    try {
      const d = await apiJson(`/api/giras/${tourId}/itinerario/avisar`, "POST", { message });
      const who = d.recipients === 1 ? "1 persona" : `${d.recipients} personas`;
      if (d.emailEnabled) toast.success(`Aviso enviado a ${who}.`);
      else toast.warning(`Se notificó a ${who} en el teléfono, pero el envío de correos no está configurado.`);
      onSent();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Avisar a quienes viajan</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {firstNotice
              ? `Les llega un correo y una notificación en el teléfono a las ${peopleCount} personas de la gira.`
              : notice.pendingChanges === 0
                ? "No hay cambios desde el último aviso. Puedes mandar igual un mensaje a todos."
                : `Hay ${notice.pendingChanges} ${notice.pendingChanges === 1 ? "entrada nueva o editada" : "entradas nuevas o editadas"} desde el último aviso. Cada persona recibe solo lo que le corresponde.`}{" "}
            {lastNotice(notice.lastSentAt)}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="tn-message">Mensaje (opcional)</Label>
            <Textarea id="tn-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} placeholder="Ej.: se adelantó la salida del viernes, revisen el horario." />
            <p className="text-xs text-muted-foreground">Con mensaje, el aviso va a todos. Las entradas eliminadas no se listan solas: menciónalas aquí.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} className="cursor-pointer">Cancelar</Button>
            <Button onClick={send} disabled={sending || nothingToSay || peopleCount === 0} className="cursor-pointer">
              <Send className="h-4 w-4" /> {sending ? "Enviando…" : "Enviar aviso"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
