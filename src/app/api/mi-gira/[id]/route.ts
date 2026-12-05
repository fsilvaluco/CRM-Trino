import { NextRequest, NextResponse } from "next/server";
import { namesByUserId, requireTourViewer } from "@/lib/tours/crew-access";
import { mapInfoItem, mapItineraryItem } from "@/lib/tours/itinerary";
import type { CrewShow, CrewTourView } from "@/types/tour-itinerary";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/mi-gira/[id] -- todo lo que ve quien viaja: itinerario, fechas
// con su timing y setlist, informacion util y quienes van. Las columnas se
// piden una por una: de `shows` solo sale logistica, nunca plata ni venta.
export async function GET(_request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { viewer, error } = await requireTourViewer(id);
  if (error) return error;
  const { admin, tour, userId } = viewer;

  const [itemsRes, showsRes, infoRes, membersRes] = await Promise.all([
    admin.from("tour_itinerary_items").select("*").eq("tour_id", id).order("day").order("start_time", { nullsFirst: true }),
    admin
      .from("shows")
      .select("id, date, name, city, venue, address, event_time, status")
      .eq("tour_id", id)
      .neq("status", "cancelado")
      .order("date"),
    admin.from("tour_info_items").select("*").eq("tour_id", id).order("position").order("created_at"),
    admin.from("tour_members").select("user_id, role_label, created_at").eq("tour_id", id).order("created_at"),
  ]);

  const showRows = showsRes.data ?? [];
  const showIds = showRows.map((s) => s.id as string);
  const [timingRes, setlistRes, names] = await Promise.all([
    showIds.length
      ? admin.from("event_timing_items").select("show_id, time_label, activity, responsable, notes, position").in("show_id", showIds).order("position")
      : Promise.resolve({ data: [] }),
    showIds.length
      ? admin.from("event_setlist_items").select("show_id, title, position").in("show_id", showIds).order("position")
      : Promise.resolve({ data: [] }),
    namesByUserId(admin, (membersRes.data ?? []).map((m) => m.user_id as string)),
  ]);

  const shows: CrewShow[] = showRows.map((s) => ({
    id: s.id,
    date: s.date,
    name: s.name ?? null,
    city: s.city ?? null,
    venue: s.venue ?? null,
    address: s.address ?? null,
    eventTime: s.event_time ?? null,
    status: s.status,
    timing: (timingRes.data ?? [])
      .filter((t) => t.show_id === s.id)
      .map((t) => ({ timeLabel: t.time_label ?? null, activity: t.activity, responsable: t.responsable ?? null, notes: t.notes ?? null })),
    setlist: (setlistRes.data ?? []).filter((t) => t.show_id === s.id).map((t) => t.title as string),
  }));

  // Quien viaja solo ve lo que le aplica; el equipo que previsualiza ve todo.
  const allItems = (itemsRes.data ?? []).map(mapItineraryItem);
  const items = viewer.memberId ? allItems.filter((i) => !i.audience || i.audience.includes(userId)) : allItems;

  const payload: CrewTourView = {
    tour: { id: tour.id, name: tour.name, startDate: tour.start_date ?? null, endDate: tour.end_date ?? null },
    me: { userId, name: viewer.userName, isMember: Boolean(viewer.memberId), canEdit: viewer.canEdit },
    items,
    shows,
    info: (infoRes.data ?? []).map(mapInfoItem),
    people: (membersRes.data ?? []).map((m) => ({
      userId: m.user_id,
      name: names.get(m.user_id) ?? "Sin nombre",
      roleLabel: m.role_label ?? null,
    })),
    previousSeenAt: viewer.lastSeenAt,
    canUseWall: viewer.canUseWall,
  };

  if (viewer.memberId) {
    await admin.from("tour_members").update({ last_seen_at: new Date().toISOString() }).eq("id", viewer.memberId);
  }
  return NextResponse.json(payload);
}
