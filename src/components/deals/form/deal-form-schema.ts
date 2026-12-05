// Esquema zod, tipos y constantes compartidas del formulario de deals.
import { z } from "zod";

export const CREATE_CONTACT_VALUE = "__create_new_contact__";
export const CREATE_COMPANY_VALUE = "__create_new_company__";
export const NO_COMPANY_VALUE = "__no_company__";
export const NO_ARTIST_VALUE = "__no_artist__";

type ApiErrorPayload = {
  error?: string | { message?: string };
};

export function extractApiError(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const candidate = payload as ApiErrorPayload;
  if (typeof candidate.error === "string" && candidate.error.trim()) return candidate.error;
  if (candidate.error && typeof candidate.error === "object" && typeof candidate.error.message === "string" && candidate.error.message.trim()) {
    return candidate.error.message;
  }
  return fallback;
}

export const dealSchema = z
  .object({
    title: z.string().min(1, "El titulo es requerido"),
    value: z.string(),
    valueType: z.enum(["fixed", "percentage"]),
    percentageValue: z.string(),
    taxType: z.enum(["afecto", "exento"]),
    associationId: z.string().min(1, "Selecciona un contacto o empresa"),
    stageId: z.string(),
    probability: z.string(),
    expectedClose: z.string(),
    notes: z.string(),
    referenceUrl: z.string(),
    isShow: z.boolean(),
    projectId: z.string().min(1, "El proyecto es requerido"),
    artistProjectId: z.string().optional(),
    source: z.string(),
    commissionRate: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.valueType === "fixed") {
      const parsedValue = Number.parseFloat(data.value);
      if (Number.isNaN(parsedValue) || parsedValue < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["value"],
          message: "Ingresa un valor neto valido",
        });
      }
    }

    if (data.valueType === "percentage") {
      const parsedPercentage = Number.parseFloat(data.percentageValue);
      if (Number.isNaN(parsedPercentage) || parsedPercentage <= 0 || parsedPercentage > 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["percentageValue"],
          message: "El porcentaje debe ser mayor a 0 y menor o igual a 100",
        });
      }
    }
  });

export type DealFormData = z.infer<typeof dealSchema>;

export interface DealRecord {
  id: string;
  title: string;
  value: number;
  valueType: "fixed" | "percentage";
  percentageValue: number | null;
  taxType: "afecto" | "exento";
  contactId: string | null;
  stageId: string;
  companyId: string | null;
  projectId: string | null;
  artistProjectId: string | null;
  expectedClose: string | null;
  probability: number;
  notes: string | null;
  referenceUrl: string | null;
  isShow: boolean;
  source: string | null;
  commissionRate: number | null;
  assignees?: Array<{ userId: string }>;
}

export interface DealPrefill {
  contactId?: string | null;
  companyId?: string | null;
  title?: string;
  notes?: string;
  projectId?: string | null;
  artistProjectId?: string | null;
}

export type AssociationType = "contacto" | "empresa";
export type NamedItem = { id: string; name: string };
export type StageItem = { id: string; name: string; isWon?: boolean; isLost?: boolean };
export type DealComment = { id: string; content: string; author: string; createdAt: string };

// Valores iniciales del formulario y los que se usan para limpiarlo al
// cerrarlo. Igual que antes, no incluye `source` ni `commissionRate` (quedan sin definir).
export function closedFormValues(activeProjectId: string | undefined): Partial<DealFormData> {
  return {
    title: "",
    value: "",
    valueType: "fixed",
    percentageValue: "",
    taxType: "afecto",
    associationId: "",
    stageId: "",
    probability: "50",
    expectedClose: "",
    notes: "",
    referenceUrl: "",
    isShow: false,
    projectId: activeProjectId || "",
    artistProjectId: "",
  };
}

export function toDateInputValue(value: string | null): string {
  if (!value) return "";
  return value.slice(0, 10);
}
