// Armado puro del cuerpo JSON que el formulario de deals envia a la API
// (POST /api/deals y PUT /api/deals/[id]). Se extrajo tal cual del
// formulario para poder probarlo: mismo orden de claves, mismos montos en
// centavos y mismas claves que se cuelan con `...data`.
import type { DealFormData } from "./deal-form-schema";

export interface DealPayloadContext {
  contactId: string | null;
  companyId: string | null;
  assigneeIds: string[];
}

export function buildDealPayload(data: DealFormData, ctx: DealPayloadContext) {
  const parsedValue = Number.parseFloat(data.value || "0");
  const parsedPercentageValue = Number.parseFloat(data.percentageValue || "0");
  return {
    ...data,
    contactId: ctx.contactId,
    companyId: ctx.companyId,
    value: data.valueType === "fixed" ? Math.round(parsedValue * 100) : 0,
    valueType: data.valueType,
    percentageValue: data.valueType === "percentage" ? parsedPercentageValue : null,
    taxType: data.taxType,
    probability: parseInt(data.probability || "0"),
    projectId: data.projectId || null,
    artistProjectId: data.artistProjectId || null,
    assigneeIds: ctx.assigneeIds,
  };
}

// Valor real (en centavos) que se le propone al dialogo de cierre cuando el
// deal pasa a Ganado/Perdido: solo aplica a montos fijos.
export function closeDialogCurrentValue(data: DealFormData): number | null {
  const parsedValue = Number.parseFloat(data.value || "0");
  return data.valueType === "fixed" ? Math.round(parsedValue * 100) : null;
}
