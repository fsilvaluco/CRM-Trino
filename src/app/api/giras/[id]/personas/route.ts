import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { generateCrewPassword } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";
import { sendEmail, isResendEnabled, buildTourInviteEmailHtml } from "@/lib/resend";

type Ctx = { params: Promise<{ id: string }> };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST { email, fullName, roleLabel? } -- suma una persona a la gira.
//
// Si el correo no tiene cuenta, se crea una SIN organizacion: asi la
// persona solo puede abrir /mi-gira (ninguna policy de la app le deja leer
// nada mas, ver migracion 117).
//
// La cuenta nace SIN clave: la persona recibe un correo de invitacion y entra
// en /acceso-gira con un codigo que se manda a ese mismo correo (migracion
// 119). Solo si el envio de correos no esta configurado se genera una clave
// y se devuelve UNA vez en esta respuesta, para entregarla a mano.
//
// Si el correo ya es de alguien del equipo, solo se le suma a la gira y
// sigue entrando con su clave de siempre. Volver a agregar un correo que ya
// esta en la gira reenvia la invitacion.
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { access, error } = await requireTourAccess(id, "edit");
  if (error) return error;

  const body = await request.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();
  const fullName = String(body.fullName ?? "").trim().slice(0, 120);
  const roleLabel = String(body.roleLabel ?? "").trim().slice(0, 80) || null;
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "El correo no es válido" }, { status: 400 });

  const admin = createAdminClient();
  const { data: existing } = await admin.from("profiles").select("id").eq("email", email).limit(1).maybeSingle();

  let userId: string | null = existing?.id ?? null;
  let password: string | null = null;
  if (!userId) {
    if (!fullName) return NextResponse.json({ error: "Falta el nombre" }, { status: 400 });
    if (!isResendEnabled()) password = generateCrewPassword();
    // Sin organization_id en los metadatos: handle_new_user solo crea el perfil.
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      ...(password ? { password } : {}),
      email_confirm: true,
      user_metadata: { full_name: fullName, tour_crew: true },
    });
    if (createError || !created?.user) {
      console.error("[giras/personas:POST createUser]", createError);
      return NextResponse.json(
        { error: "No se pudo crear la cuenta. Si ese correo ya tiene cuenta en Artist Pro, avísale a soporte." },
        { status: 409 }
      );
    }
    userId = created.user.id;
  }

  const { error: dbError } = await admin
    .from("tour_members")
    .upsert({ tour_id: id, user_id: userId, role_label: roleLabel, added_by: access.userId }, { onConflict: "tour_id,user_id" });
  if (dbError) return dbErrorResponse("giras/personas:POST", dbError);

  // Invitacion por correo, solo a cuentas de gira (el equipo ya tiene acceso).
  let invited = false;
  const { data: orgRows, error: orgError } = await admin.from("organization_members").select("id").eq("user_id", userId).limit(1);
  const crewOnly = !orgError && (orgRows ?? []).length === 0;
  if (crewOnly && isResendEnabled()) {
    const base = (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, "");
    const [{ data: invitee }, { data: inviter }] = await Promise.all([
      admin.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
      admin.from("profiles").select("full_name").eq("id", access.userId).maybeSingle(),
    ]);
    try {
      await sendEmail({
        to: email,
        subject: `Te sumaron a la gira ${access.tour.name}`,
        html: buildTourInviteEmailHtml({
          name: invitee?.full_name ?? fullName,
          tourName: access.tour.name,
          inviterName: inviter?.full_name ?? null,
          accessUrl: `${base}/acceso-gira?correo=${encodeURIComponent(email)}`,
        }),
      });
      invited = true;
    } catch (err) {
      console.error("[giras/personas:POST invitacion]", err);
    }
  }

  return NextResponse.json({ ok: true, created: Boolean(existing) === false, crewOnly, invited, email, password }, { status: 201 });
}
