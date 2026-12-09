"use client";

// Desglose de la comision (Sello / artista) segun la fuente del trato.
import type { LocaleSettings } from "@/lib/locale";
import { formatCurrencyWith } from "@/lib/locale";

interface DealCommissionBreakdownProps {
  source: string;
  commissionRate: string;
  value: string;
  projectDefaultCommissionRate: number;
  linkedEventUtilidad: number | null;
  settings: LocaleSettings;
}

export function DealCommissionBreakdown({
  source,
  commissionRate,
  value,
  projectDefaultCommissionRate,
  linkedEventUtilidad,
  settings,
}: DealCommissionBreakdownProps) {
  const rate = parseFloat(commissionRate) || projectDefaultCommissionRate;
  const artistRate = 100 - rate;
  const isArtistSource = source === "artista_antiguo" || source === "artista_nuevo";
  const baseCents = isArtistSource
    ? linkedEventUtilidad
    : Math.round((parseFloat(value || "0") || 0) * 100);
  const baseLabel = isArtistSource ? "utilidad del evento vinculado" : "ingreso neto (valor del trato)";

  if (baseCents == null) {
    return (
      <p className="text-xs text-muted-foreground">
        Comisión ({rate}% Sello / {artistRate}% artista, sobre {baseLabel}): se calculará una vez que
        este trato tenga un evento vinculado con datos financieros.
      </p>
    );
  }

  // Moneda configurada (pais/moneda en Configuracion), igual que el resto de deals
  const money = (cents: number) => formatCurrencyWith(cents, settings);
  const trinoCents = Math.round(baseCents * (rate / 100));
  const artistCents = baseCents - trinoCents;
  return (
    <p className="text-xs text-muted-foreground">
      Sobre {baseLabel}: Sello ({rate}%) <span className="font-medium text-foreground">{money(trinoCents)}</span>
      {" · "}Artista ({artistRate}%) <span className="font-medium text-foreground">{money(artistCents)}</span>
    </p>
  );
}
