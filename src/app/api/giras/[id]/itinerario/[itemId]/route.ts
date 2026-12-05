import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { isUuid, mapItineraryItem, parseItineraryItem } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string; itemId: string }> };

// PATCH -- editar una entrada. Siempre actualiza updated_at: de ahi sale
// la marca "Actualizado" que ve quien viaja.
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const { id, itemId } = await params;
  const { error } = await requireTourAccess(id, "edit");
  if (error) return error;
  if (!isUuid(itemId)) return NextResponse.json({ error: "Entrada no encontrada" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const parsed = parseItineraryItem(body, true);
  if (parsed.error !== null) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const admin = createAdminClient();

  if (parsed.update.show_id) {
    const { data: show } = await admin.from("shows").select("id").eq("id", parsed.update.show_id).eq("tour_id", id).maybeSingle();
    if (!show) return NextResponse.json({ error: "Esa fecha no es de esta gira" }, { status: 400 });
  }

  const { data, error: dbError } = await admin
    .from("tour_itinerary_items")
    .update({ ...parsed.update, updated_at: new Date().toISOString() })
    .eq("id", itemId)
    .eq("tour_id", id)
    .select("*")
    .maybeSingle();
  if (dbError) return dbErrorResponse("giras/itinerario:PATCH", dbError);
  if (!data) return NextResponse.json({ error: "Entrada no encontrada" }, { status: 404 });
  return NextResponse.json(mapItineraryItem(data));
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { id, itemId } = await params;
  const { error } = await requireTourAccess(id, "edit");
  if (error) return error;
  if (!isUuid(itemId)) return NextResponse.json({ error: "Entrada no encontrada" }, { status: 404 });

  const { error: dbError } = await createAdminClient().from("tour_itinerary_items").delete().eq("id", itemId).eq("tour_id", id);
  if (dbError) return dbErrorResponse("giras/itinerario:DELETE", dbError);
  return NextResponse.json({ ok: true });
}
