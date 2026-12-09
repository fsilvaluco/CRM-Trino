import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { namesByUserId } from "@/lib/tours/crew-access";
import { mapInfoItem, mapItineraryItem, mapTip, parseItineraryItem } from "@/lib/tours/itinerary";
import { changedSince } from "@/lib/tours/notices";
import { dbErrorResponse } from "@/lib/api-errors";
import type { TourItineraryAdmin, TourPerson } from "@/types/tour-itinerary";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/giras/[id]/itinerario -- lo que usa la pestaña Itinerario del
// equipo: entradas, informacion util, personas que viajan y fechas de show.
// Las tablas del itinerario no tienen policies (migracion 117): se leen con
// el service role despues de validar el acceso a la gira.
export async function GET(_request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { access, error } = await requireTourAccess(id, "view");
  if (error) return error;
  const admin = createAdminClient();

  const [itemsRes, infoRes, membersRes, showsRes, tipsRes, noticeRes] = await Promise.all([
    admin.from("tour_itinerary_items").select("*").eq("tour_id", id).order("day").order("start_time", { nullsFirst: true }),
    admin.from("tour_info_items").select("*").eq("tour_id", id).order("position").order("created_at"),
    admin.from("tour_members").select("id, user_id, role_label, last_seen_at, created_at").eq("tour_id", id).order("created_at"),
    admin.from("shows").select("id, date, city, venue").eq("tour_id", id).neq("status", "cancelado").order("date"),
    admin.from("tour_tips").select("id, day, body").eq("tour_id", id).order("day", { nullsFirst: true }).order("created_at"),
    admin.from("tour_notices").select("sent_at").eq("tour_id", id).order("sent_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (itemsRes.error) return dbErrorResponse("giras/itinerario:GET", itemsRes.error);

  const userIds = (membersRes.data ?? []).map((m) => m.user_id as string);
  const [names, profilesRes, orgRes] = await Promise.all([
    namesByUserId(admin, userIds),
    userIds.length ? admin.from("profiles").select("id, email").in("id", userIds) : Promise.resolve({ data: [] }),
    userIds.length ? admin.from("organization_members").select("user_id").in("user_id", userIds) : Promise.resolve({ data: [] }),
  ]);
  const emailById = new Map((profilesRes.data ?? []).map((p) => [p.id as string, (p.email ?? null) as string | null]));
  const inOrg = new Set((orgRes.data ?? []).map((o) => o.user_id as string));

  const people: TourPerson[] = (membersRes.data ?? []).map((m) => ({
    id: m.id,
    userId: m.user_id,
    name: names.get(m.user_id) ?? "Sin nombre",
    email: emailById.get(m.user_id) ?? null,
    roleLabel: m.role_label ?? null,
    crewOnly: !inOrg.has(m.user_id),
    lastSeenAt: m.last_seen_at ?? null,
  }));

  const items = (itemsRes.data ?? []).map(mapItineraryItem);
  const lastSentAt = (noticeRes.data?.sent_at as string | undefined) ?? null;
  const payload: TourItineraryAdmin = {
    items,
    notice: { lastSentAt, pendingChanges: changedSince(items, lastSentAt).length },
    info: (infoRes.data ?? []).map(mapInfoItem),
    people,
    tips: (tipsRes.data ?? []).map(mapTip),
    shows: (showsRes.data ?? []).map((s) => ({ id: s.id, date: s.date, city: s.city ?? null, venue: s.venue ?? null })),
    canEdit: access.canEdit,
  };
  return NextResponse.json(payload);
}

// POST -- nueva entrada del itinerario.
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { access, error } = await requireTourAccess(id, "edit");
  if (error) return error;

  const body = await request.json().catch(() => ({}));
  const parsed = parseItineraryItem(body, false);
  if (parsed.error !== null) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const admin = createAdminClient();

  // Una entrada solo se puede ligar a una fecha de ESTA gira.
  if (parsed.update.show_id) {
    const { data: show } = await admin.from("shows").select("id").eq("id", parsed.update.show_id).eq("tour_id", id).maybeSingle();
    if (!show) return NextResponse.json({ error: "Esa fecha no es de esta gira" }, { status: 400 });
  }

  const { data, error: dbError } = await admin
    .from("tour_itinerary_items")
    .insert({ ...parsed.update, tour_id: id, created_by: access.userId })
    .select("*")
    .single();
  if (dbError) return dbErrorResponse("giras/itinerario:POST", dbError);
  return NextResponse.json(mapItineraryItem(data), { status: 201 });
}
