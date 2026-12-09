-- ============================================================
-- Migration 120: Avisos de cambios del itinerario
-- ============================================================
-- Cada vez que el equipo pulsa "Avisar cambios" en la pestaña Itinerario se
-- manda un correo y una notificacion a quienes viajan, y queda una fila aca.
-- La fecha del ultimo aviso es el punto de corte: lo editado despues son los
-- "cambios sin avisar" del proximo envio.
--
-- Igual que el resto del itinerario (migracion 117): RLS activado y sin
-- policies, solo se lee y escribe con el service role desde las rutas.
-- ============================================================

CREATE TABLE IF NOT EXISTS tour_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  sent_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message text,
  recipients integer NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tour_notices_tour ON tour_notices(tour_id, sent_at DESC);

ALTER TABLE tour_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tour_notices FROM anon, authenticated;

-- ============================================================
-- VERIFICATION QUERIES
-- ============================================================
-- SELECT tour_id, sent_at, recipients, message FROM tour_notices ORDER BY sent_at DESC LIMIT 20;
