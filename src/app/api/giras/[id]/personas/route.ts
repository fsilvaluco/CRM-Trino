import { NextRequest, NextResponse } from "next/server";
import { requireTourAccess } from "@/lib/tours/access";
import { createAdminClient } from "@/lib/supabase-admin";
import { generateCrewPassword } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string }> };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST { email, fullName, roleLabel? } -- suma una persona a la gira.
//
// Si el correo no tiene cuenta, se crea una SIN organizacion: asi la
// persona solo puede abrir /mi-gira (ninguna policy de la app le deja leer
// nada mas, ver migracion 117). La clave inicial se devuelve UNA sola vez
// en esta respuesta para que el equipo se la entregue; no se guarda.
// Si el correo ya tiene cuenta (alguien del equipo), solo se le suma a la
// gira y sigue entrando con su clave de siempre.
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
    password = generateCrewPassword();
    // Sin organization_id en los metadatos: handle_new_user solo crea el perfil.
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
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

  return NextResponse.json({ ok: true, created: Boolean(password), email, password }, { status: 201 });
}
