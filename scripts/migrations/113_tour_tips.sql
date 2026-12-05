-- ============================================================
-- Migration 113: Consejos de la gira
-- ============================================================
-- Consejos que escribe el equipo para quienes viajan (/mi-gira). Con `day`
-- el consejo aparece solo ese dia; sin `day` vale para toda la gira.
-- Los consejos automaticos segun el clima no se guardan: se calculan en el
-- navegador (src/lib/tours/weather.ts).
--
-- Igual que el resto del itinerario (migracion 112): RLS activado y sin
-- policies, solo se lee y escribe con el service role desde las rutas.
-- ============================================================

CREATE TABLE IF NOT EXISTS tour_tips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  day date,
  body text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tour_tips_tour ON tour_tips(tour_id, day);

ALTER TABLE tour_tips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tour_tips FROM anon, authenticated;

-- ============================================================
-- VERIFICATION QUERIES
-- ============================================================
-- SELECT day, body FROM tour_tips ORDER BY day NULLS FIRST LIMIT 20;
