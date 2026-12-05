import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/supabase-server";
import { getProjectPermissions, canViewEvent, canEditEvent, canEditEventCosts } from "@/lib/project-roles";
import { logActivity } from "@/lib/activity-logs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(r: any) {
  return {
    id: r.id,
    position: r.position,
    label: r.label,
    unitPrice: r.unit_price,
    quantitySold: r.quantity_sold,
    capacity: r.capacity ?? null,
    statusLabel: r.status_label ?? null,
    sinDescuentos: r.sin_descuentos ?? false,
  };
}

// GET /api/eventos/[id]/tickets -- tramos de venta ordenados por posicion.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { supabase, user, allowedProjectIds, error } = await requireAuth();
  if (error) return error;

  // 25 ago 2026 (ROLES.md, ítem 18 del rediseño de roles): este endpoint no
  // tenía NINGÚN chequeo de proyecto ni permiso -- cualquiera autenticado en
  // la organización podía leer/reemplazar los tramos de venta de cualquier
  // evento ajeno. Corregido con el mismo patrón que `eventos/[id]`.
  const { data: show, error: showErr } = await supabase
    .from("shows")
    .select("id, project_id")
    .eq("id", id)
    .single();
  if (showErr || !show) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
  if (!show.project_id || !allowedProjectIds.includes(show.project_id)) {
    return NextResponse.json({ error: "Sin acceso a este evento" }, { status: 403 });
  }
  const perm = await getProjectPermissions(supabase, user!.id, show.project_id);
  if (!canViewEvent(perm)) {
    return NextResponse.json({ error: "Sin acceso a este evento" }, { status: 403 });
  }

  const { data, error: dbError } = await supabase
    .from("event_ticket_tiers")
    .select("*")
    .eq("show_id", id)
    .order("position");

  if (dbError) return NextResponse.json({ error: dbError.message }, { status: 500 });

  return NextResponse.json((data ?? []).map(mapRow));
}

// PUT /api/eventos/[id]/tickets -- guardado completo de la lista (mismo
// patron que setlist/costos/timing).
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { supabase, user, allowedProjectIds, error } = await requireAuth();
  if (error) return error;

  const { data: show, error: showErr } = await supabase
    .from("shows")
    .select("id, name, project_id")
    .eq("id", id)
    .single();
  if (showErr || !show) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
  if (!show.project_id || !allowedProjectIds.includes(show.project_id)) {
    return NextResponse.json({ error: "Sin acceso a este evento" }, { status: 403 });
  }
  const perm = await getProjectPermissions(supabase, user!.id, show.project_id);
  if (!canEditEvent(perm)) {
    return NextResponse.json({ error: "Tu rol no puede editar este evento" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const items = Array.isArray(body.items) ? body.items : [];
  // De donde vienen estos numeros: pantallazo leido con IA, sincronizacion
  // del link de la ticketera, o tipeados a mano. Se guarda junto con la
  // fecha para poder mostrar "actualizado hace X" en el evento.
  const ALLOWED_SOURCES = ["pantallazo", "link", "manual"] as const;
  const source = ALLOWED_SOURCES.includes(body.source) ? (body.source as string) : "manual";

  const { data: existing } = await supabase
    .from("event_ticket_tiers")
    .select("id, sin_descuentos")
    .eq("show_id", id);

  const existingIds = new Set((existing ?? []).map((r) => r.id));
  // "Sin descuentos" cambia cuánta plata le llega al proyecto, así que solo
  // lo decide quien puede editar costos. Para el resto se conserva lo que
  // ya tenía cada tramo (y los tramos nuevos nacen con descuentos).
  const canSetSinDescuentos = canEditEventCosts(perm);
  const currentSinDescuentos = new Map((existing ?? []).map((r) => [r.id as string, Boolean(r.sin_descuentos)]));
  const keptIds = new Set(
    items.filter((it: { id?: string }) => it.id).map((it: { id: string }) => it.id)
  );
  const toDelete = [...existingIds].filter((eid) => !keptIds.has(eid));

  if (toDelete.length > 0) {
    await supabase.from("event_ticket_tiers").delete().in("id", toDelete);
  }

  const rows = items.map(
    (
      it: {
        id?: string;
        label: string;
        unitPrice?: number;
        quantitySold?: number;
        capacity?: number | null;
        statusLabel?: string | null;
        sinDescuentos?: boolean;
      },
      index: number
    ) => ({
      ...(it.id ? { id: it.id } : { id: crypto.randomUUID() }),
      show_id: id,
      position: index,
      label: (it.label ?? "").trim() || "Sin título",
      unit_price: typeof it.unitPrice === "number" ? it.unitPrice : 0,
      quantity_sold: typeof it.quantitySold === "number" ? it.quantitySold : 0,
      capacity: typeof it.capacity === "number" ? it.capacity : null,
      status_label: it.statusLabel || null,
      sin_descuentos: canSetSinDescuentos
        ? it.sinDescuentos === true
        : (it.id ? currentSinDescuentos.get(it.id) ?? false : false),
    })
  );

  if (rows.length > 0) {
    const { error: upsertError } = await supabase.from("event_ticket_tiers").upsert(rows);
    if (upsertError) return NextResponse.json({ error: upsertError.message }, { status: 500 });
  }

  // El ingreso por entradas del evento (shows.ticket_income) no se toca
  // aquí: lo recalcula el trigger de event_ticket_tiers (migración 112).

  // Marca de frescura: se escribe siempre que se guarden tramos, aunque la
  // lista quede vacia (tambien es informacion: alguien la reviso hoy).
  const { error: stampError } = await supabase
    .from("shows")
    .update({ tickets_updated_at: new Date().toISOString(), tickets_updated_source: source })
    .eq("id", id);
  if (stampError) console.error("[eventos/tickets] no se pudo guardar la marca de actualizacion", stampError);

  await logActivity({
    supabase,
    userId: user!.id,
    userEmail: user!.email,
    action: "update",
    entityType: "event_tickets",
    entityId: id,
    entityName: show.name,
    projectId: show.project_id,
  });

  return NextResponse.json({ ok: true });
}
