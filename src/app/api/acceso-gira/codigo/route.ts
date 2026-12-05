import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { generateOtp, hashOtp } from "@/lib/external-signature";
import { sendEmail, isResendEnabled, buildTourLoginCodeEmailHtml } from "@/lib/resend";
import { findCrewAccount, normalizeEmail, LOGIN_CODE_COOLDOWN_SECONDS, LOGIN_CODE_TTL_MINUTES } from "@/lib/tours/login-code";

// POST { email } -- manda un codigo de ingreso al correo, si ese correo esta
// invitado a una gira. Ruta publica (todavia no hay sesion).
//
// La respuesta es SIEMPRE la misma, exista o no la cuenta: asi nadie puede
// usar esta ruta para averiguar que correos estan invitados.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  if (!email) return NextResponse.json({ error: "El correo no es válido" }, { status: 400 });
  if (!isResendEnabled()) {
    return NextResponse.json({ error: "El envío de correos no está configurado. Pide tu clave al equipo." }, { status: 503 });
  }

  const ok = NextResponse.json({ ok: true, expiresInMinutes: LOGIN_CODE_TTL_MINUTES });
  const admin = createAdminClient();
  const account = await findCrewAccount(admin, email);
  if (!account) return ok;

  // Un codigo por minuto como maximo: no se usa la ruta para llenar una casilla.
  const { data: pending } = await admin.from("tour_login_codes").select("sent_at").eq("user_id", account.userId).maybeSingle();
  if (pending?.sent_at && Date.now() - new Date(pending.sent_at).getTime() < LOGIN_CODE_COOLDOWN_SECONDS * 1000) return ok;

  const code = generateOtp();
  const { error: upsertError } = await admin.from("tour_login_codes").upsert(
    {
      user_id: account.userId,
      code_hash: hashOtp(account.userId, code),
      sent_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + LOGIN_CODE_TTL_MINUTES * 60_000).toISOString(),
      attempts: 0,
    },
    { onConflict: "user_id" }
  );
  if (upsertError) {
    console.error("[acceso-gira/codigo]", upsertError);
    return NextResponse.json({ error: "No se pudo enviar el código. Intenta de nuevo en un momento." }, { status: 500 });
  }

  try {
    await sendEmail({
      to: account.email,
      subject: `${code} es tu código para entrar a tu gira`,
      html: buildTourLoginCodeEmailHtml({ code, name: account.name, minutes: LOGIN_CODE_TTL_MINUTES }),
    });
  } catch (err) {
    console.error("[acceso-gira/codigo] fallo enviando el código", err);
    return NextResponse.json({ error: "No se pudo enviar el correo. Intenta de nuevo en un momento." }, { status: 502 });
  }
  return ok;
}
