import type { SupabaseClient } from "@supabase/supabase-js";
import type { TicketBreakdown } from "@/types/shows";

// Desglose del ingreso por entradas de un evento, tal como lo calcula la
// base (función SQL event_ticket_income_breakdown, migración 114). Es la
// única copia de la fórmula: el front no calcula, muestra esto.
export async function fetchTicketBreakdown(
  supabase: SupabaseClient,
  showId: string
): Promise<TicketBreakdown | null> {
  const { data, error } = await supabase.rpc("event_ticket_income_breakdown", { p_show_id: showId });
  if (error) {
    console.error("[event-totals] no se pudo leer el desglose de entradas", error);
    return null;
  }
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) return null;
  return {
    tramos: Number(r.tramos),
    bruto: Number(r.bruto),
    brutoAfecto: Number(r.bruto_afecto),
    brutoSinDescuentos: Number(r.bruto_sin_descuentos),
    iva: Number(r.iva),
    comision: Number(r.comision),
    scd: Number(r.scd),
    descuentos: Number(r.descuentos),
    neto: Number(r.neto),
    splitPct: Number(r.split_pct),
    montoProyectoAfecto: Number(r.monto_proyecto_afecto),
    ingresoCalculado: Number(r.ingreso_calculado),
    ivaPct: Number(r.iva_pct),
    comisionPct: Number(r.comision_pct),
    scdPct: Number(r.scd_pct),
    scdBase: r.scd_base === "neto" ? "neto" : "bruto",
    override: r.override ?? null,
    overrideNote: r.override_note ?? null,
    ingresoFinal: Number(r.ingreso_final),
    ingresoGuardado: Number(r.ingreso_guardado),
    gastosCalculados: Number(r.gastos_calculados),
    gastosGuardados: Number(r.gastos_guardados),
    cajaCerrada: Boolean(r.caja_cerrada),
  };
}
