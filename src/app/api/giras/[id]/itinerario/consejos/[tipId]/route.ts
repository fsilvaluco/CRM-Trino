import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { isUuid } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string; tipId: string }> };

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { id, tipId } = await params;
  const { error } = await requireTourAccess(id, "edit");
  if (error) return error;
  if (!isUuid(tipId)) return NextResponse.json({ error: "Consejo no encontrado" }, { status: 404 });

  const { error: dbError } = await createAdminClient().from("tour_tips").delete().eq("id", tipId).eq("tour_id", id);
  if (dbError) return dbErrorResponse("giras/itinerario/consejos:DELETE", dbError);
  return NextResponse.json({ ok: true });
}
