import type { SupabaseClient } from "@supabase/supabase-js";

// Ingreso con codigo para cuentas de gira (/acceso-gira, migracion 119).
//
// No hay enlace de invitacion que valga por si solo: el equipo anota el
// correo de la persona en la gira y el codigo se manda a ESE correo cada vez
// que quiere entrar. Quien no controla la casilla no entra, aunque le
// reenvien el correo de invitacion.

export const LOGIN_CODE_TTL_MINUTES = 10;
export const LOGIN_CODE_MAX_ATTEMPTS = 5;
export const LOGIN_CODE_COOLDOWN_SECONDS = 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

export interface CrewAccount {
  userId: string;
  email: string;
  name: string | null;
}

/**
 * Devuelve la cuenta SOLO si puede entrar con codigo: esta invitada a alguna
 * gira y no pertenece a ninguna organizacion. El equipo de Artist Pro entra
 * con su clave; no se le abre una segunda puerta por correo.
 */
export async function findCrewAccount(admin: SupabaseClient, email: string): Promise<CrewAccount | null> {
  const { data: profile } = await admin.from("profiles").select("id, email, full_name").eq("email", email).limit(1).maybeSingle();
  if (!profile) return null;

  const [{ data: tours, error: toursError }, { data: orgs, error: orgsError }] = await Promise.all([
    admin.from("tour_members").select("id").eq("user_id", profile.id).limit(1),
    admin.from("organization_members").select("id").eq("user_id", profile.id).limit(1),
  ]);
  // Ante un error de lectura no se deja entrar: mejor negar que abrir de mas.
  if (toursError || orgsError) return null;
  if ((tours ?? []).length === 0 || (orgs ?? []).length > 0) return null;
  return { userId: profile.id, email: profile.email, name: profile.full_name ?? null };
}
