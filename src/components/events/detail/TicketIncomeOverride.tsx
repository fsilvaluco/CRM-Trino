"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/shared/MoneyInput";
import { Loader2, Lock, PencilLine, RotateCcw } from "lucide-react";
import type { TicketBreakdown } from "@/types/shows";
import { formatCents } from "./utils";
import type { TicketsSectionState } from "./hooks/useTicketsSection";

// Estado del ingreso por entradas del evento: automático (lo que calcula la
// base), fijado a mano (override) o congelado por el cierre de caja.
// El override es para cierres que la fórmula no modela (p. ej. comisión de
// tarjetas en puerta): manda sobre el cálculo hasta que se vuelva al
// automático.
export function TicketIncomeOverride({
  breakdown: b,
  state,
  costSheetClosed,
}: {
  breakdown: TicketBreakdown;
  state: TicketsSectionState;
  costSheetClosed: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  if (costSheetClosed) {
    const expected = b.ingresoFinal;
    return (
      <p className="text-xs text-muted-foreground flex items-start gap-1.5">
        <Lock className="h-3 w-3 shrink-0 mt-0.5" />
        <span>
          Caja cerrada: el ingreso por entradas quedó en{" "}
          <span className="font-medium text-foreground">{formatCents(b.ingresoGuardado)}</span> y no se recalcula.
          {expected !== b.ingresoGuardado && (
            <span className="text-amber-600">
              {" "}Con los tramos y descuentos de hoy daría {formatCents(expected)}; se actualiza si se reabre la caja.
            </span>
          )}
        </span>
      </p>
    );
  }

  if (b.override != null) {
    return (
      <div className="flex items-center justify-between gap-2 flex-wrap rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
        <span>
          <span className="font-semibold">Monto fijado a mano: {formatCents(b.override)}</span>
          {b.overrideNote ? ` — ${b.overrideNote}` : ""}
          {b.tramos > 0 && <span> · el cálculo automático daría {formatCents(b.ingresoCalculado)}</span>}
        </span>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs cursor-pointer"
          disabled={state.savingOverride}
          onClick={() => void state.setIncomeOverride(null, null)}
        >
          {state.savingOverride ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <RotateCcw className="h-3.5 w-3.5 mr-1" />}
          Volver al automático
        </Button>
      </div>
    );
  }

  if (!editing) {
    return (
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-muted-foreground">
          El ingreso por entradas del evento se actualiza solo con cada cambio guardado.
        </p>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-xs cursor-pointer"
          onClick={() => {
            setAmount(String(Math.round(b.ingresoFinal / 100)));
            setNote("");
            setEditing(true);
          }}
        >
          <PencilLine className="h-3.5 w-3.5 mr-1" />
          Fijar monto a mano
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <div className="w-32 shrink-0">
        <MoneyInput placeholder="Monto" value={amount} onChange={setAmount} className="h-8 text-sm" />
      </div>
      <Input
        placeholder="Motivo (ej. cierre del club con comisión de tarjetas en puerta)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="h-8 text-sm flex-1 min-w-40"
      />
      <Button
        size="sm"
        className="h-8 text-xs cursor-pointer"
        disabled={amount === "" || state.savingOverride}
        onClick={async () => {
          const ok = await state.setIncomeOverride(parseInt(amount, 10) * 100, note.trim() || null);
          if (ok) setEditing(false);
        }}
      >
        {state.savingOverride ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Fijar"}
      </Button>
      <Button size="sm" variant="ghost" className="h-8 text-xs cursor-pointer" onClick={() => setEditing(false)}>
        Cancelar
      </Button>
    </div>
  );
}
