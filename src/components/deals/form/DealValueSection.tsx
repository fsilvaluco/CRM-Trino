"use client";

// Seccion "Valor y comision": tipo de cierre (monto fijo / % recaudacion),
// monto o porcentaje, IVA, fuente, comision y su desglose.
import type { UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoneyInput } from "@/components/shared/MoneyInput";
import type { LocaleSettings } from "@/lib/locale";
import { FormSection } from "./FormSection";
import { DealCommissionBreakdown } from "./DealCommissionBreakdown";
import type { DealFormData } from "./deal-form-schema";

// Valores internos ("trino"/"trino_nuevo") sin cambiar -- son el CHECK
// constraint de deals.source ya guardado en tratos existentes (migración
// 058). Solo el label visible es genérico ("Sello"), no depende de qué
// agencia opere este CRM.
const SOURCE_LABELS: Record<string, string> = {
  trino: "Sello",
  trino_nuevo: "Sello (cliente nuevo)",
  artista_antiguo: "Artista (antiguo)",
  artista_nuevo: "Artista (nuevo)",
};

interface DealValueSectionProps {
  form: UseFormReturn<DealFormData>;
  settings: LocaleSettings;
  projectDefaultCommissionRate: number;
  linkedEventUtilidad: number | null;
}

export function DealValueSection({ form, settings, projectDefaultCommissionRate, linkedEventUtilidad }: DealValueSectionProps) {
  const {
    register,
    setValue,
    watch,
    formState: { errors },
  } = form;
  const selectedValueType = watch("valueType");
  const selectedTaxType = watch("taxType");
  const source = watch("source");

  return (
    <FormSection id="deal-section-value" title="Valor y comisión">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label id="deal-value-type-label">Tipo de cierre *</Label>
          <div role="group" aria-labelledby="deal-value-type-label" className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              aria-pressed={selectedValueType === "fixed"}
              variant={selectedValueType === "fixed" ? "default" : "outline"}
              className="cursor-pointer"
              onClick={() => {
                setValue("valueType", "fixed", { shouldValidate: true });
                setValue("percentageValue", "", { shouldValidate: true });
              }}
            >
              Monto fijo
            </Button>
            <Button
              type="button"
              aria-pressed={selectedValueType === "percentage"}
              variant={selectedValueType === "percentage" ? "default" : "outline"}
              className="cursor-pointer"
              onClick={() => {
                setValue("valueType", "percentage", { shouldValidate: true });
                setValue("value", "0", { shouldValidate: true });
              }}
            >
              % recaudación
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <Label id="deal-tax-type-label">IVA</Label>
          <div role="group" aria-labelledby="deal-tax-type-label" className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              aria-pressed={selectedTaxType === "afecto"}
              variant={selectedTaxType === "afecto" ? "default" : "outline"}
              className="cursor-pointer"
              onClick={() => setValue("taxType", "afecto", { shouldValidate: true })}
            >
              Afecto
            </Button>
            <Button
              type="button"
              aria-pressed={selectedTaxType === "exento"}
              variant={selectedTaxType === "exento" ? "default" : "outline"}
              className="cursor-pointer"
              onClick={() => setValue("taxType", "exento", { shouldValidate: true })}
            >
              Exento
            </Button>
          </div>
        </div>
      </div>

      <div className="space-y-2 sm:max-w-[calc(50%-0.5rem)]">
        {selectedValueType === "fixed" ? (
          <>
            <Label htmlFor="deal-value">Valor neto ({settings.currency})</Label>
            <MoneyInput
              id="deal-value"
              value={watch("value")}
              onChange={(digits) => setValue("value", digits)}
              placeholder="$0"
            />
            {errors.value && (
              <p className="text-xs text-destructive">{errors.value.message}</p>
            )}
          </>
        ) : (
          <>
            <Label htmlFor="deal-percentage">% participación recaudación</Label>
            <Input
              id="deal-percentage"
              type="number"
              min="0"
              max="100"
              step="0.01"
              {...register("percentageValue")}
              placeholder="30"
            />
            {errors.percentageValue && (
              <p className="text-xs text-destructive">{errors.percentageValue.message}</p>
            )}
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="deal-source">Fuente</Label>
          <Select value={source} onValueChange={(v) => setValue("source", v ?? "")}>
            <SelectTrigger id="deal-source" className="cursor-pointer w-full">
              <SelectValue placeholder="Sin definir">{SOURCE_LABELS[source]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="trino">Sello</SelectItem>
              <SelectItem value="trino_nuevo">Sello (cliente nuevo)</SelectItem>
              <SelectItem value="artista_antiguo">Artista (antiguo)</SelectItem>
              <SelectItem value="artista_nuevo">Artista (nuevo)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="deal-commission-rate">Comisión (%) — opcional</Label>
          <Input
            id="deal-commission-rate"
            type="number"
            step="0.01"
            min="0"
            max="100"
            placeholder={String(projectDefaultCommissionRate)}
            {...register("commissionRate")}
          />
        </div>
      </div>

      {source && (
        <DealCommissionBreakdown
          source={source}
          commissionRate={watch("commissionRate")}
          value={watch("value")}
          projectDefaultCommissionRate={projectDefaultCommissionRate}
          linkedEventUtilidad={linkedEventUtilidad}
          settings={settings}
        />
      )}
    </FormSection>
  );
}
