-- ============================================================
-- Migration 112: Itinerario de gira, personas de la gira y muro
-- ============================================================
-- Vista del viajero (/mi-gira): musicos y equipo que viaja ven el
-- itinerario de la gira sin acceso a venta, auspicios ni presupuesto.
--
-- Decision de seguridad: las cuentas de quienes solo viajan NO entran a
-- organization_members. Todas las policies del resto de la app filtran por
-- organizacion, asi que una cuenta sin organizacion no puede leer nada
-- (auspicios, eventos, finanzas) ni siquiera llamando a Supabase directo.
-- Su unico acceso es la fila en tour_members.
--
-- Estas tablas tienen RLS activado y NINGUNA policy: solo se leen y
-- escriben desde las rutas /api/giras/[id]/* y /api/mi-gira/* con el
-- service role, despues de validar el acceso en el servidor
-- (src/lib/tours/access.ts y src/lib/tours/crew-access.ts).
-- ============================================================

-- Personas que viajan en la gira.
CREATE TABLE IF NOT EXISTS tour_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_label text,
  added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tour_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_tour_members_user ON tour_members(user_id);

-- Entradas del itinerario (traslados, alojamiento, comidas, dias libres...).
-- El timing del dia de show no se copia aca: sale de event_timing_items.
CREATE TABLE IF NOT EXISTS tour_itinerary_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  day date NOT NULL,
  start_time time,
  end_time time,
  kind text NOT NULL DEFAULT 'otro' CHECK (kind IN (
    'traslado', 'vuelo', 'alojamiento', 'prueba_sonido', 'show',
    'comida', 'prensa', 'libre', 'otro'
  )),
  title text NOT NULL,
  place text,
  address text,
  notes text,
  show_id uuid REFERENCES shows(id) ON DELETE SET NULL,
  -- null = aplica a todos; si no, ids de usuario (tour_members.user_id).
  audience uuid[],
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tour_itinerary_day ON tour_itinerary_items(tour_id, day, start_time);

-- Informacion util de la gira (contactos de produccion, alojamientos, documentos).
CREATE TABLE IF NOT EXISTS tour_info_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'otro' CHECK (kind IN ('contacto', 'alojamiento', 'documento', 'otro')),
  title text NOT NULL,
  detail text,
  phone text,
  url text,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tour_info_tour ON tour_info_items(tour_id, position);

-- Muro interno de la gira: publicaciones con foto opcional y comentarios.
CREATE TABLE IF NOT EXISTS tour_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  body text,
  image_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (body IS NOT NULL OR image_path IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_tour_posts_tour ON tour_posts(tour_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tour_post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES tour_posts(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tour_post_comments_post ON tour_post_comments(post_id, created_at);

ALTER TABLE tour_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE tour_itinerary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE tour_info_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE tour_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tour_post_comments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON tour_members, tour_itinerary_items, tour_info_items, tour_posts, tour_post_comments FROM anon, authenticated;

-- Fotos del muro: bucket privado y sin policies. Se sube con URL firmada
-- (/api/mi-gira/[id]/muro/upload-url) y se lee con URL firmada de 1 hora.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tour-wall', 'tour-wall', false, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- ============================================================
-- VERIFICATION QUERIES
-- ============================================================
-- SELECT * FROM tour_members LIMIT 5;
-- SELECT day, start_time, kind, title FROM tour_itinerary_items ORDER BY day, start_time LIMIT 20;
-- SELECT id, public FROM storage.buckets WHERE id = 'tour-wall';
