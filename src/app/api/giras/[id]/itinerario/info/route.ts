import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { mapInfoItem, parseInfoItem } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string }> };

// POST -- nuevo dato de "informacion util" (contacto, alojamiento, documento).
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { error } = await requireTourAccess(id, "edit");
  if (error) return error;

  const parsed = parseInfoItem(await request.json().catch(() => ({})));
  if (parsed.error !== null) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const admin = createAdminClient();
  const { count } = await admin.from("tour_info_items").select("id", { count: "exact", head: true }).eq("tour_id", id);
  const { data, error: dbError } = await admin
    .from("tour_info_items")
    .insert({ ...parsed.update, tour_id: id, position: count ?? 0 })
    .select("*")
    .single();
  if (dbError) return dbErrorResponse("giras/itinerario/info:POST", dbError);
  return NextResponse.json(mapInfoItem(data), { status: 201 });
}
