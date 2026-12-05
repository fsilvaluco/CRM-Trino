import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServer } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { getProjectPermissions, canEditModule, canViewModule } from "@/lib/project-roles";
import { isUuid } from "@/lib/tours/itinerary";

// Acceso a la vista del viajero (/mi-gira). Entran dos tipos de persona:
//
//  1. Quien viaja: tiene fila en `tour_members`. Su cuenta puede no
//     pertenecer a ninguna organizacion (musicos, tecnicos invitados): por
//     eso aca NO se usa requireAuth(), que exige organizacion.
//  2. El equipo que arma la gira: ve Eventos en el proyecto dueño (misma
//     regla que requireTourAccess). Puede previsualizar y, si edita Eventos,
//     moderar el muro.
//
// Las tablas del itinerario no tienen policies: todo se lee con el service
// role (`admin`) DESPUES de pasar por aca. Nunca devolver al viajero nada
// que no salga de las consultas explicitas de /api/mi-gira.

export interface TourViewer {
  admin: SupabaseClient;
  userId: string;
  userName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tour: any;
  /** Fila en tour_members, o null si entra solo como equipo. */
  memberId: string | null;
  lastSeenAt: string | null;
  /** Edita Eventos en el proyecto de la gira. */
  canEdit: boolean;
  /** Puede leer y publicar en el muro: viaja o edita la gira. */
  canUseWall: boolean;
}

function deny(message: string, status: number) {
  return { viewer: null, error: NextResponse.json({ error: message }, { status }) } as const;
}

export async function getSessionUser() {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function requireTourViewer(
  tourId: string
): Promise<{ viewer: TourViewer; error: null } | { viewer: null; error: NextResponse }> {
  const user = await getSessionUser();
  if (!user) return deny("No autenticado", 401);
  if (!isUuid(tourId)) return deny("Gira no encontrada", 404);

  const admin = createAdminClient();
  const [{ data: tour }, { data: member }, { data: profile }] = await Promise.all([
    admin.from("tours").select("id, name, start_date, end_date, project_id").eq("id", tourId).maybeSingle(),
    admin.from("tour_members").select("id, last_seen_at").eq("tour_id", tourId).eq("user_id", user.id).maybeSingle(),
    admin.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle(),
  ]);
  // Mismo mensaje exista o no la gira: no se confirma su existencia a quien no entra.
  if (!tour) return deny("No tienes acceso a esta gira", 403);

  const perms = await getProjectPermissions(admin, user.id, tour.project_id);
  const isTeam = canViewModule(perms, "eventos");
  if (!member && !isTeam) return deny("No tienes acceso a esta gira", 403);

  const canEdit = canEditModule(perms, "eventos");
  return {
    viewer: {
      admin,
      userId: user.id,
      userName: profile?.full_name || profile?.email || user.email || "Sin nombre",
      tour,
      memberId: member?.id ?? null,
      lastSeenAt: member?.last_seen_at ?? null,
      canEdit,
      canUseWall: Boolean(member) || canEdit,
    },
    error: null,
  };
}

/** Nombres para mostrar de una lista de usuarios (autor de publicaciones, personas de la gira). */
export async function namesByUserId(admin: SupabaseClient, userIds: (string | null)[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(userIds.filter((v): v is string => Boolean(v))));
  if (ids.length === 0) return new Map();
  const { data } = await admin.from("profiles").select("id, full_name, email").in("id", ids);
  // Sin nombre cargado se usa la parte local del correo, nunca el correo completo.
  return new Map(
    (data ?? []).map((p) => [p.id as string, (p.full_name || String(p.email ?? "").split("@")[0] || "Sin nombre") as string])
  );
}
