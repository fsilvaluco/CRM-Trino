import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { isUuid } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string; memberId: string }> };

// PATCH { roleLabel } -- cambia el rol que se muestra (ej. "Baterista").
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const { id, memberId } = await params;
  const { error } = await requireTourAccess(id, "edit");
  if (error) return error;
  if (!isUuid(memberId)) return NextResponse.json({ error: "Persona no encontrada" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const roleLabel = String(body.roleLabel ?? "").trim().slice(0, 80) || null;
  const { error: dbError } = await createAdminClient()
    .from("tour_members")
    .update({ role_label: roleLabel })
    .eq("id", memberId)
    .eq("tour_id", id);
  if (dbError) return dbErrorResponse("giras/personas:PATCH", dbError);
  return NextResponse.json({ ok: true });
}

// DELETE -- saca a la persona de la gira. La cuenta no se borra: sin fila
// en tour_members ya no ve nada de esta gira.
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { id, memberId } = await params;
  const { error } = await requireTourAccess(id, "edit");
  if (error) return error;
  if (!isUuid(memberId)) return NextResponse.json({ error: "Persona no encontrada" }, { status: 404 });

  const { error: dbError } = await createAdminClient().from("tour_members").delete().eq("id", memberId).eq("tour_id", id);
  if (dbError) return dbErrorResponse("giras/personas:DELETE", dbError);
  return NextResponse.json({ ok: true });
}
