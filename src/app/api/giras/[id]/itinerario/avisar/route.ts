import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { mapItineraryItem } from "@/lib/tours/itinerary";
import { buildTourNoticeEmailHtml, changedSince, noticeLines, visibleTo, NOTICE_COOLDOWN_SECONDS, NOTICE_MESSAGE_MAX } from "@/lib/tours/notices";
import { sendEmail, isResendEnabled } from "@/lib/resend";
import { sendPushToUsers } from "@/lib/push";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string }> };

// POST { message? } -- avisa a quienes viajan que el itinerario cambio:
// correo y notificacion en el telefono (si la activaron).
//
// El aviso lo dispara el equipo a proposito, no cada guardado: armar un
// itinerario son decenas de ediciones y nadie quiere decenas de correos.
// Cada persona recibe solo los cambios que le corresponden (las entradas con
// "solo para" no se le cuentan al resto). Nada de plata viaja en el aviso.
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { access, error } = await requireTourAccess(id, "edit");
  if (error) return error;

  const body = await request.json().catch(() => ({}));
  const message = typeof body.message === "string" ? body.message.trim().slice(0, NOTICE_MESSAGE_MAX) || null : null;

  const admin = createAdminClient();
  const [lastRes, itemsRes, membersRes] = await Promise.all([
    admin.from("tour_notices").select("sent_at").eq("tour_id", id).order("sent_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("tour_itinerary_items").select("*").eq("tour_id", id),
    admin.from("tour_members").select("user_id").eq("tour_id", id),
  ]);
  if (itemsRes.error || membersRes.error) return dbErrorResponse("giras/itinerario/avisar", itemsRes.error ?? membersRes.error);

  const lastSentAt = (lastRes.data?.sent_at as string | undefined) ?? null;
  if (lastSentAt && Date.now() - new Date(lastSentAt).getTime() < NOTICE_COOLDOWN_SECONDS * 1000) {
    return NextResponse.json({ error: "Acabas de enviar un aviso. Espera un minuto antes de mandar otro." }, { status: 429 });
  }

  const memberIds = (membersRes.data ?? []).map((m) => m.user_id as string);
  if (memberIds.length === 0) return NextResponse.json({ error: "Todavía no hay nadie en la gira a quien avisar" }, { status: 400 });

  const changed = changedSince((itemsRes.data ?? []).map(mapItineraryItem), lastSentAt);
  if (changed.length === 0 && !message) {
    return NextResponse.json({ error: "No hay cambios desde el último aviso. Escribe un mensaje si quieres avisar igual." }, { status: 400 });
  }

  // Con mensaje el aviso va a todos; sin mensaje, solo a quien le cambio algo.
  const recipients = message ? memberIds : memberIds.filter((u) => changed.some((i) => visibleTo(i, u)));
  if (recipients.length === 0) {
    return NextResponse.json({ error: "Los cambios son de entradas que nadie de la gira ve. Revisa el campo \"solo para\"." }, { status: 400 });
  }

  // La fila se guarda ANTES de enviar: es lo que frena un doble clic.
  const { error: insertError } = await admin
    .from("tour_notices")
    .insert({ tour_id: id, sent_by: access.userId, message, recipients: recipients.length });
  if (insertError) return dbErrorResponse("giras/itinerario/avisar", insertError);

  const base = (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, "");
  const path = `/mi-gira/${id}`;
  const { data: profiles } = await admin.from("profiles").select("id, email, full_name").in("id", recipients);

  let emails = 0;
  if (isResendEnabled()) {
    const results = await Promise.allSettled(
      (profiles ?? [])
        .filter((p) => p.email)
        .map((p) => {
          const { lines, more } = noticeLines(changed, p.id as string);
          return sendEmail({
            to: p.email as string,
            subject: `Novedades en el itinerario de ${access.tour.name}`,
            html: buildTourNoticeEmailHtml({ name: p.full_name ?? null, tourName: access.tour.name, message, lines, more, url: `${base}${path}` }),
          });
        })
    );
    emails = results.filter((r) => r.status === "fulfilled").length;
    results.forEach((r) => r.status === "rejected" && console.error("[giras/itinerario/avisar] correo", r.reason));
  }

  // El texto de la notificacion es generico: se ve en la pantalla bloqueada.
  await sendPushToUsers(recipients, {
    title: `Novedades en ${access.tour.name}`,
    body: message ?? "Cambió el itinerario. Toca para ver qué hay de nuevo.",
    url: path,
  });

  return NextResponse.json({ ok: true, recipients: recipients.length, emails, emailEnabled: isResendEnabled() });
}
