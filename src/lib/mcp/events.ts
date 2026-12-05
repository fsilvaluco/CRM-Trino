import { z } from "zod";
import type { McpContext } from "@/lib/mcp/auth";
import { getProjectPermissions, getProjectPermissionsForMany, canViewEvent } from "@/lib/project-roles";
import { DEFAULT_LOCALE } from "@/lib/locale";
import { getClosingStatusForShows } from "@/lib/event-closing-status";
import type { ClosingStatus } from "@/types/shows";
import { ToolError, type Row } from "@/lib/mcp/task-shared";

// Consulta de eventos por Claude: SOLO LECTURA y solo la logistica (fecha,
// lugar, estado, timing, setlist, contactos, riders y avance de la venta de
// entradas) mas la etiqueta del cierre de caja (si se cerro y cuantos
// firmaron, sin montos). La plata del evento (fee, gastos, planilla de costos,
// reparto de utilidad) solo sale por `cierre_caja` -- ver event-closing.ts.

const EVENT_STATUSES = ["cotizando", "confirmado", "realizado", "cancelado"] as const;
const STATUS_LABELS: Record<string, string> = {
  cotizando: "Cotizando",
  confirmado: "Confirmado",
  realizado: "Realizado",
  cancelado: "Cancelado",
};

const dateSchema = z.iso.date();

export const eventosInput = z.object({
  periodo: z
    .enum(["proximos", "pasados", "todos"])
    .default("proximos")
    .describe("`proximos` (por defecto) = de hoy en adelante. `pasados` = anteriores a hoy, del mas reciente al mas antiguo."),
  estado: z.enum(EVENT_STATUSES).optional().describe("Filtra por estado del evento"),
  proyecto: z.string().trim().min(1).optional().describe("Filtra por nombre de proyecto o artista (coincidencia parcial)"),
  buscar: z.string().trim().min(1).optional().describe("Texto a buscar en el nombre del evento, el lugar, la ciudad o la gira"),
  cierre: z
    .enum(["pendiente", "firmas", "firmado"])
    .optional()
    .describe("Filtra eventos realizados por el estado de su cierre de caja: `pendiente` = caja sin cerrar, `firmas` = cerrada pero falta alguien por firmar, `firmado` = firmaron todos. Conviene combinarlo con periodo `todos` o `pasados`."),
  desde: dateSchema.optional().describe("Solo eventos desde esta fecha (AAAA-MM-DD), inclusive"),
  hasta: dateSchema.optional().describe("Solo eventos hasta esta fecha (AAAA-MM-DD), inclusive"),
  limite: z.number().int().min(1).max(100).default(30).describe("Maximo de eventos a devolver"),
});

export const verEventoInput = z.object({
  evento_id: z.uuid().describe("ID del evento (campo `id` que devuelve eventos)"),
});

const SHOW_SELECT =
  "id, project_id, name, artist_name, date, event_time, venue, address, city, status, tour, notes, " +
  "event_link, rider_local, rider_banda, ticket_sales_url, tickets_updated_at, financials_untracked, " +
  "cost_sheet_closed_at, required_signer_ids, projects ( name )";

function eventUrl(ctx: McpContext, showId: string): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL || ctx.origin;
  return `${base.replace(/\/+$/, "")}/eventos/${showId}`;
}

/** Fecha de hoy (AAAA-MM-DD) en la zona horaria de la app, no en UTC. */
function todayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_LOCALE.timezone }).format(new Date());
}

function summarizeEvent(ctx: McpContext, row: Row, closing: ClosingStatus | null) {
  const status = row.status ?? "confirmado";
  return {
    id: row.id,
    nombre: row.name ?? row.venue,
    fecha: String(row.date).slice(0, 10),
    hora: row.event_time ?? null,
    estado: status,
    estado_etiqueta: STATUS_LABELS[status] ?? status,
    proyecto: row.projects?.name ?? row.artist_name ?? null,
    lugar: row.venue ?? null,
    direccion: row.address ?? null,
    ciudad: row.city || null,
    gira: row.tour ?? null,
    // Solo eventos realizados que llevan finanzas en la app; null = no aplica.
    cierre_caja: closing ? { estado: closing.state, firmaron: closing.signed, total_firmantes: closing.total } : null,
    url: eventUrl(ctx, row.id),
  };
}

