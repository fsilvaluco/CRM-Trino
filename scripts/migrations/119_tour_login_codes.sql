-- ============================================================
-- Migration 119: Codigos de ingreso para cuentas de gira
-- ============================================================
-- Quien solo viaja en una gira entra a /mi-gira con un codigo de 6 digitos
-- que se le manda al correo con el que el equipo lo invito (/acceso-gira).
-- Aca queda el ultimo codigo pedido por cada cuenta: solo su hash, cuando
-- vence y cuantos intentos fallidos lleva.
--
-- Igual que el resto del itinerario (migracion 117): RLS activado y sin
-- policies, solo se lee y escribe con el service role desde las rutas.
-- ============================================================

CREATE TABLE IF NOT EXISTS tour_login_codes (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0
);

ALTER TABLE tour_login_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tour_login_codes FROM anon, authenticated;

-- Cuenta un intento y devuelve el codigo vigente, todo en una sola
-- sentencia: dos pedidos simultaneos no pueden gastar el mismo cupo. Si ya
-- se agotaron los intentos no devuelve nada (hay que pedir un codigo nuevo).
CREATE OR REPLACE FUNCTION tour_login_code_attempt(p_user_id uuid, p_max integer)
RETURNS TABLE (code_hash text, expires_at timestamptz)
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  UPDATE tour_login_codes c
     SET attempts = c.attempts + 1
   WHERE c.user_id = p_user_id AND c.attempts < p_max
  RETURNING c.code_hash, c.expires_at;
$$;
REVOKE ALL ON FUNCTION tour_login_code_attempt(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION tour_login_code_attempt(uuid, integer) TO service_role;

-- ============================================================
-- VERIFICATION QUERIES
-- ============================================================
-- SELECT user_id, sent_at, expires_at, attempts FROM tour_login_codes;
