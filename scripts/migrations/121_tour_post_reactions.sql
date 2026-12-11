-- ============================================================
-- Migration 121: reacciones en el muro de la gira
-- Run this in Supabase SQL Editor
-- ============================================================
-- Cada persona deja a lo mas UNA reaccion por publicacion (como en las
-- redes sociales): elegir otra la reemplaza, tocar la misma la quita.
-- Igual que el resto del muro, la tabla no tiene policies: se lee y escribe
-- con el service role despues de validar con requireTourViewer.

CREATE TABLE IF NOT EXISTS tour_post_reactions (
  post_id uuid NOT NULL REFERENCES tour_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('me_gusta', 'me_encanta', 'me_divierte', 'me_asombra', 'me_entristece')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

ALTER TABLE tour_post_reactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tour_post_reactions FROM anon, authenticated;

-- ============================================================
-- VERIFICATION QUERIES
-- ============================================================
-- SELECT post_id, kind, count(*) FROM tour_post_reactions GROUP BY 1, 2;