export async function eventos(ctx: McpContext, input: z.infer<typeof eventosInput>) {
  if (ctx.allowedProjectIds.length === 0) {
    return { fecha_actual: todayIso(), total: 0, eventos: [] };
  }

  let query = ctx.supabase
    .from("shows")
    .select(SHOW_SELECT)
    .eq("organization_id", ctx.orgId)
    .in("project_id", ctx.allowedProjectIds)
    .order("date", { ascending: true })
    .limit(2000);
  if (input.estado) query = query.eq("status", input.estado);

  const { data, error } = await query;
  if (error) throw new ToolError(`No se pudieron leer los eventos: ${error.message}`);

  // Misma regla que la web: cada evento respeta la matriz de SU proyecto
  // (`puede_ver` en el modulo Eventos).
  const rows: Row[] = data ?? [];
  const permsByProject = await getProjectPermissionsForMany(
    ctx.supabase,
    ctx.user.id,
    rows.map((r) => r.project_id)
  );

  const today = todayIso();
  const project = input.proyecto?.toLowerCase();
  const text = input.buscar?.toLowerCase();
  const includes = (values: unknown[], needle: string) =>
    values.some((v) => typeof v === "string" && v.toLowerCase().includes(needle));

  const visible = rows.filter((r) => {
    if (!canViewEvent(permsByProject.get(r.project_id) ?? null)) return false;
    const date = String(r.date).slice(0, 10);
    if (input.periodo === "proximos" && date < today) return false;
    if (input.periodo === "pasados" && date >= today) return false;
    if (input.desde && date < input.desde) return false;
    if (input.hasta && date > input.hasta) return false;
    if (project && !includes([r.projects?.name, r.artist_name], project)) return false;
    if (text && !includes([r.name, r.venue, r.city, r.tour], text)) return false;
    return true;
  });
  if (input.periodo === "pasados") visible.reverse();

  // Si el calculo del cierre falla, el listado igual se entrega sin etiqueta
  // (salvo que se haya pedido filtrar por ella).
  const closingByShow = await getClosingStatusForShows(ctx.supabase, visible).catch((err) => {
    if (input.cierre) throw new ToolError(`No se pudo calcular el estado de los cierres de caja: ${err?.message ?? err}`);
    return new Map<string, ClosingStatus>();
  });
  const result = input.cierre ? visible.filter((r) => closingByShow.get(r.id)?.state === input.cierre) : visible;

  return {
    fecha_actual: today,
    total: result.length,
    eventos: result.slice(0, input.limite).map((r) => summarizeEvent(ctx, r, closingByShow.get(r.id) ?? null)),
  };
}

export async function verEvento(ctx: McpContext, input: z.infer<typeof verEventoInput>) {
  const { data: show } = await ctx.supabase
    .from("shows")
    .select(SHOW_SELECT)
    .eq("id", input.evento_id)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();

  // Un evento que no existe y uno sin acceso responden igual, para no
  // revelar que existe.
  const notFound = new ToolError("No se encontro el evento o no tienes acceso a el.");
  const row: Row = show;
  if (!row || !ctx.allowedProjectIds.includes(row.project_id)) throw notFound;
  const perm = await getProjectPermissions(ctx.supabase, ctx.user.id, row.project_id);
  if (!canViewEvent(perm)) throw notFound;

  const [timing, setlist, contacts, tiers] = await Promise.all([
    ctx.supabase.from("event_timing_items").select("time_label, activity, responsable, notes").eq("show_id", row.id).order("position"),
    ctx.supabase.from("event_setlist_items").select("title, notes").eq("show_id", row.id).order("position"),
    ctx.supabase.from("event_contacts").select("role, name, phone").eq("show_id", row.id).order("position"),
    ctx.supabase.from("event_ticket_tiers").select("label, unit_price, quantity_sold, capacity, status_label").eq("show_id", row.id).order("position"),
  ]);

  const closing = (await getClosingStatusForShows(ctx.supabase, [row]).catch(() => null))?.get(row.id) ?? null;
  const tierRows: Row[] = tiers.data ?? [];
  const capacities = tierRows.map((t) => t.capacity).filter((c) => typeof c === "number");

  return {
    ...summarizeEvent(ctx, row, closing),
    notas: row.notes ?? null,
    link_evento: row.event_link ?? null,
    rider_local: row.rider_local ?? null,
    rider_banda: row.rider_banda ?? null,
    timing: (timing.data ?? []).map((t: Row) => ({
      hora: t.time_label ?? null,
      actividad: t.activity,
      responsable: t.responsable ?? null,
      notas: t.notes ?? null,
    })),
    setlist: (setlist.data ?? []).map((s: Row) => ({ titulo: s.title, notas: s.notes ?? null })),
    contactos: (contacts.data ?? []).map((c: Row) => ({ rol: c.role ?? null, nombre: c.name, telefono: c.phone ?? null })),
    entradas: {
      link_venta: row.ticket_sales_url ?? null,
      actualizado_el: row.tickets_updated_at ?? null,
      vendidas: tierRows.reduce((sum, t) => sum + (t.quantity_sold ?? 0), 0),
      capacidad: capacities.length > 0 ? capacities.reduce((sum, c) => sum + c, 0) : null,
      tramos: tierRows.map((t) => ({
        nombre: t.label,
        // La base guarda el precio en centavos; se entrega en pesos.
        precio: typeof t.unit_price === "number" ? t.unit_price / 100 : null,
        vendidas: t.quantity_sold ?? 0,
        capacidad: t.capacity ?? null,
        estado: t.status_label ?? null,
      })),
    },
  };
}
