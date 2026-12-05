import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { otpMatches } from "@/lib/external-signature";
import { findCrewAccount, normalizeEmail, LOGIN_CODE_MAX_ATTEMPTS } from "@/lib/tours/login-code";

const INVALID = "El código no es correcto o ya venció. Pide uno nuevo.";

// POST { email, code } -- comprueba el codigo y devuelve un token de un solo
// uso con el que el navegador abre la sesion (supabase.auth.verifyOtp).
// Ruta publica. Un codigo sirve una vez y admite pocos intentos: 6 digitos
// no resisten que se prueben todos.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  const code = typeof body.code === "string" ? body.code.replace(/\D/g, "") : "";
  if (!email || code.length !== 6) return NextResponse.json({ error: INVALID }, { status: 400 });

  const admin = createAdminClient();
  const account = await findCrewAccount(admin, email);
  if (!account) return NextResponse.json({ error: INVALID }, { status: 400 });

  // El intento se cuenta ANTES de comparar y de forma atomica: dos pedidos
  // simultaneos no pueden compartir el mismo cupo.
  const { data: row } = await admin.rpc("tour_login_code_attempt", { p_user_id: account.userId, p_max: LOGIN_CODE_MAX_ATTEMPTS });
  const current = Array.isArray(row) ? row[0] : row;
  if (!current?.code_hash || new Date(current.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: INVALID }, { status: 400 });
  }
  if (!otpMatches(account.userId, code, current.code_hash)) {
    return NextResponse.json({ error: INVALID }, { status: 400 });
  }

  // Codigo correcto: se gasta, y se pide a Supabase un token de ingreso para
  // esa cuenta. No se manda ningun correo: el token vuelve en la respuesta.
  await admin.from("tour_login_codes").delete().eq("user_id", account.userId);
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: account.email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    console.error("[acceso-gira/verificar]", linkError);
    return NextResponse.json({ error: "No se pudo abrir la sesión. Pide un código nuevo." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, tokenHash });
}
