import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { getSessionUser } from "@/lib/tours/crew-access";
import type { MyTourSummary } from "@/types/tour-itinerary";

// GET /api/mi-gira -- giras en las que viaja la persona conectada.
// `crewOnly` = la cuenta no pertenece a ninguna organizacion (solo existe
// para la gira): la app la manda directo a /mi-gira, sin el menu del CRM.
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const admin = createAdminClient();
  const [{ data: orgRows }, { data: memberRows }] = await Promise.all([
    admin.from("organization_members").select("id").eq("user_id", user.id).limit(1),
    admin.from("tour_members").select("tour_id").eq("user_id", user.id),
  ]);

  const tourIds = (memberRows ?? []).map((r) => r.tour_id as string);
  let tours: MyTourSummary[] = [];
  if (tourIds.length > 0) {
    const { data } = await admin
      .from("tours")
      .select("id, name, start_date, end_date, status")
      .in("id", tourIds)
      .neq("status", "cancelada")
      .order("start_date", { ascending: true, nullsFirst: false });
    tours = (data ?? []).map((t) => ({ id: t.id, name: t.name, startDate: t.start_date ?? null, endDate: t.end_date ?? null }));
  }

  return NextResponse.json({ crewOnly: (orgRows ?? []).length === 0, tours });
}
