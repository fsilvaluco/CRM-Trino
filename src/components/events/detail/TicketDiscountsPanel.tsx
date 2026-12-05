"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCents } from "./utils";
import type { EventDetail } from "./types";
import type { TicketsSectionState } from "./hooks/useTicketsSection";
import { TicketIncomeOverride } from "./TicketIncomeOverride";

// Descuentos sobre la venta de entradas (IVA / comisión / SCD / % del
// proyecto) y el desglose bruto -> neto -> ingreso del evento.
//
// El desglose NO se calcula aquí: viene de la base (función SQL
// event_ticket_income_breakdown, migración 112), que es la misma que usan
// los triggers para dejar shows.ticket_income. Por eso refleja lo último
// GUARDADO; mientras hay cambios sin guardar se avisa.
export function TicketDiscountsPanel({
  event,
  state,
  costSheetClosed,
}: {
  event: EventDetail;
  state: TicketsSectionState;
  costSheetClosed: boolean;
}) {
  const b = event.ticketBreakdown ?? null;
  const projectName = event.projectName || "el proyecto";
  const hasDescuentos = b != null && (b.descuentos > 0 || b.splitPct !== 100 || b.brutoSinDescuentos > 0);
  return (
    <div className="border-t pt-3 space-y-2 no-print">
      <p className="text-xs font-medium text-muted-foreground">
        Descuentos sobre la venta (opcional -- se configuran evento a evento)
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">IVA %</Label>
          <Input type="number" step="0.1" placeholder="19" value={state.ivaPct}
            onChange={(e) => state.setIvaPct(e.target.value)} className="h-8 text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Comisión venta %</Label>
          <Input type="number" step="0.1" placeholder="2,5" value={state.comisionPct}
            onChange={(e) => state.setComisionPct(e.target.value)} className="h-8 text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Derechos SCD %</Label>
          <Input type="number" step="0.1" placeholder="5" value={state.scdPct}
            onChange={(e) => state.setScdPct(e.target.value)} className="h-8 text-sm" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">SCD se cobra sobre</Label>
          <Select value={state.scdBase} onValueChange={(v) => state.setScdBase(v === "neto" ? "neto" : "bruto")}>
            <SelectTrigger className="h-8 text-sm w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="bruto">Bruto (con IVA)</SelectItem>
              <SelectItem value="neto">Neto (sin IVA)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">% que llega a {projectName}</Label>
          <Input type="number" step="0.1" placeholder="70" value={state.splitProjectPct}
            onChange={(e) => state.setSplitProjectPct(e.target.value)} className="h-8 text-sm" />
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        El IVA se extrae del precio (ya viene incluido). La comisión se calcula sobre el bruto. El SCD, sobre el
        bruto o sobre el neto sin IVA según el selector (algunos recintos, como Club Chocolate, lo cobran sobre
        el neto). Los tramos marcados &ldquo;sin descuentos&rdquo; suman su monto completo.
      </p>

      {state.dirty && (
        <p className="text-xs text-amber-600">
          Hay cambios sin guardar: el cálculo de abajo corresponde a lo último guardado. Aprieta &ldquo;Guardar
          entradas&rdquo; para actualizarlo.
        </p>
      )}

      {b && hasDescuentos && (
        <div className={`text-xs text-muted-foreground space-y-0.5 bg-muted/40 rounded-md p-2 ${state.dirty ? "opacity-60" : ""}`}>
          <p>Bruto con descuentos: <span className="font-medium text-foreground">{formatCents(b.brutoAfecto)}</span></p>
          <p>
            IVA {b.ivaPct}% incluido: <span className="font-medium text-foreground">-{formatCents(b.iva)}</span>
            {" · "}comisión {b.comisionPct}%: <span className="font-medium text-foreground">-{formatCents(b.comision)}</span>
            {" · "}SCD {b.scdPct}% sobre {b.scdBase === "neto" ? "neto" : "bruto"}:{" "}
            <span className="font-medium text-foreground">-{formatCents(b.scd)}</span>
          </p>
          <p>Neto: <span className="font-medium text-foreground">{formatCents(b.neto)}</span></p>
          <p>
            {event.projectName || "Proyecto"} ({b.splitPct}%):{" "}
            <span className="font-medium text-foreground">{formatCents(b.montoProyectoAfecto)}</span>
            {b.splitPct < 100 && (
              <span> · venue/productora ({(100 - b.splitPct).toFixed(1)}%): {formatCents(b.neto - b.montoProyectoAfecto)}</span>
            )}
          </p>
          {b.brutoSinDescuentos > 0 && (
            <p>
              Tramos sin descuentos (entran completos):{" "}
              <span className="font-medium text-foreground">+{formatCents(b.brutoSinDescuentos)}</span>
            </p>
          )}
          <p>
            Ingreso por entradas calculado:{" "}
            <span className="font-semibold text-foreground">{formatCents(b.ingresoCalculado)}</span>
          </p>
        </div>
      )}

      {b && <TicketIncomeOverride breakdown={b} state={state} costSheetClosed={costSheetClosed} />}
    </div>
  );
}
