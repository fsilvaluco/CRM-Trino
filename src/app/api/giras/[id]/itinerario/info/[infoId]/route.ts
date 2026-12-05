import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { isUuid, mapInfoItem, parseInfoItem } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string; infoId: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const { id, infoId } = await params;
  const { error } = await requireTourAccess(id, "edit");
  if (error) return error;
  if (!isUuid(infoId)) return NextResponse.json({ error: "Dato no encontrado" }, { status: 404 });

  const parsed = parseInfoItem(await request.json().catch(() => ({})));
  if (parsed.error !== null) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { data, error: dbError } = await createAdminClient()
    .from("tour_info_items")
    .update({ ...parsed.update, updated_at: new Date().toISOString() })
    .eq("id", infoId)
    .eq("tour_id", id)
    .select("*")
    .maybeSingle();
  if (dbError) return dbErrorResponse("giras/itinerario/info:PATCH", dbError);
  if (!data) return NextResponse.json({ error: "Dato no encontrado" }, { status: 404 });
  return NextResponse.json(mapInfoItem(data));
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { id, infoId } = await params;
  const { error } = await requireTourAccess(id, "edit");
  if (error) return error;
  if (!isUuid(infoId)) return NextResponse.json({ error: "Dato no encontrado" }, { status: 404 });

  const { error: dbError } = await createAdminClient().from("tour_info_items").delete().eq("id", infoId).eq("tour_id", id);
  if (dbError) return dbErrorResponse("giras/itinerario/info:DELETE", dbError);
  return NextResponse.json({ ok: true });
}
