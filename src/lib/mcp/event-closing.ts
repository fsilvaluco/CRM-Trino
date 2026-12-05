import { z } from "zod";
import type { McpContext } from "@/lib/mcp/auth";
import { getProjectPermissions, canViewEvent, canViewEventCosts } from "@/lib/project-roles";
import { getSignaturesState } from "@/lib/event-signatures";
import { approvalExternalSigners, buildClosingDocument } from "@/lib/external-signature";
import { ToolError, type Row } from "@/lib/mcp/task-shared";

// Cierre de caja de un evento por Claude: SOLO LECTURA. Es la unica
// herramienta del MCP que muestra plata, y solo a quien ya la ve en la web:
// exige `ve_ingresos` o `ve_costos` en el modulo Eventos del proyecto (misma
// regla que la Planilla de costos, `canViewEventCosts`). Cerrar, reabrir o
// firmar el cierre sigue siendo solo por la web.

export const cierreCajaInput = z.object({
  evento_id: z.uuid().describe("ID del evento (campo `id` que devuelve eventos)"),
});

/** La base guarda los montos en centavos; a Claude se le entregan en pesos. */
const pesos = (cents: number | null | undefined) => (cents == null ? null : Math.round(cents) / 100);

export async function cierreCaja(ctx: McpContext, input: z.infer<typeof cierreCajaInput>) {
  const { data: show } = await ctx.supabase
    .from("shows")
    .select(
      "id, project_id, status, financials_untracked, cost_sheet_closed_at, cost_sheet_informed_at, " +
        "required_signer_ids, profit_split_transferred_at"
    )
    .eq("id", input.evento_id)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();

  // Un evento que no existe y uno sin acceso responden igual, para no
  // revelar que existe.
  const notFound = new ToolError("No se encontro el evento o no tienes acceso a el.");
  const row: Row = show;
  if (!row || !row.project_id || !ctx.allowedProjectIds.includes(row.project_id)) throw notFound;
  const perm = await getProjectPermissions(ctx.supabase, ctx.user.id, row.project_id);
  if (!canViewEvent(perm)) throw notFound;
  if (!canViewEventCosts(perm)) {
    throw new ToolError(
      "Tu acceso a este proyecto no incluye ver la plata de los eventos (ingresos/costos del modulo Eventos). " +
        "Quien gestiona el equipo del proyecto puede activarlo en Integrantes."
    );
  }

  const [doc, signatures, externalRes, costRes] = await Promise.all([
    buildClosingDocument(ctx.supabase, row.id),
    getSignaturesState(ctx.supabase, row.id, row.project_id, row.required_signer_ids),
    ctx.supabase
      .from("event_external_signers")
      .select("id, role_label, invited_name, invited_email, signer_name, signer_email, signed_at, revoked_at, invalidated_at, expires_at, created_at")
      .eq("show_id", row.id)
      .order("created_at"),
    ctx.supabase.from("event_cost_items").select("label, category, responsable, amount, pagado, es_bhe, notes").eq("show_id", row.id).order("position"),
  ]);
  if (!doc) throw notFound;

  const base = (process.env.NEXT_PUBLIC_SITE_URL || ctx.origin).replace(/\/+$/, "");
  const common = {
    evento_id: doc.eventId,
    evento: doc.eventName,
    fecha: String(doc.date).slice(0, 10),
    proyecto: doc.projectName,
    estado_evento: row.status ?? "confirmado",
    url: `${base}/eventos/${row.id}`,
  };
  if (row.financials_untracked) {
    return { ...common, sin_informacion: true, mensaje: "Este evento esta marcado como \"Sin informacion\" de finanzas: su plata no se lleva en Artist Pro." };
  }

  const signedIds = new Set(signatures.signatures.map((s) => s.userId));
  const signedAt = new Map(signatures.signatures.map((s) => [s.userId, s.signedAt]));
  const internos = signatures.requiredSigners.map((s) => ({
    nombre: s.fullName || s.email || "Usuario",
    firmo: signedIds.has(s.userId),
    fecha: signedAt.get(s.userId) ?? null,
  }));
  const externos = approvalExternalSigners(externalRes.data ?? []).map((e) => ({
    nombre: e.name,
    rol: e.roleLabel,
    firmo: Boolean(e.signedAt),
    fecha: e.signedAt,
  }));
  const firmantes = [...internos, ...externos];
  const cerrada = Boolean(doc.costSheetClosedAt);
  const todosFirmaron = cerrada && internos.length > 0 && firmantes.every((f) => f.firmo);

  const projectPct = doc.profitSplitProjectPct ?? 70;
  const trinoPct = doc.profitSplitTrinoPct ?? 30;

  return {
    ...common,
    moneda: "CLP",
    caja_cerrada: cerrada,
    cerrada_el: doc.costSheetClosedAt,
    // pendiente = la caja no se ha cerrado; firmas = cerrada, falta alguien por firmar; firmado = firmaron todos.
    estado_cierre: !cerrada ? "pendiente" : todosFirmaron ? "firmado" : "firmas",
    resumen: {
      fee: pesos(doc.fee),
      entradas: pesos(doc.ticketIncome),
      ingresos: pesos(doc.ingresos),
      gastos: pesos(doc.expenses),
      utilidad: pesos(doc.utilidad),
    },
    gastos_detalle: (costRes.data ?? []).map((c: Row) => ({
      concepto: c.label,
      categoria: c.category ?? null,
      responsable: c.responsable ?? null,
      monto: pesos(c.amount),
      pagado: c.pagado ?? false,
      boleta_honorarios: c.es_bhe ?? false,
      notas: c.notes ?? null,
    })),
    reparto_utilidad: {
      partes: [
        { nombre: doc.profitSplitProjectLabel, porcentaje: projectPct, monto: pesos((doc.utilidad * projectPct) / 100) },
        { nombre: doc.profitSplitTrinoLabel, porcentaje: trinoPct, monto: pesos((doc.utilidad * trinoPct) / 100) },
      ],
      nota: doc.profitSplitNote,
      transferido_el: row.profit_split_transferred_at ?? null,
    },
    firmas: {
      firmaron: firmantes.filter((f) => f.firmo).length,
      total: firmantes.length,
      firmantes,
    },
    informado_al_equipo_el: row.cost_sheet_informed_at ?? null,
  };
}
