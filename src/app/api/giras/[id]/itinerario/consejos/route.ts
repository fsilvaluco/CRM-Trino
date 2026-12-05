import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { mapTip, parseTip } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string }> };

// POST { body, day? } -- consejo del equipo para quienes viajan. Sin dia vale para toda la gira.
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { access, error } = await requireTourAccess(id, "edit");
  if (error) return error;

  const parsed = parseTip(await request.json().catch(() => ({})));
  if (parsed.error !== null) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { data, error: dbError } = await createAdminClient()
    .from("tour_tips")
    .insert({ ...parsed.update, tour_id: id, created_by: access.userId })
    .select("id, day, body")
    .single();
  if (dbError) return dbErrorResponse("giras/itinerario/consejos:POST", dbError);
  return NextResponse.json(mapTip(data), { status: 201 });
}
