import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { generateCrewPassword, isUuid } from "@/lib/tours/itinerary";

type Ctx = { params: Promise<{ id: string; memberId: string }> };

// POST -- genera una clave nueva para una cuenta de gira y la devuelve una
// sola vez. SOLO para cuentas que no pertenecen a ninguna organizacion: a
// alguien del equipo de Artist Pro nunca se le cambia la clave desde aca
// (usa "Olvidé mi contraseña").
export async function POST(_request: NextRequest, { params }: Ctx) {
  const { id, memberId } = await params;
  const { access, error } = await requireTourAccess(id, "edit");
  if (error) return error;
  if (!isUuid(memberId)) return NextResponse.json({ error: "Persona no encontrada" }, { status: 404 });

  const admin = createAdminClient();
  const { data: member } = await admin.from("tour_members").select("user_id").eq("id", memberId).eq("tour_id", id).maybeSingle();
  if (!member) return NextResponse.json({ error: "Persona no encontrada" }, { status: 404 });

  const { data: orgRows, error: orgError } = await admin.from("organization_members").select("id").eq("user_id", member.user_id).limit(1);
  if (orgError || (orgRows ?? []).length > 0) {
    return NextResponse.json(
      { error: "Esta persona es del equipo de Artist Pro: cambia su clave con \"Olvidé mi contraseña\"." },
      { status: 403 }
    );
  }

  // Si la cuenta tambien viaja en giras de otra organizacion, tampoco se toca.
  const { data: otherTours } = await admin.from("tour_members").select("tours!inner(organization_id)").eq("user_id", member.user_id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const foreign = (otherTours ?? []).some((r: any) => r.tours?.organization_id !== access.tour.organization_id);
  if (foreign) return NextResponse.json({ error: "No se puede cambiar la clave de esta cuenta desde aquí" }, { status: 403 });

  const password = generateCrewPassword();
  const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(member.user_id, { password });
  if (updateError || !updated?.user) {
    console.error("[giras/personas/clave]", updateError);
    return NextResponse.json({ error: "No se pudo cambiar la clave" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, email: updated.user.email ?? null, password });
}
