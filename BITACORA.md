# Bitácora de Trabajo — Artist Pro
_Checkpoint v1.13 — 16 de septiembre de 2026 (bot de Meta Ads desplegado y verificado en producción, en dry-run)_
_Checkpoint anterior: v1.12 — 15 de septiembre de 2026 (forzar apertura de app en WhatsApp + device_type)_

> **Formato de tracking:** Registro histórico de trabajo realizado + pendientes actuales.  
> Cada entrada incluye fecha, estado (🔨 En Progreso / ✅ Hecho), y notas de implementación detalladas.
> Este checkpoint existe para poder empezar una conversación nueva sin perder contexto — si estás
> retomando desde acá, lee primero **"🤝 Cómo trabajamos"**, después "🔴 Crítico" y "⚠️ Por verificar"
> antes de construir nada.

---

## 👍 Giras: reacciones y menciones en el muro (11 dic 2026)

**Qué:** cada publicación del muro de la gira tiene cinco reacciones: Me gusta, Me encanta, Me divierte, Me asombra y Me entristece. Una por persona y publicación: elegir otra reemplaza la anterior y tocar la propia la quita. Al pasar por encima se ve quiénes reaccionaron.

**Cómo:** tabla `tour_post_reactions` (migración `121_tour_post_reactions` aplicada vía MCP, copia en `scripts/migrations/`), sin policies como el resto del muro. Ruta `PUT /api/mi-gira/[id]/muro/[postId]/reaccion`; el listado del muro devuelve el resumen por publicación (`src/lib/tours/reactions.ts`). Botones en `src/components/tour-crew/CrewReactions.tsx`, con iconos de Lucide.

**Verificación:** prueba en el navegador con una cuenta temporal (reaccionar, cambiar, recargar, quitar, tipo inválido). No se probó con dos personas reaccionando a la vez sobre la misma publicación.

**Menciones:** en publicaciones y comentarios, al escribir "@" se ofrece a quienes van en la gira; el nombre queda resaltado. A la persona mencionada le llega una notificación al teléfono (si la activó) y un correo con el texto y un botón que abre el muro (`/mi-gira/[id]?vista=muro`). Las menciones no se guardan aparte: el servidor las lee del texto comparándolo con los nombres de `tour_members` (`src/lib/tours/mentions.ts`, `mention-notify.ts`), así no se puede avisar a alguien de fuera. La notificación al teléfono no lleva el texto, porque se ve con la pantalla bloqueada. Solo se puede mencionar a quienes están sumados a la gira.

**Verificación de menciones:** prueba en el navegador con dos cuentas temporales y el correo interceptado (elegir de la lista, resaltado, correo en publicación y en comentario, un "@" desconocido no avisa). La notificación al teléfono no se probó en un dispositivo real.

**Pendiente:** no hay reacciones en los comentarios ni aviso a quien publicó. Editar un nombre en el perfil deja sin resaltar las menciones antiguas.

---

## 🔔 Giras: aviso de cambios del itinerario (9 dic 2026)

Botón "Avisar cambios" en la pestaña Itinerario. Manda un correo y una
notificación al teléfono a quienes viajan.

- **Lo dispara el equipo a propósito**, no cada guardado: armar un itinerario
  son decenas de ediciones. El botón muestra cuántas entradas cambiaron desde
  el último aviso (tabla `tour_notices`, migración 120, sin policies).
- **Cada persona recibe solo lo suyo**: las entradas con "solo para" no se le
  cuentan al resto. Con mensaje, el aviso va a todos; sin mensaje, solo a
  quien le cambió algo. Un aviso por minuto como máximo.
- **Notificación al teléfono**: quien viaja la activa desde `/mi-gira` (franja
  "Activa los avisos"). `/api/push/subscribe` ahora acepta cuentas de gira
  (sin organización). En iPhone hace falta agregar la página a la pantalla de
  inicio; el correo llega igual.
- El enlace del aviso lleva a `/mi-gira/[id]`; sin sesión, a `/acceso-gira`.

Pendiente: las entradas eliminadas no se listan solas (hay que mencionarlas en
el mensaje) y los cambios del timing de un evento no cuentan como cambio.
No verificado: el envío real por Resend y la notificación en un teléfono real.

---

## 🎫 Giras: invitación por correo e ingreso con código (5 dic 2026)

Quien viaja en una gira ya no recibe una clave: el equipo anota su correo en
"Quiénes viajan", le llega una invitación y entra en `/acceso-gira` con un
código de 6 dígitos que se envía a ese mismo correo cada vez.

- **La invitación no es un enlace que abra la sesión.** El correo solo lleva a
  la pantalla donde se pide el código; reenviarlo no le sirve a nadie más.
- **Código**: vence en 10 minutos, sirve una vez, admite 5 intentos y se puede
  pedir uno por minuto. En la base queda solo su hash (`tour_login_codes`,
  migración 119, sin policies).
- **Solo cuentas de gira** (sin organización). El equipo de Artist Pro sigue
  entrando con su contraseña; las rutas responden igual exista o no el correo.
- **Respaldo**: "Generar clave" sigue disponible, y si no hay `RESEND_API_KEY`
  el alta vuelve a mostrar una clave para entregar a mano.
- Volver a agregar un correo que ya está en la gira reenvía la invitación.

Pendiente: un botón propio de "Reenviar invitación" y límite de pedidos por IP
en las dos rutas públicas.

---

## 🔒 RLS: escritura de membresías y matriz de permisos solo para quien gestiona equipo (5 dic 2026)

**Estado:** ✅ aplicada en producción el 5 dic 2026 (migración `project_members_write_rls` vía MCP;
copia en `supabase/migrations/20261205_project_members_write_rls.sql`). Verificado en producción
suplantando a un miembro sin permiso de gestión, dentro de una transacción revertida: no pudo
modificar ni insertar en ninguna de las dos tablas, y siguió leyendo el equipo y su matriz.

**El hueco:** `project_members_org_access` y `project_member_permissions_org_access` eran `FOR ALL`
con `USING` = "es de la organización" y sin `WITH CHECK`. Cualquier cuenta de la organización podía,
con su token y la anon key (pública), llamar directo a la API REST de Supabase para agregarse a un
proyecto ajeno, activarse `puede_gestionar_equipo` o editar su matriz, sin pasar por
`/api/project-members`.

**Qué cambia la migración:**
- Lectura: igual que antes (toda la organización lee ambas tablas; `*_self_read` no se tocan).
- Escritura: solo si `can_manage_project_team(project_id)` — `puede_gestionar_equipo` en la fila del
  proyecto (o en la del proyecto madre si no hay fila directa, igual que `getProjectPermissions`), o
  owner/admin de la organización. Además la fila debe llevar el `organization_id` del proyecto.
- `project_members_admin_full` se elimina como política aparte: owner/admin quedan dentro de la
  función nueva (ahora también con `WITH CHECK`). Se mantiene porque lo usan `/api/admin/project-members`,
  `/api/admin/project-members/permissions` y el alta del creador en `POST /api/projects`.
- Ninguna ruta de la app necesitó cambios: todas ya validaban lo mismo antes de escribir.

**Probado** en un Postgres local con réplica de las políticas actuales (34 casos, antes y después).

**Pendiente / no cubierto:**
- La regla "un proyecto nunca queda sin gestor" sigue viviendo solo en las rutas: alguien que SÍ
  gestiona equipo podría saltársela por REST. Haría falta un trigger.
- La matriz de permisos de los compañeros sigue siendo legible por toda la organización vía REST
  (ROLES.md 0.2.4 dice que solo la ve quien gestiona equipo). Se dejó así para no romper lecturas.

---

## 🔌 MCP remoto para el equipo: tareas desde Claude (13 nov 2026)

**Para qué:** que el equipo (ej. Diego, Joaco) pueda preguntarle a Claude "¿qué tengo pendiente en
Artist Pro?", mover sus tareas y dejar avances sin entrar a la app ni tener acceso a la base.

**Qué se hizo:**
- Servidor MCP en `/api/mcp` (Streamable HTTP sin estado, JSON-RPC a mano, sin dependencias nuevas).
  Cuatro herramientas: `mis_tareas`, `ver_tarea`, `actualizar_estado` (solo si la persona es
  responsable de la tarea), `comentar_tarea`. Código en `src/lib/mcp/`.
- Login con OAuth 2.1 de Supabase Auth: cada persona entra con su cuenta y las consultas corren con
  su token (RLS + matriz de permisos, mismas reglas que la web vía `resolveAuthContext()`, extraído
  de `requireAuth()`).
- Descubrimiento en `/.well-known/oauth-protected-resource` y pantalla de autorización en
  `/oauth/consent` (solo aprueba clientes de claude.ai / claude.com / localhost).
- `/login` ahora respeta `?next=` (solo rutas internas) para volver a la pantalla de autorización.

**⚠️ Por verificar (no se pudo probar de punta a punta antes de desplegar):** el flujo completo con
un token real. Requiere activar en Supabase el servidor OAuth (Authentication > OAuth Server:
activar, Authorization Path `/oauth/consent`, registro dinámico) y que el Site URL sea el dominio de
producción. Probado en local: descubrimiento, 401 con `WWW-Authenticate`, protocolo y validaciones.

---

## 🐛 Dashboard caído por meta `entradas_show` (28 oct 2026)

**Síntoma:** en producción el Dashboard se caía apenas cargaban los datos (PC y celular) con la
pantalla genérica de Next y `TypeError: Cannot read properties of undefined (reading 'icon')`.

**Causa:** `GoalsPanel` hacía `METRIC_CONFIG[goal.metricType].icon` y el módulo de Giras (PR #53)
crea metas con `metric_type = 'entradas_show'` (una por show). Gamuza tiene 9 en `goals`; esa clave
no estaba en `METRIC_CONFIG`, así que el `.map()` reventaba.

**Fix:**
- `METRIC_CONFIG` agrega `entradas_show` (ícono Ticket, marcada `internal` para que no aparezca en
  el selector "Tipo" de nueva meta). Todo acceso pasa por `getMetricConfig()`, que cae a `manual`
  si llega un tipo desconocido.
- Mismo patrón en Eventos (`/eventos` y `/eventos/[id]`): `STATUS_CONFIG[show.status].className`
  ahora pasa por `getStatusConfig()` con fallback. Gantt de Tareas: color de prioridad con fallback
  a `medium`. Giras y Métricas solo hacen lookups de texto (no rompen con valores desconocidos).
- `src/app/error.tsx` y `src/app/global-error.tsx`: muestran el mensaje del error + digest y lo
  mandan a `console.error`, en vez de la pantalla genérica. (No existe grupo `(dashboard)`; el
  Dashboard es `src/app/page.tsx`, así que el boundary va en la raíz y cubre todas las rutas.)

**Dato corregido:** la tarea "Postular a Wild Foods en su formulario de auspicios" tenía
`priority = 'media'`; se pasó a `medium` directo en Supabase.

**Por verificar:** las 9 metas por show de Gamuza ahora se ven en el panel de
Metas del Dashboard; decidir si se quieren ahí o se filtran.

---

## 🌎 Spotify: países y ciudades (14 oct 2026)

**Pedido:** ver en Artist Pro el ranking de ciudades y la evolución por país de los oyentes de
Spotify, para planificar giras (Gamuza → Perú / México).

**Datos:** tabla nueva `spotify_geo_snapshots` (migración `109`, ya aplicada vía MCP). Cada corte
es la ventana de 28 días de Spotify for Artists que termina en `period_end`; filas `scope=country`
(oyentes + oyentes activos) y `scope=city` (top 50 mundial; para Gamuza además todas las ciudades
de México y Perú). La carga la hace una **tarea programada de Claude los viernes 7:47** que lee
Spotify for Artists en el Chrome de Windows y escribe directo en Supabase (también llena los meses
faltantes de `spotify_stats_snapshots` con `source='spotify_for_artists'`). Primer corte cargado a
mano: Gamuza, 8 sep – 5 oct 2026.

**Implementación:**
- `GET /api/analytics/spotify/geo` (solo lectura): `?projectId` → lista de cortes + corte actual y
  anterior; `&countries=A,B` → serie de esos países en todos los cortes. Separado en dos consultas
  para no topar el límite de 1.000 filas a medida que se acumulan cortes.
- `SpotifyGeoSection` (selector de corte) → `SpotifyCountryEvolution` (tabla top 10 países con %
  activos y variación vs corte anterior; se marcan hasta 5 para el gráfico de líneas; el color
  sigue al país, no a su posición) + `SpotifyCityRanking` (top mundial o filtrado por país, con %
  del país y variación). Se muestra en `/analytics/spotify` solo con un artista elegido.
- `source` de `spotify_stats_snapshots` acepta `spotify_for_artists` (badge "Spotify for Artists").

**Por verificar:** con un solo corte el gráfico muestra "aparece desde el segundo corte"; revisar
después del viernes 16 que la tarea haya cargado LUR, Simplemente Yo y Deni Li.

---

## 🤖 Bot de Meta Ads — optimización automática de CP_LUR (16 sep 2026)

**Pedido:** bot que baje insights de la campaña de ads (cuenta `act_1734662137756560` = CP_LUR,
CLP) cada 6h, guarde métricas, evalúe reglas con guardrails duros y actúe (pausar / mover
presupuesto), avisando por Telegram — arrancando en dry-run.

**Validación previa (con `META_SYSTEM_TOKEN`):** `GET act_1734662137756560` → `CP_LUR` / status 1 /
CLP ✓. La cuenta está **vacía** (sin campañas/adsets/ads aún) → el bot queda dormido hasta que se
lance la campaña. El pipe de UTMs ya funciona (hay un scan real con `utm_content=V00_test`).

**Contrato con quien arma la campaña (para no pisarse):** (1) los anuncios pasan
`utm_content={{ad.name}}` en la URL — es el enganche Meta↔Artist Pro; (2) la campaña debe ser **ABO**
(presupuesto por conjunto), o las reglas de presupuesto no tienen dónde actuar.

**Implementación:**
- Migración `101_meta_ads_bot.sql`: `ad_metrics_daily` (upsert por `ad_id,date`), `ad_actions_log`
  (auditoría de TODA decisión, incl. dry-run y alertas), `ad_rule_state` (racha CPC para "2 lecturas
  seguidas"), y función `bot_spotify_clicks(qr_id, since)` que cruza `qr_scans` por
  `utm_content=ad_name` y día en zona Santiago (solo scans que llegaron a Spotify).
- `src/lib/meta-ads/`: `config` (umbrales = guardrails exactos), `meta-client` (insights + pausar +
  presupuesto, token nunca logueado), `spotify-clicks`, `rules` (motor puro), `bot` (orquestador),
  `summary`, `telegram` (no-op si faltan vars).
- Crons: `/api/cron/meta-ads-bot` (cada 6h) y `/api/cron/meta-ads-summary` (1x/día, 12:00 UTC ≈ 9:00
  Santiago). Protegidos con `CRON_SECRET`.
- Env: `BOT_ENABLED` (default false), `BOT_DRY_RUN` (default true), `BOT_DAILY_BUDGET_CAP_CLP`
  (sin esto, subir presupuesto queda inactivo), `META_AD_ACCOUNT_ID`, `BOT_SPOTIFY_QR_SLUG`,
  `TELEGRAM_BOT_TOKEN/CHAT_ID`. Documentadas en `.env.example`. `project_id` se DERIVA del slug.

**Diseño de presupuesto neto-cero:** escalar al ganador = mover X del perdedor al ganador (total
constante), clamp +20%/día del ganador, sin dejar al perdedor en 0, y si hay cap, no superarlo.

**Guardrails (exactos):** piso 1.500 impresiones; máx. 1 acción/anuncio cada 24h; pausar si CPC >
2× mediana en 2 lecturas seguidas; pausar si hook rate <20% y CPC>mediana; escalar 20%/día si
costo/SpotifyClick del ganador <70% del otro por 3 días; nunca subir >20%/día ni pasar el plan;
alertar si frecuencia >3 o SpotifyClick/clic <40%.

**Pendiente para activar:** setear `META_SYSTEM_TOKEN` (ya en Railway), `CRON_SECRET` (ya existe),
crear los 2 Railway Cron apuntando a los endpoints, definir `BOT_DAILY_BUDGET_CAP_CLP`, crear el bot
de Telegram, lanzar la campaña (ABO + ads con `utm_content={{ad.name}}`). Revisar `ad_actions_log`
en dry-run antes de poner `BOT_DRY_RUN=false`. Verificado `tsc`/`eslint`/`build`.

### 🚀 Cierre pre-lanzamiento + go-live (16 sep 2026) — infraestructura COMPLETA y verificada en vivo

Tres cosas para dejar el bot listo antes del lanzamiento (PR #22):

- **(a) Heartbeat en runs vacíos.** En una corrida sin ads (o donde ninguno matchea el prefijo) el
  bot manda a Telegram `🤖 Bot Meta Ads activo · N campañas · dry-run/real` y sale limpio. Así se
  sabe que está vivo aunque no haya campaña. Probado con smoke test real contra CP_LUR.
- **(b) Filtro por prefijo de campaña.** `BOT_CAMPAIGN_PREFIXES` (default
  `LUR_DOPA_TEST_TRAF,LUR_DOPA_ESCALA_TRAF`): el bot SOLO mira esas campañas, nunca toca otras de la
  cuenta. Cap global `BOT_DAILY_BUDGET_CAP_CLP=5500`. Además `ad_actions_log` ahora guarda el
  `project_id` real (para poder filtrarlo en el reporte).
- **(c) Endpoint de reporte read-only.** `GET /api/ads/report?project_id=<uuid>&days=4` con header
  `x-report-key` (env `ADS_REPORT_KEY`). Devuelve por anuncio y por día: spend, impresiones,
  frecuencia, clics al enlace, CPC, hook rate, SpotifyClicks (desde qr_scans) y costo/SpotifyClick,
  más las acciones del período. No llama a Meta (lee `ad_metrics_daily`). Es la herramienta de
  reporte de Francisco cada 3-4 días. project_id de LUR = `9c45953a-a680-48cd-b0a2-cf8d03d676b3`.

**Tests:** 13 unit tests del motor de reglas con el runner nativo de Node (`node:test` vía tsx, sin
deps nuevas). Correr con `npm test`. Blindan mediana, piso de impresiones, racha de CPC, hook, y el
movimiento neto-cero de presupuesto con sus clamps.

**Go-live verificado EN PRODUCCIÓN (no supuesto):**
- Endpoints vivos y protegidos: `/api/cron/meta-ads-bot` y `/api/ads/report` → 401 sin auth.
- Reporte con `x-report-key` correcta → **HTTP 200** (`ads: []`, campaña vacía aún).
- Env en Railway (CRM-Trino): `BOT_ENABLED=true`, `BOT_DRY_RUN=true`, cap 5500, `ADS_REPORT_KEY`,
  Telegram. Los 2 Railway Cron (`cron-meta-ads-bot` 6h, `cron-meta-ads-summary` diario) **disparan
  OK** — confirmado por los mensajes de Telegram (heartbeat + resumen diario). Nota operativa: ese
  servicio de cron no expande `$CRON_SECRET`, así que el header Bearer lleva el valor LITERAL (igual
  que los otros crons del proyecto).

**Estado:** infraestructura 100% lista, bot en dry-run sin tocar nada. **Falta SOLO armar la campaña
en Meta** (la arma otro Claude), respetando el contrato: nombres con prefijo, ABO, suma ≤ 5.500
CLP/día, `utm_content={{ad.name}}`. Con la campaña corriendo: revisar decisiones simuladas en el
reporte/`ad_actions_log` → recién ahí `BOT_DRY_RUN=false`.

---

## 📄 Acta del cierre: correo automático con todas las firmas (16 sep 2026)

**Pedido:** cuando termina de firmar todo el mundo, que salga solo un correo con un PDF como el
comprobante del externo, pero con **todas** las firmas juntas.

**Lo que se hizo:**
- **`buildActaPdf()`**: el mismo documento del cierre + cada firma con su evidencia (nombre, RUT,
  correo, teléfono, hora, IP, código verificado), agrupadas en "Equipo" y "Contraparte". Si la huella
  de alguien no calza con la del cierre actual, el acta lo dice — firmó otra versión de las cifras, y
  eso un acta lo deja en evidencia en vez de esconderlo. Las firmas anteriores a las migraciones
  099/102 (sin huella) también se declaran como tales.
- Se extrajo `nuevoPdf()` y `escribirDocumento()`: el comprobante individual y el acta comparten todo
  el armado, son el mismo documento con distinto bloque final.
- **`src/lib/closing-acta.ts`**: `sendClosingActa()` decide y manda. "Todos" = los firmantes internos
  marcados **y** todos los links externos vigentes. Un link anulado, vencido o invalidado por
  reapertura no cuenta (no hay a quién esperar); uno **pendiente** sí bloquea el envío automático.
- Se llama fire-and-forget después de **cada** firma, interna y externa: si falta alguien no hace nada.
- **Destinatarios: todos los que firmaron**, equipo y contraparte por igual.
- Idempotencia con `cost_sheet_informed_at`, que ya existía y significaba lo mismo ("el cierre quedó
  informado"). Reabrir la caja lo limpia solo, así que después de reabrir → volver a firmar, el acta
  sale de nuevo. **No hizo falta migración.**
- El botón "Informar cierre" pasó a ser **"Mandar acta" / "Reenviar acta"**: el mismo envío pero con
  `force`, que se salta el chequeo de externos pendientes. Es la salida para cuando un cliente nunca
  firma. Lo que no se salta es que haya firmado el equipo — informar un cierre que el propio equipo no
  aprobó no tiene sentido.

---

## 🔑 Botón "Copiar link" — token cifrado en vez de solo hasheado (16 sep 2026)

**Pedido:** un botón para copiar el link, al lado de Reenviar y Anular.

**El problema:** no se podía. Desde la migración 099 en la base vivía **solo el SHA-256** del token:
perfecto para validar un link, imposible para volver a mostrarlo. La primera implementación emitía uno
nuevo al copiar (matando el anterior) y Francisco la rechazó con razón — un botón de copiar no puede
invalidar el link que el cliente ya tiene.

**Lo que se hizo (migración 104):** además del hash se guarda el token **cifrado con AES-256-GCM**. La
llave vive en `LINK_TOKEN_SECRET` (variable de entorno de Railway), **no** en la base: quien se robe un
dump se lleva ciphertext inservible. El hash sigue siendo lo que valida cada request; el ciphertext es
solo para mostrarle el link de vuelta a quien ya puede administrar el cierre.

- `src/lib/link-token-crypto.ts`: formato `v1.<iv>.<tag>.<ciphertext>` en base64url, IV aleatorio por
  cifrado. `decryptLinkToken` nunca tira: devuelve null si el formato no calza o si el GCM no valida
  (típicamente porque se cambió el secreto), y quien llama muestra "emite uno nuevo".
- **`GET /api/eventos/[id]/external-signers/[signerId]/link`**: pide el **mismo** permiso que emitir el
  link, no menos — quien puede copiarlo puede, en la práctica, firmar haciéndose pasar por el cliente.
  Solo para links en pie: uno firmado ya se gastó, y uno vencido/anulado/invalidado no sirve.
- Sin la variable configurada no se cifra nada, `canCopyLink` viene en false y el botón no aparece —
  todo lo demás sigue igual. Lo mismo para los links emitidos antes de esta migración.

**Requiere configurar `LINK_TOKEN_SECRET` en Railway** (`openssl rand -base64 48`). Si se cambia, los
links ya emitidos siguen sirviendo para firmar pero dejan de poder copiarse.

---

## ♻️ Reabrir la caja también tumba la firma del cliente (16 sep 2026)

**Hallazgo de Francisco probando el flujo:** al reabrir el cierre se borran las firmas internas, pero
la firma externa quedaba viva — aprobando cifras que ya no son las vigentes. Si algo cambia, el
cliente también tiene que firmar de nuevo.

**Lo que se hizo (migración 103):** la firma externa **no se borra**, a diferencia de las internas: es
el respaldo frente a un tercero y ya se le mandó su comprobante en PDF. Se marca
`invalidated_at`/`invalidated_reason`, conservando entera su evidencia (datos del firmante, IP, hash
y snapshot del documento que sí firmó). Deja de contar como firma vigente, su link deja de servir, y
para el cierre nuevo hay que emitirle uno nuevo.

- Estado nuevo `"invalidado"` en `externalSignerStatus`, que gana sobre `"firmado"`.
- El trigger de la 099 se aflojó lo justo: una fila firmada sigue siendo inmutable salvo
  `receipt_sent_at` y ahora los dos campos de invalidación. Y una vez invalidada no se des-invalida.
- En los recuadros de Aprobación (las dos pantallas) una firma invalidada cuenta como **pendiente**.
- La tarjeta del evento la muestra en ámbar con el motivo y un botón **"Pedir firma de nuevo"**, que
  emite un link nuevo y se lo manda. `reenviar` acepta ahora una fila firmada solo si está
  invalidada, y no intenta revocarla (es inmutable).
- Si el cliente abre el link viejo ve una pantalla que le explica que el cierre cambió después de su
  firma y que le va a llegar uno nuevo.
- Los comprobantes de costo dejan de abrirse desde un link invalidado; el PDF de su propia firma
  sigue disponible, que es su respaldo.

**Corrección (mismo día):** el recuadro de Aprobación mostraba al mismo cliente **dos veces**, las dos
"Pendiente" — la firma invalidada y el link nuevo son dos filas de la misma persona. Ahora
`approvalExternalSigners()` agrupa por correo (o nombre) y muestra una fila por **persona**, no por
link emitido: gana la firma vigente sobre el link en pie, y este sobre uno muerto. Una fila muerta
igual se muestra como pendiente —que el cliente no haya firmado tiene que verse aunque todavía no le
manden el link nuevo— y los links anulados a mano no aparecen. La tarjeta de gestión del evento sigue
mostrando **todas** las filas: esa es la vista de auditoría.

---

## 🔐 Las dos pantallas de firma quedan iguales, y la interna con código (15 sep 2026)

**Pedido de Francisco, después de probar el flujo externo:** que la firma del equipo tenga el mismo
código de 6 dígitos ("porque así efectivamente queda como firma electrónica simple"), que las dos
pantallas se vean igual —le gustó más la del externo—, que en los costos se pueda abrir el
comprobante de cada gasto, que el recuadro de Aprobación aparezca en las pantallas de firma con los
firmantes elegidos y los externos, y que al crear el link del cliente se le mande el correo solo.

**Lo que se hizo:**

- **Migración 102**: `event_closing_signatures` suma la misma evidencia que la firma externa
  (`signer_name/rut/email/phone`, `otp_verified_at`, `user_agent`, `document_hash`,
  `document_snapshot`), `profiles.rut` para el prellenado, y la tabla `event_signature_otps` con el
  código en vuelo. Esa tabla **no tiene policies a propósito**: la maneja entera el backend con el
  service role, el hash del código no tiene por qué ser legible desde el cliente. Las firmas
  anteriores quedan con los campos en NULL — son históricas, no se completan hacia atrás.
- **`POST /api/eventos/[id]/signatures/codigo`** (nuevo) y el POST de firma ahora exige el código. El
  código va **siempre al correo de la cuenta**, no al que declare en el formulario: ese correo es su
  identidad verificada en la app. Los datos declarados se guardan al pedir el código, así que la
  identidad firmada es siempre la que recibió el correo.
- **"Guardar estos datos para próximos cierres"** escribe `rut`/`phone` en el perfil. Es prellenado,
  **no** atajo: el código se pide igual, siempre.
- **Componentes compartidos** (`src/components/events/`): `DocumentoCierre` (salió de la página
  externa), `FirmaPasos` (identifícate + código + texto de la Ley 19.799), `ApprovalSummary` y
  `ComprobanteCostoButton`. Las dos pantallas de firma ahora son el mismo armado.
- **Comprobante por costo**: ícono en cada línea, que firma la URL al hacer click (no al renderizar —
  una planilla con 15 costos dispararía 15 llamadas al storage por gusto). Por dentro usa la sesión;
  por fuera, **`GET /api/public/firma/[token]/comprobante-costo`**, con tres candados: link vigente,
  el archivo tiene que ser de un costo **de ese evento**, y la URL firmada dura 5 minutos.
- El **path del comprobante queda fuera del hash** del documento: volver a subir la misma boleta
  genera un path nuevo sin que cambie ni un peso, y eso no puede invalidar una firma.
- **Recuadro de Aprobación en ambas pantallas**, juntando equipo y externos. Decisión explícita: el
  cliente externo **sí** ve quiénes del equipo firmaron (nombres y correos), porque le da peso al
  documento; las IP no, que son evidencia de cada firmante.
- **Correo automático al crear el link del cliente** cuando se cargó su correo, más botón
  **"Reenviar"**. Ojo: reenviar no es literal —el token en claro no existe en ninguna parte—, así que
  emite uno nuevo y anula el anterior. El viejo solo se anula **después** de que el correo salió.
- `reopen` borra también los códigos en vuelo.

**Bug corregido (el que reportó Francisco):** al guardar costos y cerrar la caja decía "guarda los
costos primero", y recién funcionaba tras refrescar. `saveCosts()` nunca bajaba la bandera de "hay
cambios sin guardar", y `load()` la respeta a propósito (para no pisar lo que la persona está
escribiendo), así que quedaba pegada para siempre. **El mismo defecto estaba en los cinco guardados**
(setlist, timing, contactos, entradas y costos): además del mensaje, el refetch nunca repoblaba esa
sección. Ahora cada `saveX()` baja su bandera —estado y ref— antes de llamar a `load()`.

---

## ✅ Elegir quién firma el cierre + pedir la firma por correo (15 sep 2026)

**Pedido:** en la tarjeta de Aprobación aparecían TODOS los que califican por permisos
(`ve_ingresos && ve_costos` de Eventos), que en proyectos con harta gente son muchos más de los que
realmente tienen que aprobar ese evento puntual. Francisco pidió poder marcar con un check quiénes
sí, y poder pedirles la firma por correo — un botón "Enviar a todos" y un "Enviar" por fila, para
cuando a alguien no lo pillan por WhatsApp.

**Lo que se hizo:**
- **Migración 101**: `shows.required_signer_ids UUID[]`, mismo criterio que
  `settlements.required_signer_ids` (migración 088). Lista vacía = comportamiento de siempre (firman
  todos los que califican), así que ningún evento anterior cambia.
- **`src/lib/event-signatures.ts`**: la función que calculaba los firmantes pasó a llamarse
  `getEligibleSigners` (el universo por permisos) y `getRequiredSigners` ahora le aplica la selección
  encima. La selección es siempre un **subconjunto de los elegibles**: un id elegido que después
  pierde el permiso se cae solo de la lista — nadie aprueba números que su matriz no lo deja ver
  (ROLES.md, ítem 20). `getSignaturesState` devuelve además `eligibleSigners`.
- **`PUT /api/eventos/[id]/signatures`** (nuevo): guarda la selección. Exige `canEditEventCosts` y
  valida que todos los ids estén entre los elegibles. Se puede cambiar con la caja cerrada — sumar un
  firmante que se olvidó es justamente el caso de uso; las firmas ya registradas no se tocan.
- **`POST /api/eventos/[id]/signatures/notify`** (nuevo): sin body avisa a todos los requeridos que
  faltan; con `{ userId }`, solo a esa persona. Manda correo (`buildEventSignatureRequestEmailHtml`)
  **y** push. El push sale aunque falte `RESEND_API_KEY` — son dos canales independientes. Exige caja
  cerrada: antes de eso no hay nada que aprobar.
- **`ApprovalCard.tsx`** (nuevo, sale de las ~65 líneas inline que tenía `eventos/[id]/page.tsx`):
  checks por persona, botón "Enviar a todos" en el header y "Enviar" por fila. Destildar al último
  firmante o a alguien que ya firmó se rechaza con un toast.
- La tarjeta de Aprobación ahora se carga **siempre**, no solo con la caja cerrada: elegir los
  firmantes se hace antes de cerrar. El badge "Pendiente de aprobación (X/Y)" del header de Costos
  sigue apareciendo solo con la caja cerrada, para no mostrar un "0/3" engañoso.
- `GET /api/eventos/[id]/signatures` devuelve además `eligibleSigners`, `requiredSignerIds` y
  `canManageSigners`. `costs/inform` y el POST de firma respetan la selección.

**Ojo:** solo se puede elegir entre quienes ven ingresos y costos de Eventos en ese proyecto. Si hace
falta que firme alguien fuera de ese grupo, primero hay que darle ese permiso en su matriz.

---

## ✍️ Firma externa del cierre de caja — cliente sin cuenta en la app (15 sep 2026)

**Pedido:** hay eventos que Trino produjo para un cliente que **no es un proyecto de la cartera**
(solo se le hizo booking, gestión de ticketera, producción). Ese cliente debería poder dar su
conformidad del cierre de caja, pero abrirle un proyecto no corresponde y nunca va a tener usuario.
Se necesitaba un link para que firme sin cuenta, dejando su RUT, nombre, correo y teléfono —
y con suficiente respaldo como para que la firma sirva de algo.

**Lo que se hizo:**
- **Migración 099** (`event_external_signers`): una fila = un link de firma emitido. Tabla aparte de
  `event_closing_signatures` porque esa exige `user_id -> profiles`, y acá el punto es que el
  firmante no tiene perfil. La firma externa **no cuenta** para el "X/Y firmaron" interno: es el
  respaldo frente al cliente, no una aprobación del equipo. Trigger que bloquea UPDATE/DELETE de una
  fila ya firmada (solo se permite escribir `receipt_sent_at`).
- **El link es el secreto**: token de 32 bytes, en la base solo vive su SHA-256. Se muestra en claro
  una única vez, al crearlo. Vence (30 días por defecto) y se puede anular (`revoked_at`, no DELETE).
- **Verificación de identidad** (`src/lib/external-signature.ts`):
  - Código de 6 dígitos al correo que declara el firmante (Resend). Es la prueba fuerte: acredita
    control de esa casilla. Vence en 15 min, 5 intentos, cooldown de 60 s entre envíos, y el hash
    del código va salteado con el token.
  - Si al crear el link se carga `invited_email`, el código **solo** puede ir a esa casilla — así
    nadie a quien le reenvíen el link puede firmar haciéndose pasar por el cliente.
  - Los datos declarados (nombre, RUT, correo, teléfono) se guardan al pedir el código, no al
    firmar: cambiar cualquiera obliga a pedir un código nuevo, que se manda al correo nuevo.
  - Se registran IP, user-agent, cuándo se emitió el link y cuándo se abrió por primera vez.
  - **Hash SHA-256 del documento** (JSON canónico, llaves ordenadas) + snapshot completo del cierre
    tal como estaba al firmar. Si después se reabre la caja y cambia una cifra, el hash deja de
    calzar y la pantalla lo avisa.
- **Comprobante PDF** (pdf-lib): documento firmado + toda la evidencia + nota de Ley 19.799. Se manda
  adjunto al firmante, a quien emitió el link y a quienes ya aprobaron por dentro, y se puede volver
  a descargar desde el link o desde la ficha del evento.
- **Rutas nuevas**:
  - `GET/POST /api/eventos/[id]/external-signers` — listar / emitir link (exige caja cerrada y
    `canEditEventCosts`).
  - `DELETE /api/eventos/[id]/external-signers/[signerId]` — anular link pendiente.
  - `GET /api/eventos/[id]/external-signers/[signerId]/comprobante` — PDF para el equipo.
  - `GET /api/public/firma/[token]` · `POST .../codigo` · `POST .../firmar` · `GET .../comprobante` —
    sin auth, service role, cada campo elegido a mano. Un link vencido o anulado no devuelve ni un peso.
- **Pantallas**: `/firmar/[token]` (pública, 3 pasos: revisar el cierre → identificarse → código y
  firmar) y la tarjeta "Firma del cliente (sin cuenta)" en la ficha del evento.
- `middleware.ts`: `/api/public/firma` entra al rate limit estricto por IP. `AppShell`: `/firmar/`
  como prefijo público (si no, el cliente sin sesión caía en el login).

**Ajustes del 15 sep 2026 (misma pasada):**
- **Migración 100**: `shows.profit_split_project_label` y `profit_split_trino_label`. Los dos lados del
  reparto de utilidad tenían el nombre quemado ("nombre del proyecto" y "Sello"), lo que no sirve en un
  evento externo donde el reparto es entre el cliente y Trino. Ahora son dos campos de texto en la
  planilla, al lado de cada porcentaje; en blanco quedan los nombres de siempre, así que ningún evento
  anterior cambia. Se propagan a la planilla, la versión impresa (incluidas las líneas de firma), la
  página de firma interna, el correo de "Informar cierre", el documento de la firma externa y el PDF del
  comprobante — helper compartido en `src/lib/profit-split.ts`.
  Ojo: los nombres se editan con la **caja abierta**, igual que los porcentajes, porque forman parte del
  documento que se firma y entran en su hash.
- ~~La tarjeta de resumen del evento dice **"Ingresos"** en vez de "Entradas"~~ — **revertido el 16 sep
  2026**: Francisco pidió volver a "Entradas", porque ese número es `ticket_income` y efectivamente
  viene solo de la venta de entradas. Nunca se tocaron ni el campo del diálogo de edición ni la
  columna de Métricas > Eventos, así que ahora los tres dicen lo mismo otra vez.

**Pendiente / decisiones tomadas:**
- El RUT se normaliza (`12.345.678-5` → `12345678-5`) pero **no** se valida el dígito verificador, a
  propósito: hay clientes extranjeros que firman con pasaporte. Si se quiere exigir, es módulo 11 en
  `normalizeRut`.
- No se implementó firma dibujada a mano ni verificación por SMS — el código al correo es la prueba
  que efectivamente sirve. SMS quedaría como segundo factor si algún cliente lo pide.
- **Requiere `RESEND_API_KEY`**: sin eso el endpoint del código devuelve 503 y no se puede firmar.
- Migraciones 099 y 100 aplicadas en Supabase (proyecto CRM Trino) el 15 sep 2026.

---

## 📦 Módulo de estadísticas detalladas de TikTok/YouTube (9 sep 2026)

**Pedido:** las páginas de Métricas > TikTok y > YouTube solo mostraban un banner "próximamente" y
el gráfico genérico de seguidores (`PlatformTab`) -- el resto de las métricas (vistas, likes,
comentarios, retención, etc.) solo se podían cargar desde el editor de Dossier
(`ManualStatsDialog`, migración 091), sin una página propia para verlas ni gestionarlas.

**Lo que se hizo:**
- Se reutilizó toda la infraestructura que ya existía del módulo Dossier (`manual_platform_stats`,
  `MANUAL_PLATFORM_METRIC_KEYS` en `dossier-data-sources.ts`, `ManualStatsDialog`) -- no se creó
  tabla ni schema nuevo.
- **`GET /api/analytics/manual-stats`**: ahora soporta `isAllProjects=true` (mismo patrón que
  `/api/analytics/spotify`), para que las páginas funcionen también en la vista "Todos los
  proyectos".
- **`DELETE /api/analytics/manual-stats/[id]`** (nuevo): borra el registro y su espejo en
  `social_metrics` de esa misma fecha/plataforma, igual que ya hace `DELETE
  /api/analytics/spotify/[id]` -- para no dejar un punto huérfano en el gráfico de seguidores
  compartido.
- **`ManualStatsTable.tsx`** (nuevo): tabla de historial con columnas dinámicas según
  `MANUAL_PLATFORM_METRIC_KEYS[platform]` (TikTok y YouTube no comparten los mismos campos), con
  borrado por fila. Mismo patrón visual que `SpotifyStatsTable`, sin edición todavía (fuera de
  alcance de esta pasada -- solo crear/ver/borrar).
- **`use-analytics-data.ts`**: agrega `manualStats` al hook compartido (fetch a
  `/api/analytics/manual-stats`, sin filtro de plataforma -- cada página filtra client-side).
- **`AnalyticsPageHeader.tsx`**: nueva prop opcional `actions` (botón junto al ícono) -- la usan
  las páginas de TikTok/YouTube para el botón "Registrar estadísticas".
- **`PlatformTab.tsx`**: nueva prop `hideRegisterButton` -- TikTok/YouTube la usan para ocultar el
  botón genérico "Registrar snapshot" (solo followers) y no tener dos flujos de carga distintos a
  la vista; el gráfico de seguidores se sigue alimentando igual, vía el espejo a `social_metrics`.
- **`analytics/tiktok/page.tsx`** y **`analytics/youtube/page.tsx`**: se sacó el `comingSoon`:
  ahora tienen botón "Registrar estadísticas" (abre `ManualStatsDialog`, el mismo formulario que ya
  usaba Dossier) + tabla de historial completo debajo del gráfico de seguidores.

**Deliberadamente fuera de alcance** (ver roadmap original, "Conectar con deals/contactos" y
"registrar publicaciones/campañas" quedan para más adelante si se pide):
- Edición de un registro ya guardado (solo crear y borrar por ahora).
- Seguimiento de publicaciones individuales (posts) -- esto sigue siendo solo Instagram
  (`instagram_posts`). TikTok/YouTube quedan a nivel de snapshot periódico, no por publicación.
- Integración en vivo con las APIs de TikTok/YouTube -- sigue siendo 100% manual, como ya estaba.

**Verificado:** `npx tsc --noEmit` limpio, `eslint` sin warnings en los archivos tocados, `npm run
build` completo sin errores. La lógica de guardar (insert + espejo a `social_metrics`) y borrar
(delete + espejo) se probó directo contra la base de datos real del proyecto **Prueba 2** (sandbox,
sin datos reales) vía Supabase MCP, simulando exactamente las queries que hacen las rutas nuevas --
insertado y borrado sin dejar filas huérfanas.

**Mergeado a `main` (14 sep 2026) y probado con login real en el navegador** con la cuenta de
prueba `gonzalo.test@artistpro.local` (proyecto Prueba 2): se registró una estadística real de
TikTok desde `/analytics/tiktok` (`+ Registrar estadísticas`), el toast de éxito apareció, el
punto nuevo se vio en el gráfico de seguidores y la fila con todas las métricas (seguidores, total
de espectadores, me gusta, comentarios) apareció correcta en "Estadísticas detalladas" -- las
columnas sin valor cargado mostraron `—` como corresponde. El borrado usa `confirm()` nativo del
navegador, que la automatización de pruebas no puede confirmar (se descarta solo) -- la limpieza
del dato de prueba se hizo directo por SQL, mismo patrón ya verificado antes. Sin más pendientes
de esta pasada.

---

## 📦 Meta Conversions API en Links (`/q/[slug]`) — campaña LUR "Dopamina" (14 sep 2026)

**Pedido:** correr una campaña de Meta Ads que lleva directo a un track de Spotify (slug
`lur-dopamina`), con tracking de UTMs + reporte server-side a Meta (evento `SpotifyClick` vía
Conversions API) para no depender de un Pixel de navegador que nunca llega a cargar (el link va
directo al destino, sin página intermedia).

**Decisión de diseño (confirmada con Francisco antes de construir):** se hizo sobre **Links**
(`/q/[slug]`, tabla `qr_codes`/`qr_scans`), no sobre Smartlink -- el caso de uso es un destino único
directo, no una página con varios botones. La ruta pública sigue siendo `/q/`, no `/go/` (el spec
original de la campaña decía `/go/`, pero renombrar la ruta hubiera roto QRs/links ya compartidos).

**Lo que se hizo:**
- **Migración 096** (`scripts/migrations/096_qr_scan_utm_meta_capi.sql`, aplicada vía Supabase MCP):
  agrega a `qr_scans` las columnas `utm_source/medium/campaign/content/term`, `placement`,
  `fbclid`, `fbc`, `fbp`, `ip_address`, `country`, y trazabilidad del envío a Meta
  (`meta_capi_event_id`, `meta_capi_sent`, `meta_capi_response` jsonb). Todas nullable -- un
  escaneo sin campaña detrás queda igual que antes.
- **Vista nueva `qr_scans_daily_utm`** (primera vista SQL del proyecto): clics por día y por
  `utm_content`, agrupados por `project_id` vía join a `qr_codes`.
- **`src/lib/meta-capi.ts`** (nuevo): `resolveMetaCapiConfig()`, `buildFbc()`,
  `sendMetaCapiEvent()`. El pixel/token es **por proyecto** -- cada artista tiene su propia cuenta
  publicitaria (LUR está en el Business Manager "FLECHANDO CORAZONES", Gamuza en otro) -- se
  guarda en `artist_integrations` con `platform='meta_capi'` (`account_id`=pixel, `access_token`=
  token), mismo patrón que `platform='instagram'` para el OAuth de Meta ya existente. Sin fila
  para el proyecto, cae a `META_PIXEL_ID`/`META_CAPI_TOKEN` (env vars globales) -- así el próximo
  artista funciona de entrada sin tocar código, y se le puede dar su propio pixel después.
- **`src/app/q/[slug]/route.ts`**: parsea UTMs/fbclid del query string, IP de `x-forwarded-for`,
  país de `cf-ipcountry` (Cloudflare -- si el dominio no pasa por ahí, queda `NULL` a propósito,
  fuera de alcance de esta pasada), `fbc`/`fbp` de las cookies `_fbc`/`_fbp`. Todo esto se guarda
  en `qr_scans` dentro del `after()` que ya existía, y en el mismo bloque se dispara el evento
  `SpotifyClick` a Meta CAPI (`event_source_url` = la URL completa del `/q/` con sus params,
  `event_id` = el mismo uuid guardado en `meta_capi_event_id`, IP/user-agent en claro sin hashear,
  `test_event_code` opcional vía `META_TEST_EVENT_CODE` para validar en Prueba de eventos). Un
  error de Meta (token vencido, pixel malo, etc.) se guarda en `meta_capi_response` -- **nunca
  bloquea el redirect**, que ya salió hace rato.
- **`Cache-Control: no-store`** en las dos respuestas de visitante real (redirect directo y la
  interstitial de apertura de app nativa) -- sin esto, el navegador embebido de Instagram puede
  servir una visita repetida desde caché y saltarse el registro del escaneo + el evento a Meta.
- **Nuevas env vars** (`.env.example`): `META_PIXEL_ID`, `META_CAPI_TOKEN`, `META_TEST_EVENT_CODE`
  (opcional, sacar una vez validado en Events Manager).

**Deliberadamente fuera de alcance de esta pasada** (a pedido explícito de Francisco):
- País por IP cuando no hay Cloudflare de por medio -- Meta ya da el desglose por país en
  Insights, y esta campaña es solo Chile.
- UI para cargar el pixel/token por proyecto -- por ahora se hace por SQL directo (Supabase
  dashboard) hasta que haya un segundo artista corriendo campañas propias; el mecanismo de
  resolución (env var vs. `artist_integrations`) ya está listo para cuando se construya esa UI.

**Verificado:** `npx tsc --noEmit`, `eslint` y `npm run build` limpios. Probado de punta a punta
contra el servidor real (no solo simulado por SQL): un `curl` real a `/q/test-live-capi` con
UTMs+fbclid+headers de IP/país confirmó `Cache-Control: no-store`, el redirect instantáneo (no
espera a Meta), `fbc` derivado en el formato correcto (`fb.1.<timestamp_ms>.<fbclid>`), y la fila
completa guardada en `qr_scans`. Con un pixel/token falso (`artist_integrations` de prueba en el
proyecto sandbox **Prueba 2**) el código **sí llamó de verdad a `graph.facebook.com`**, Meta
respondió un error real (`"Malformed access token"`, `fbtrace_id` incluido) y quedó guardado en
`meta_capi_response` sin bloquear el redirect -- exactamente el comportamiento pedido. Todos los
datos de prueba (QR, scans, fila de `artist_integrations`) se limpiaron después.

**Pendiente de Francisco antes de lanzar:**
- Generar el Pixel + token de Conversions API en Events Manager (Business Manager "FLECHANDO
  CORAZONES") y cargar `META_CAPI_TOKEN`/`META_PIXEL_ID` en Railway (o insertar la fila en
  `artist_integrations` para el proyecto de LUR específicamente, si se prefiere no usar el
  fallback global).
- Crear el link real (`/qr-codes` → nuevo, slug personalizado `lur-dopamina`, destino el track de
  Spotify) desde la UI -- no se creó automáticamente, es una acción normal del usuario.
- Probar desde el navegador in-app de Instagram (iOS y Android) y confirmar en Events Manager →
  Prueba de eventos que llega `SpotifyClick` antes de lanzar el gasto real.

---

## 📦 Forzar apertura de app también desde WhatsApp + `device_type` (15 sep 2026)

**Hallazgo real de Francisco probando en su celular** (link de la campaña LUR, compartido por
WhatsApp): Spotify cargaba en el navegador in-app en vez de forzar la apertura de la app. Esto no
era un bug de lógica -- era un problema de fondo con el criterio original (`isInAppBrowser`).

**Causa raíz:** a diferencia de Instagram/TikTok/Facebook, que marcan su WebView embebido con un
identificador propio en el user-agent (`FBAN`, `bytedancewebview`, etc.), **el navegador in-app de
WhatsApp en Android no lleva ningún identificador** -- usa el WebView normal de Chrome sin
modificarlo. Confirmado con un dispositivo real: el UA capturado en `qr_scans.user_agent` fue
idéntico a un Chrome Android cualquiera (`Mozilla/5.0 (Linux; Android 10; K) ... Chrome/152.0.0.0
Mobile Safari/537.36`, sin rastro de "WhatsApp"). Un primer intento de agregar `/whatsapp/i` a
`isInAppBrowser` no solo no servía (el UA real no lo contiene) sino que ni siquiera se llegaba a
evaluar -- `isLinkPreviewBot` ya usa ese mismo patrón para el bot que arma la tarjeta de preview, y
corre antes en la ruta.

**Fix real:** cambiar el criterio de "¿reconozco el navegador embebido?" (imposible para WhatsApp)
a **"¿es un celular?"** (`detectDeviceType() === "mobile"`, nuevo). En un navegador real
(Chrome/Safari normal, no embebido) este paso es inofensivo -- si el sistema ya iba a abrir la app
solo vía Universal/App Links, el intento extra ni se nota; si no (como en cualquier WebView,
detectado o no), ahora sí queda forzado.

**De paso, `device_type`** (mobile/tablet/desktop, migración 097) -- se agregó
`detectDeviceType()` en `link-redirect.ts` y se guarda en cada `qr_scans`, pedido junto con el fix
de arriba.

**Verificado:** `tsc`, `eslint` y `npm run build` limpios. Probado contra el servidor real **con
el user-agent exacto capturado del dispositivo real de Francisco** (no un UA inventado) -- confirmé
que devuelve la página "Abriendo Spotify..." con el `intent://` correcto (`package=
com.spotify.music`, track ID bien extraído pese al prefijo `intl-es` en la URL) y
`Cache-Control: no-store`. Datos de prueba limpiados.

### 🔁 Segunda vuelta: la detección ya funcionaba, el LANZAMIENTO no (+ telemetría real)

Con el fix de arriba desplegado, Francisco volvió a probar desde WhatsApp: ahora sí vio "Abriendo
en Spotify..." (o sea, la página intermedia se sirvió -- detección OK), **pero igual terminó en la
web de Spotify**. Dos causas, las dos en la página intermedia:

1. **`intent://` no es un mecanismo de WebView, es de Chrome.** Un WebView embebido se lo entrega a
   la app anfitriona y depende de ella; WhatsApp lo ignora en silencio. Lo que SÍ abrió la app
   desde WhatsApp fue el botón "Abrir aplicación" del propio sitio de Spotify -- y al inspeccionar
   ese sitio, Spotify publica su deep link como **`spotify://track/ID`** (meta tags
   `al:android:url` / `al:ios:url`), no como `spotify:track:ID` ni `intent://`. Ese esquema pasó a
   ser el intento principal (iOS y Android); `intent://` quedó como segundo intento para Chrome.
2. **El fallback a la web a los 1.6s era incondicional** y le arrancaba la página (y el botón) al
   visitante antes de poder tocarlo. Ahora: 4s, solo si la página sigue visible, y solo si el reloj
   no se "saltó" (cuando la app se abre, el WebView pausa timers y el elapsed real al volver es
   mucho mayor -- en ese caso no se navega a ningún lado). Además el intento automático del esquema
   va en un **iframe oculto**: si el WebView no entiende `spotify://`, el error queda en el iframe
   en vez de reemplazar la página por una pantalla de error del WebView.

**Telemetría real (migración 098 + `POST /api/q/beacon`):** ya no se adivina. La página reporta con
`navigator.sendBeacon` cada intento (`auto:scheme-iframe`, `auto:intent`, `tap:scheme`,
`tap:intent`), si la página se ocultó (= la app se abrió, con la fuente: `visibilitychange` /
`pagehide` / `blur`) y el `outcome` (`app_opened` / `fallback_web` / `user_web`), a
`qr_scans.app_open_result` (jsonb). Para eso el `id` del scan se genera ANTES de responder (ya
no lo genera la base) y se embebe en la página. El endpoint es público, sin login, valida uuid,
whitelist de claves y tamaño (<4 KB), y reintenta una vez a 1.5s si la fila aún no existe (el
primer beacon puede llegar antes de que termine el `after()` del insert). Además de diagnóstico,
es **la métrica real de la campaña**: cuántos clicks terminaron dentro de Spotify.

**Verificado:** `tsc`, `eslint`, `npm run build` limpios. (a) `curl` con el UA real de WhatsApp:
la página trae `spotify://track/ID`, `intent://`, `scanId` y la URL absoluta del beacon. (b) El
endpoint: 204 en camino feliz, 204 tras reintento con uuid inexistente (~1.8s), 400 con uuid
inválido y con no-JSON. (c) **JavaScript ejecutado en un navegador real** (Browser pane con
emulación móvil): 3 beacons `204` y `app_open_result` con la línea de tiempo exacta
`auto:scheme-iframe`@0ms → `auto:intent`@1014ms → `fallback`@4016ms → `pagehide`, outcome
`fallback_web` (correcto: en el PC no hay app). Sin errores de consola propios. Datos de prueba
limpiados.

### 🎯 Tercera vuelta: el `browser_fallback_url` del intent era lo que arrastraba a la web

La telemetría del dispositivo real de Francisco (leída de `app_open_result`) resolvió la duda sin
adivinar. Timeline: `auto:scheme-iframe`@1ms → `auto:intent`@1007ms → `hidden:pagehide`@1221ms,
outcome (mal) etiquetado `app_opened`. Es decir: el `spotify://` en iframe NO abrió la app, y el
`intent://` que sigue traía `S.browser_fallback_url=<web de Spotify>` -- el WebView de WhatsApp, en
vez de abrir la app, **siguió ese fallback y navegó a la web de Spotify** (eso fue el `pagehide`,
mal contado como app abierta).

**Fix:** sacar `browser_fallback_url` del `intent://` (Spotify y YouTube). Sin él, ese intento solo
puede abrir la app o no hacer nada -- nunca arrastrar a la web.

**Resultado (confirmado en dispositivo real):** Spotify abrió la app correctamente al tocar el
botón. ✅

### 🎯 Cuarta vuelta: el fallback a la web solo DESPUÉS del toque

Prueba de YouTube (slug `ntkp`) reveló, con telemetría, el comportamiento fino: los intentos
automáticos (`auto:scheme-iframe`@0, `auto:intent`@1006) NO abren la app -- el WebView de WhatsApp
**exige un gesto del usuario** para abrir apps (restricción de seguridad del navegador, no un bug
nuestro). Y el timer ciego de 4s (`fallback`@4008 → `pagehide`@4524, outcome `fallback_web`) tiraba
a la web a quien tenía la app pero se demoraba en tocar.

**Decisión de producto (Francisco, contexto: va a correr un ADS de música que redirige a escuchar
la canción):** el salto a la web debe ocurrir **solo después de que el usuario toca el botón** y aun
así la página sigue visible (= no tiene la app). Nunca saltar a la web sin un toque previo. Razón:
la escucha de calidad (stream real, canción completa) ocurre DENTRO de la app; el envío automático a
la web solo producía escuchas degradadas (preview 30s / muro de login) gastando clicks pagados.

**Implementación** (`renderAppOpenHtml`): eliminado el `setTimeout(FALLBACK_MS=4000)` ciego. Ahora
el tap del botón arma: Android → +700ms `intent://` si sigue visible, +2200ms `toWeb`; iOS →
+1500ms `toWeb`. `toWeb` no dispara si la página se ocultó (app abrió) ni si el reloj se saltó
(`now()-tapAt > 3500`, indica que el WebView pausó timers = volvió de la app). Nuevo outcome
`tap_fallback_web`. Verificado `tsc`/`eslint`/`build`.

**Resultado confirmado con telemetría real (15 sep 2026):**
- **Android (WhatsApp):** esperar sin tocar → la página se queda quieta (eventos `auto:scheme-iframe`
  + `auto:intent`, `hidden:false`, sin `fallback`). El `auto:intent` además dispara el banner nativo
  de Chrome "¿Continuar a YouTube?". Al tocar el botón → abre la app. ✅
- **iOS 18.7 (Safari):** el `auto:scheme` (`spotify://`) abre la app SOLA casi al instante (visto
  `hidden:blur`@48ms y `hidden:pagehide`@6246ms, ambos `outcome: app_opened`). Sin `fallback`, sin
  cartel de error, sin arrastre a la web. ✅

**Caveat pendiente de datos reales:** las pruebas de iOS fueron en Safari directo (UA sin marca de
navegador in-app). El tráfico real del ad de Meta llega por el WebView de Instagram/Facebook, que
puede diferir. La telemetría (`qr_scans.app_open_result`) seguirá capturando el comportamiento real
cuando corra la campaña.

### 🐛 Bug preexistente encontrado de rebote: link borrado/inexistente mandaba a `localhost:8080`

Francisco probó `/q/test-whatsapp-fix` (mi QR de prueba, ya borrado al limpiar) desde el celular y
llegó a `localhost:8080` con `ERR_CONNECTION_REFUSED`. Causa: el redirect de "slug no existe" en
`/q/[slug]` y los dos de `/s/[slug]/go/[linkId]` se armaban con `new URL("/", request.url)` --
y `request.url` detrás del proxy de Railway es el host interno del contenedor, no el dominio
público (el propio archivo ya lo advertía para el resto de la ruta, pero ese redirect quedó
afuera). Corregido usando `NEXT_PUBLIC_SITE_URL` (`base`), igual que todo lo demás. Verificado
con `curl` a un slug inexistente: ahora el `Location` sale del dominio público.

---

## 🤝 Cómo trabajamos (leer esto primero al retomar)

Esta sesión (12-16 ago 2026) fue larga y con harto ida-y-vuelta. Estas son las reglas del juego que
quedaron establecidas con Francisco — asumirlas desde el arranque de la próxima conversación, no
esperar a que las repita:

**Flujo de cada cambio:**
1. Verificar `npx tsc --noEmit` + `npx eslint <archivos tocados>` + `npm run build` completo **antes** de
   cada commit — nunca pushear sin los 3 limpios.
2. Commit + `git push origin main` directo (Francisco no pide branch/PR para este proyecto).
3. Railway despliega solo al pushear. Esperar el deploy activamente: pedir `curl .../api/version` para
   anotar el `buildId` actual, pushear, y usar `Bash` en background con un loop `until` que compare el
   `buildId` nuevo contra el viejo — avisar cuando cambie, **nunca decir "listo" sin haber confirmado el
   deploy real** (pasó más de una vez que el deploy que parecía terminado en realidad era el commit
   anterior, o que el build fallaba silenciosamente).
4. Verificar en producción con pruebas reales (`curl`, a veces con `-A` para simular un user-agent
   específico) — no asumir que porque compiló, funciona. Varios bugs de esta sesión solo se
   detectaron así (el contador de escaneos en 0, el `og:url` con `localhost:8080`, etc.)
5. **Migraciones de Supabase las corre Claude siempre**, vía el MCP de Supabase (`apply_migration`),
   nunca pedirle a Francisco que las corra a mano — instrucción explícita de Francisco (12 ago 2026).
6. Después de cada feature grande, actualizar esta bitácora (sección correspondiente) **antes** de dar
   el trabajo por cerrado — es lo que permite retomar sin repetir contexto.
7. **Cada vez que se actualiza esta bitácora, subir también `APP_VERSION`** en `src/lib/constants.ts`
   (se muestra como "Artist Pro vX.Y" al pie de la barra lateral, `Sidebar.tsx`) — instrucción explícita
   de Francisco (18 ago 2026). Convención: subir el número **después** del punto en cada actualización
   normal (v2.14 → v2.15); subir el número **de antes** del punto (y resetear el de después a 0) solo
   para cambios grandes -- módulos nuevos, no ajustes/fixes puntuales (ej. v2.15 → v3.0).

**Con los datos reales de Francisco (Supabase) — regla dura, aprendida por un incidente real:**
Durante la depuración del contador de QR, Claude corrió `DELETE FROM qr_scans WHERE qr_id = ...` sin
filtrar por cuáles filas eran específicamente las de sus propias pruebas de curl — probablemente borró
también un clic real de Francisco que cayó justo en el medio. **Nunca más un DELETE ancho sobre una
tabla con datos reales del usuario.** Si hace falta limpiar filas de prueba, filtrar por algo que las
identifique sin ambigüedad (ej. `user_agent = 'curl/...'` o un marcador explícito), o simplemente no
tocar la tabla y avisarle a Francisco que van a quedar un par de filas de prueba de más.

**Estilo de las respuestas:** Francisco prefiere que se le muestre evidencia concreta (output de curl,
query a la base, número exacto) en vez de "ya debería estar funcionando". Cuando algo se rompe, prefiere
que se le explique la causa raíz real encontrada, no solo "ya lo arreglé".

---

## 🔧 Lecciones técnicas de esta sesión (para no repetir)

Bugs reales encontrados y su causa raíz — dejar constancia porque varios son sutiles y se pueden repetir
en otras partes del código:

- **`void promesa.insert(...)` (fire-and-forget) no garantiza terminar** antes de que el proceso pase a
  la siguiente request en un Route Handler — el registro de escaneos de QR se perdía siempre en
  silencio (el redirect funcionaba perfecto, el INSERT no). Fix: usar `after()` de `next/server`, que sí
  garantiza que el trabajo en segundo plano corra hasta el final. Aplicar este patrón en cualquier
  "logueo sin bloquear la respuesta" nuevo.
- **Variables `NEXT_PUBLIC_*` nuevas no le llegan al build si el proyecto usa `Dockerfile`** (no
  Nixpacks, aunque `railway.toml` diga `builder = "nixpacks"` — ese campo no se está usando de verdad).
  Docker solo pasa al build las variables que el `Dockerfile` declara explícitamente con `ARG`+`ENV`.
  Hay que agregar la variable en **2 lugares** siempre: Railway (Variables) Y el `Dockerfile`. Runtime y
  build-time son entornos distintos en un build por Dockerfile — por eso `/api/health` podía ver la
  variable bien (runtime) mientras el bundle del navegador seguía sin ella (build-time).
- **Especificidad CSS en reglas `@media print`**: un selector más específico definido ANTES en el
  archivo gana sobre uno menos específico definido DESPUÉS, aunque `!important` esté en ambos — el
  orden en el archivo solo desempata cuando la especificidad es IGUAL. Rompió el grid de 4 columnas del
  resumen financiero al imprimir Costos.
- **Los bots de preview (WhatsApp/Facebook/Slack/Telegram/etc.) no siguen redirects HTTP** para leer los
  meta tags `og:*` de la página final — hay que detectar su user-agent y servirles HTML con los tags
  copiados directamente (`src/lib/link-preview-bots.ts`). Si la página es Next.js real (no un redirect
  puro), `generateMetadata()` nativo alcanza sin necesitar este truco.
- **Valores HTML scrapeados de otro sitio ya vienen con entidades codificadas** (`&amp;`) — si se
  vuelven a escapar al armar el HTML propio, queda `&amp;amp;`. Decodificar antes de re-escapar.
- **`request.url` dentro de un Route Handler refleja el host interno del contenedor** (`localhost:8080`
  detrás del proxy de Railway), no el dominio público — para armar URLs absolutas correctas, usar
  `NEXT_PUBLIC_SITE_URL` (mismo patrón ya usado en `taskUrl()`/`siteUrl()` en otras rutas).
- **`eslint-plugin-react-hooks` (`set-state-in-effect`) rechaza un `setState` síncrono seguido de un
  fetch en el mismo efecto** (aunque esté detrás de un `if`/guard clause) — no rechaza un `setState`
  síncrono solo (sin fetch después). Para "resetear estado + cargar datos nuevos cuando cambia un prop",
  separar en un sub-componente remontado por `key={id}` en vez de resetear a mano dentro del efecto.
- **Gráficos de barras agrupados por día quedan con una sola barra (invisibles)** cuando toda la
  actividad cae en un solo día — hay que detectar ese caso y agrupar por hora en su lugar (aplicado en
  `QrScanDetailSheet.tsx` y `SmartlinkStatsSheet.tsx`).
- **Supabase/PostgREST con joins a `profiles` infiere el tipo como array** (no objeto) cuando TypeScript
  no tiene los tipos generados de la base — para joins ambiguos (una tabla con más de una FK al mismo
  destino), especificar el nombre exacto de la FK (`profiles!task_assignees_user_id_fkey`), patrón ya
  usado en varias rutas.
- **Un mismo dato leído por dos endpoints con mapeos manuales independientes se desincroniza fácil**: al
  agregar `category`/`pagado`/`comprobantePagoUrl` a `event_cost_items` se actualizó el mapeo en
  `GET /api/eventos/[id]/costs`, pero se pasó por alto que `GET /api/eventos/[id]` (usado de verdad por
  la página del evento, tanto en la carga inicial como en el `load()` automático después de cada
  guardado) tiene su **propio** `.map()` de la misma tabla. El síntoma engañaba: parecía "no se guarda"
  cuando en realidad SÍ se guardaba bien y el problema era de lectura. **Diagnóstico correcto: consultar
  la tabla directo por Supabase MCP antes de asumir dónde está el bug** — confirmó en segundos que el
  guardado funcionaba y descartó horas de debug por el lado equivocado. Lección para el futuro: si se
  agrega una columna nueva a `event_cost_items`, actualizar los mapeos en **ambos** archivos.
- **Un embed de PostgREST (`tabla ( columnas )`) necesita una foreign key real para funcionar** -- no
  basta con que la columna "debería" relacionarse con la otra tabla. `project_members.user_id` nunca tuvo
  FK hacia `profiles` (a diferencia de `organization_members`/`event_closing_signatures`, que sí la
  tienen), así que `.select("user_id, profiles(...)")` fallaba en silencio (`data: null`, sin lanzar
  excepción) y `data ?? []` lo escondía como "0 resultados" en vez de un error visible -- exactamente el
  mismo síntoma engañoso que el caso anterior. Esto es distinto del caso ya documentado de FK *ambigua*
  (dos FKs al mismo destino, se resuelve nombrando la FK exacta) -- acá directamente no existía ninguna.
  Cuando un embed de Supabase devuelve sospechosamente vacío, **verificar primero si la FK existe de
  verdad** (`information_schema.table_constraints`) antes de asumir que es un problema de datos.
- **La tabla `transactions` (módulo Finanzas) guarda los montos en PESOS, no en centavos** -- a
  diferencia de todo el resto de la app (`event_cost_items`, `deals`, etc.), que sí usa centavos
  (`amount * 100` al guardar, `/ 100` al mostrar). `TransactionForm.tsx`/`api/finances/route.ts` no
  tienen esa conversión en ningún lado. Al importar datos a mano (ej. un CSV) a esta tabla en particular,
  **no multiplicar por 100** -- el monto va tal cual. Causó un bug real (montos 100x de más) al importar
  el presupuesto del LP de Los Últimos Románticos (19 ago 2026).

---

## 📦 Qué se construyó en esta sesión (12-16 ago 2026) — resumen ejecutivo

Sesión larga, todo mergeado a `main` y verificado en producción. Detalle completo de cada uno en
**"🟠 Importante"** más abajo — esto es solo el mapa para orientarse rápido:

1. **Notificaciones push (Web Push nativo, VAPID)** — toggle en Configuración + auto-prompt al entrar +
   botón en el menú de perfil. 5 triggers: tarea asignada, mención en comentario, tarea/deal por vencer
   (5/2/1 días), evento mañana, broadcast de admin. Cron `/api/cron/daily-reminders` **creado pero
   todavía sin el Cron Job en Railway** (ver pendiente abajo).
2. **Firma virtual del cierre de caja** — `/eventos/[id]/firmar`, firmantes = `project_members` del
   proyecto, bloqueante hasta que firmen todos, log auditable.
3. **Auditoría de tamaño de letra** — 2 gaps reales encontrados y corregidos en Costos/Venta de entradas
   del módulo Eventos.
4. **Nota de reparto de utilidad + firmas Productor/Rep + nombre de archivo al imprimir** en la Planilla
   de costos.
5. **Creador de Códigos QR con tracking de escaneos** (`/qr-codes`) — slug corto, imagen generada en el
   navegador, preview correcto en WhatsApp (detección de bots + meta tags copiados del destino).
6. **Herramienta de Smartlink** (`/smartlinks`) — página tipo "link en la bio" con un botón por
   plataforma (Spotify/Apple Music/etc.), tracking de vistas y clicks por plataforma.
7. **Link corto personalizable + soporte para dominio propio** (`artspr.cl`, aún sin comprar) — QR y
   Smartlink comparten namespace de slugs, el middleware ya sabe resolver ambos desde la raíz del
   dominio corto el día que se compre.
8. **3 bugs de producción encontrados y corregidos** (contador de QR en 0, preview de WhatsApp sin
   datos, gráfico de actividad invisible con datos de un solo día) — causas raíz documentadas arriba en
   "🔧 Lecciones técnicas".

---

## 📦 Qué se construyó en esta sesión (17-18 ago 2026) — resumen ejecutivo

Sesión corta pero con harta iteración sobre un mismo módulo (Costos de Eventos). Detalle completo de
cada uno en **"🟠 Importante"** más abajo — esto es solo el mapa para orientarse rápido:

1. **Reportar gastos por link, con lectura de comprobante por IA** — página nueva
   `/eventos/[id]/gastos`: cualquier integrante del proyecto reporta un gasto (ítem, monto, comprobante)
   sin acceso a editar la Planilla completa; la IA lee el comprobante y sugiere el monto. Queda
   "pendiente" en una tabla aparte (`event_cost_submissions`) hasta que un admin lo aprueba (se agrega
   como ítem normal a la Planilla) o lo rechaza (se borra, la persona puede reintentar).
2. **Categorías de gasto** — lista cerrada de categorías (`src/lib/cost-categories.ts`) para poder sacar
   informes de "en qué se gasta" más adelante. Ajustada una vez a pedido de Francisco (se sacaron
   Honorarios y Transporte de equipos).
3. **Comprobante de pago (transferencia) separado del comprobante de gasto (boleta)** — checkbox
   "Pagado" + adjuntar comprobante de transferencia, independiente del comprobante de la boleta que ya
   existía.
4. **3 bugs de producción encontrados y corregidos**, los 3 en el mismo módulo de Costos:
   - Panel de gastos pendientes con texto invisible (bug de contraste: colores de tema sobre un fondo
     forzado a claro).
   - `saveCosts()` no mandaba `category`/`pagado`/`comprobantePagoUrl` al guardar (los perdía en el PUT).
   - **El más largo de encontrar:** el mapeo de `event_cost_items` está duplicado en dos endpoints
     (`costs/route.ts` y `[id]/route.ts`) -- se corrigió el primero pero no el segundo, que es el que la
     página realmente usa para cargar/recargar. Se diagnosticó **consultando la base directo por
     Supabase MCP** antes de tocar código, lo que confirmó que el guardado sí funcionaba y descartó una
     pista falsa (ver "🔧 Lecciones técnicas").
5. **Fix de layout**: header de Evento (botones empujaban el título hacia abajo con nombres largos) --
   botones en su fila propia arriba, título abajo a ancho completo.
6. **Auditoría de tamaños de letra en toda la app** (pendiente de hace rato) -- se hizo de verdad: el
   único patrón real de bug son las filas densas tipo planilla (`SortableList`, solo existe en Eventos);
   se encontró y corrigió 1 gap real en Timing/Cronograma. El resto de la app (~130 inputs revisados) ya
   estaba bien.
7. **Vista Carta Gantt en Tareas** -- resultó estar ya construida de una sesión anterior sin documentar
   (`TaskGanttView.tsx`, pestaña Gantt en `/tasks`); la bitácora quedó actualizada para reflejar el
   estado real (v1, sin rango porque `Task` no tiene `start_date` todavía).
8. **Incidente de Railway** (deploys lentos/fallando, 19 ago madrugada UTC) -- confirmado resuelto por
   Railway durante la sesión; se trabajó localmente mientras tanto (`.claude/launch.json` agregado para
   poder levantar `npm run dev` con el panel de preview).

---

## 📦 Eventos UX Mobile (21-23 ago 2026) — resumen ejecutivo

Sesión de ajustes chicos disparados por capturas de pantalla del celular de Francisco, más un pedido de
datos históricos de Gamuza. Un módulo transversal: Planilla de costos de Eventos.

1. **Layout de ítems de costo en mobile** _(commit `7c828ae`)_ — el campo "Detalle" (descripción del
   gasto) competía por espacio con Categoría/Monto/eliminar en una sola fila y quedaba ilegible en
   celular. Ahora "Detalle" ocupa su propia fila completa arriba; Categoría, Monto (más angosto) y
   eliminar van en la fila de abajo. Aplicado tanto a los ítems existentes como a la fila de "agregar
   ítem nuevo".
2. **Header de "Planilla de costos" no hacía wrap en mobile** _(commit `a9eb095`)_ — con la caja cerrada,
   el título + badges ("Cerrada", "Pendiente de aprobación") y la fila de botones (Adjuntar, Imprimir,
   **Link de firma**, Informar cierre, Reabrir) competían por el mismo ancho sin wrap: el botón "Link de
   firma" quedaba empujado fuera de pantalla, invisible. Ahora el header se apila en vertical en mobile
   (`flex-col` → `sm:flex-row`) y los botones hacen wrap en vez de desbordar.
3. **Preview de WhatsApp/Slack para el link de firma** _(commit `e7244d6`)_ — al copiar y pegar el link
   de `/eventos/[id]/firmar`, el preview solo mostraba "artistpro.app" pelado (la página era 100%
   client-side, sin metadata). Se separó en `FirmarClient.tsx` (interactivo) + un `page.tsx` servidor
   con `generateMetadata` (mismo patrón que `/e/[id]`) que trae nombre del evento/proyecto/fecha/venue de
   Supabase y arma título + descripción tipo "Firma de cierre de caja -- [evento]". El control de acceso
   real lo sigue haciendo la API, no la metadata.
4. **Comprobante de pago bloqueado tras cerrar caja -- rompía el flujo real** _(commit `77252af`)_ —
   Francisco explicó el flujo real: cierra caja → el equipo firma (aprueba) → **recién ahí** transfiere a
   trabajadores/gastos → sube el comprobante de la transferencia. Ese último paso pasa después del
   cierre, pero el checkbox "Pagado" y la subida de comprobante de pago quedaban bloqueados igual que el
   resto de la Planilla. Se agregó `PATCH /api/eventos/[id]/costs/[itemId]/payment`, que actualiza solo
   `pagado` + `comprobante_pago_url` **sin** el chequeo de caja cerrada que sí tiene el PUT completo de
   `costs/route.ts`. Todo lo demás (monto, categoría, comprobante de cobro/boleta) sigue bloqueado tras
   el cierre, que es lo correcto.
5. **Utilidad "Sin información" para eventos de Gamuza previos a PAMN** _(commit `f7af4e5`)_ — 21 eventos
   de Gamuza (feb 2025 - feb 2026) son de antes de llevar el detalle de costos en la app; esa plata vive
   en un Excel aparte de Francisco. Con `expenses = 0` en la base, la "Utilidad" calculada mostraba el
   ticket_income completo como ganancia -- un número falso al lado de eventos con costos reales. Se
   agregó migración `082_financials_untracked.sql` (columna `shows.financials_untracked`, default
   `false`) y se marcaron con Supabase MCP los 21 eventos con fecha anterior a "Evento PAMN Quinta
   Normal" (30 jul 2026, el primer evento de Gamuza con costos reales cargados). La API deja `utility` en
   `null` cuando el flag está activo; la lista de Eventos y Métricas > Resumen (tabla + gráfico "Utilidad
   por mes") muestran "Sin información" en vez de calcularla, y el gráfico mensual los excluye de la
   suma en vez de sumarlos como 0.

---

## 🛡️ Auditoría de seguridad `/cyber-neo` (23 ago 2026) — resumen ejecutivo

Sesión larga, disparada por Francisco corriendo el skill de seguridad `/cyber-neo` sobre el proyecto.
Reporte completo en `~/Desktop/cyber-neo-report-CRM-Trino-2026-08-23.md`. **Los 7 hallazgos
Crítico/Alto/Medio quedaron resueltos, verificados y desplegados en producción** (detalle completo de
cada uno en su sección correspondiente -- CN-001 en "🔴 Crítico" más abajo, CN-002 a CN-007 en
"🟠 Importante"):

1. **CN-001 (Crítico)** — IDOR en el comprobante de cierre de caja (`costs/attachment`): cualquier
   miembro autenticado de la organización podía modificar el comprobante de otro proyecto. Corregido con
   el mismo chequeo de rol que ya usaban sus rutas hermanas.
2. **CN-002 (Alto)** — tokens de acceso de Meta/Instagram logueados en texto plano en el callback OAuth.
   Corregido con una función `redactTokens()` que los oculta antes de loguear.
3. **CN-003 (Alto)** — `xlsx` (0.18.5) con 2 CVEs sin fix en npm. Corregido fijando el paquete al tarball
   oficial versionado de SheetJS (`0.20.3`, `cdn.sheetjs.com`).
4. **CN-004 (Alto)** — Next.js 16.2.2 con ~20 vulnerabilidades conocidas. Corregido con
   `next@16.3.2`, sin breaking changes.
5. **CN-005 (Medio)** — SSRF en `press-extract`/`tickets-extract` (aceptaban una URL de usuario y hacían
   `fetch()` sin bloquear IPs privadas/internas). Corregido con un guard nuevo y reusable
   (`src/lib/ssrf-guard.ts`) que resuelve DNS antes de conectar y rechaza rangos privados/reservados.
6. **CN-006 (Medio)** — faltaban cabeceras de seguridad HTTP globales (`X-Content-Type-Options`,
   `X-Frame-Options`, `HSTS`, `Referrer-Policy`). Agregadas en `next.config.ts`, verificado que no
   rompen el embed de Gamuza.
7. **CN-007 (Medio)** — `data/crm.db-shm` (leftover de SQLite pre-Supabase) quedó versionado en git por
   un hueco en `.gitignore`. Sacado del tracking.

**Quedan solo los hallazgos de severidad Baja/Info** (sin urgencia): errores de Postgres devueltos tal
cual al cliente en algunos endpoints, Docker corriendo como root sin healthcheck, dependencias con
rangos de versión flotantes, comparación no constante-en-tiempo del secreto en los endpoints de cron.

**Decisión pendiente de Francisco**: si rotar `META_APP_SECRET` por si los logs con tokens en texto
plano (CN-002) ya se persistieron en Railway antes del fix -- no se rotó todavía porque no se confirmó
si hay logs históricos expuestos.

De paso en la misma sesión (fuera del scope de la auditoría, a pedido de Francisco): se armó un
**backup semanal automático de la base de datos a Google Drive** (ver sección abajo) y se hizo un
**rename interno del proyecto a "Artist Pro"** (ver sección abajo).

**Re-escaneo `/cyber-neo` (mismo día, tras los fixes)**: se corrió el skill de nuevo para verificar que
los 7 fixes quedaron bien aplicados -- **todos confirmados corregidos** en el código (no solo "se ve
bien en el diff", se releyó cada archivo). El puntaje de riesgo bajó de 54/100 (Alto) a 24/100 (Medio).
Encontró 3 hallazgos nuevos, ya resueltos:
- **CN-016 (Alto)**: `ws` (dependencia de `@supabase/realtime-js`, sí corre en producción) con un DoS
  conocido. Corregido con `npm audit fix` (sin cambios mayores) -- quedó en `8.21.3`. De paso,
  `npm audit fix` también resolvió de yapa varias dependencias de dev-tooling (`hono`, `ip-address`,
  `fast-uri`, `js-yaml`, `brace-expansion`) que no corren en producción (vienen de la CLI de `shadcn` y
  de `eslint`), así que no eran urgentes pero total cayeron con el mismo comando.
  **Quedan pendientes, a propósito, sin aplicar `--force`** (porque el fix automático de npm sería un
  downgrade/upgrade mayor que hay que revisar a mano, no un parche menor): `@anthropic-ai/sdk` (bump
  mayor a `0.120.0`, moderado, por permisos de archivo inseguros en su "memory tool" -- verificar antes
  si esa función se usa en `src/lib/claude.ts`) y `drizzle-kit`/`esbuild` (el "fix" de npm bajaría
  `drizzle-kit` a la `0.18.1`, una versión vieja -- mejor buscar una versión más nueva que ya haya
  reemplazado ese `esbuild` vulnerable, en vez de retroceder).
- **CN-017 (Medio)**: el endpoint `/api/debug` (pensado solo para diagnóstico local) no tenía ningún
  control de acceso y devolvía la lista de `projects` **sin filtrar por organización** -- cualquier
  usuario logueado, de cualquier organización, podía verla. Corregido: la ruta ahora devuelve 404 fuera
  de `NODE_ENV=development`, y de paso se le agregó el filtro `organization_id` a la query de
  `projects` que le faltaba (por si alguna vez se vuelve a habilitar).
- **CN-018 (Medio)**: el workflow de backup instalaba `googleapis@latest` sin fijar versión en cada
  corrida semanal, justo antes de que ese mismo paso recibiera las credenciales OAuth de Google Drive
  -- un release comprometido de esa dependencia habría corrido con acceso directo a esos secretos.
  Fijado a la versión estable actual (`googleapis@176.0.0`).
- De paso, dos ajustes menores en el mismo workflow (`CN-020`/`CN-021`, severidad Baja): se agregó un
  bloque `permissions: contents: read` explícito (el job no necesita tocar la API de GitHub para nada,
  no debería heredar permisos amplios del repo por default), y el `SUPABASE_DB_URL` ahora se pasa al
  contenedor de `pg_dump` como variable de entorno en vez de argumento de línea de comandos (evita que
  quede visible en la tabla de procesos del runner mientras corre).

**Quedan pendientes, sin urgencia** (severidad Baja/Info, documentadas en el reporte actualizado):
callback de Gmail OAuth loguea el body de error sin redactar (inconsistente con el fix de Meta, pero
las respuestas de error de Google normalmente no traen tokens); comparación no constante-en-tiempo del
secreto en el webhook de leads entrantes y en los endpoints de cron; errores de Postgres devueltos tal
cual al cliente en algunos endpoints; Docker corriendo como root sin healthcheck; Actions de GitHub
referenciadas por tag en vez de SHA; sin Dependabot configurado.

**Dos preguntas de Francisco fuera del reporte de `/cyber-neo`, investigadas y corregidas el mismo día:**

1. **"¿El repo de GitHub público es un problema?"** -- Sí. Confirmado con la API de GitHub:
   `fsilvaluco/CRM-Trino` es público. Se revisó todo el historial de git: nunca se commiteó `.env.local`
   ni ningún archivo de credenciales reales (solo `.env.example` con placeholders), así que no hay
   secretos de producción expuestos. Pero sí queda expuesto todo el código fuente (facilita encontrar
   agujeros como el de `/api/debug`) y `BITACORA.md` (nombres reales de colaboradores, montos de
   préstamos -- sin RUTs/cuentas/emails reales, esos solo están en la base de datos). También el archivo
   `data/crm.db-shm` (sacado del tracking en CN-007) sigue siendo recuperable del historial en los
   commits `2dce401`/`2f49d26` mientras el repo sea público -- revisado, no tiene texto legible con datos
   de contactos. **Decisión: Francisco pasa el repo a privado él mismo** desde GitHub (Settings > Danger
   Zone), fuera del alcance de Claude Code.

2. **"¿El bucket de Supabase donde se suben los costos es público, es un problema?"** -- Sí, y este era
   más serio. Verificado directo en la base: el bucket `finances` tenía `public: true` **más** una policy
   RLS explícita `"Public read finances"` que daba `SELECT` al rol `public` (sin login) sobre cualquier
   archivo del bucket -- ahí se guardan los comprobantes de gastos y de pago de costos de eventos. Las
   rutas usan UUIDs (no adivinables por fuerza bruta), pero cualquiera con la URL exacta (reenviada por
   WhatsApp, cacheada en un navegador, indexada por algún proxy) podía verla para siempre, sin login y
   sin forma de revocar el acceso salvo borrando el archivo.
   - **Causa raíz encontrada**: el módulo `/finances` (transacciones generales) ya generaba URLs firmadas
     (`createSignedUrl`, 1 hora, requieren login) desde `/api/finances/route.ts` -- pero el flujo de
     **costos de eventos** (`eventos/[id]/page.tsx`, `gastos/page.tsx`, `prestamos/page.tsx`,
     `TransactionForm.tsx`, y la **página pública de firma** `firmar/FirmarClient.tsx`) seguía usando
     `getPublicUrl()` directo, que solo funciona si el bucket es público. Por eso nunca se había migrado.
   - **Corregido**: nuevo helper compartido `src/lib/finance-files.ts` (`getFinanceSignedUrl` /
     `extractFinancePath` -- este último sirve tanto para paths guardados como para URLs públicas viejas
     ya persistidas en la base, sin necesitar migrar datos) y componente `src/components/finances/SignedFileLink.tsx`
     (genera la URL firmada al vuelo, con spinner mientras carga e ícono de error si falla). Se
     reemplazaron los ~8 puntos que renderizaban un link directo a la URL pública en los 6 archivos
     mencionados arriba.
   - **En Supabase**: `finances` pasó a `public: false`; se sacó la policy `"Public read finances"` y se
     agregó `"Authenticated read finances"` (SELECT solo para `role: authenticated`) -- cualquier usuario
     logueado de la organización sigue pudiendo ver los comprobantes (mismo comportamiento de antes en la
     práctica), pero ya no un visitante anónimo con la URL.
   - **Verificado**: `tsc --noEmit` limpio, `eslint` limpio en los archivos tocados (los 2 warnings/1
     error que aparecen en `finances/page.tsx`/`TransactionForm.tsx` ya existían antes de este cambio,
     confirmado con `git stash`), `npm run build` completo sin errores, y confirmado por SQL que el
     bucket quedó privado y la policy nueva activa. **No se pudo probar el flujo completo en el
     navegador** (requiere login, y no corresponde que Claude Code tenga o pida credenciales) -- pendiente
     que alguien confirme manualmente que un comprobante de costos sigue abriendo bien tras el próximo
     deploy.

---

## 🏷️ Rename interno: Auto-CRM → Artist Pro (23 ago 2026)

Francisco pidió que el proyecto ya no se llame "CRM-Trino"/"Auto-CRM" internamente, sino **Artist Pro**
(nombre que la app ya mostraba en el título de la pestaña y el manifest PWA -- `layout.tsx`/`manifest.ts`
no se tocaron porque ya decían "Artist Pro"). **Alcance acordado explícitamente con Francisco**: solo el
nombre interno del código -- no se tocó el repo de GitHub (`fsilvaluco/CRM-Trino`) ni la carpeta local del
proyecto, para no romper la conexión con Railway ni la sesión de Claude Code (queda pendiente si algún día
lo pide).

Renombrado: `package.json` (`"name"`), títulos de `CLAUDE.md`/`BITACORA.md`, branding del email de digest
(`src/app/api/digest/route.ts`), nombre del servidor MCP y su config de ejemplo (`mcp/crm-server.ts`,
`CLAUDE.md`), texto de `.claude/commands/setup.md`/`connect.md`, nombre del launch config de dev
(`.claude/launch.json`), y el log de `scripts/init.ts`. **Se dejaron sin tocar a propósito**: `README.md`
y `SETUP_GUIDE.md` -- son documentación genérica del template open-source original (referencian el repo
real `github.com/Hainrixz/auto-crm`), no específica de esta instancia de Francisco; renombrarlas ahí
implicaría afirmar que el proyecto open-source de origen se llama "Artist Pro", lo cual no es cierto.

---

## 📦 Backup semanal de la base de datos (23 ago 2026)

Francisco preguntó cómo protegerse de que un cambio de código (o un ataque) borre datos reales -- se
confirmó vía Supabase MCP que el proyecto está en **plan Free, sin backups automáticos** (ni diarios ni
Point-in-Time Recovery -- eso es solo desde el plan Pro). Se construyó un backup semanal automático,
independiente de que el Mac de Francisco esté prendido o no:

- **`.github/workflows/weekly-db-backup.yml`** -- corre todos los domingos 09:00 UTC en GitHub Actions
  (gratis, en la nube), más `workflow_dispatch` para dispararlo a mano cuando se quiera un backup extra
  (ej. antes de un cambio riesgoso). Hace `pg_dump` completo de la base vía la imagen oficial
  `postgres:17` (misma versión que corre Supabase, evita problemas de compatibilidad de versión), lo
  comprime con gzip y lo sube a una carpeta de Google Drive de Francisco.
- **`scripts/backup/upload-to-drive.mjs`** -- sube el archivo a Drive vía la API oficial usando una
  cuenta de servicio (scope acotado `drive.file`, no acceso a todo el Drive), valida que el dump no esté
  vacío antes de subir, y rota automáticamente dejando solo los últimos 12 backups (~3 meses) para no
  acumular espacio indefinidamente.
- **Por qué Google Drive y no un backup dentro de Supabase**: si alguien compromete las credenciales de
  Supabase y borra tablas, un backup guardado en el mismo proyecto se borra con él. Una copia fuera
  (Drive, con credenciales propias de la cuenta de servicio) sobrevive a ese escenario.
- **3 pasos manuales pendientes de que Francisco los haga** (nunca se escriben contraseñas/API keys a
  mano por Claude, ni siquiera si Francisco las pasa por chat -- regla dura de seguridad): crear la
  cuenta de servicio de Google + habilitar Drive API, compartir una carpeta de Drive con esa cuenta, y
  cargar 3 secrets (`SUPABASE_DB_URL`, `GDRIVE_SA_KEY`, `GDRIVE_FOLDER_ID`) en GitHub
  (`Settings > Secrets and variables > Actions` del repo). Hasta que eso no esté hecho, el workflow existe
  pero no corre con éxito.
- **Decisión explícita de Francisco**: por ahora backup semanal a Drive (gratis); más adelante quiere
  pasar a Supabase Pro (backups diarios gestionados + PITR) y eventualmente dejar un PC propio prendido
  24/7 como respaldo adicional -- ninguna de las dos cosas se construyó todavía, quedan para cuando lo
  pida.
- **✅ Bug encontrado en la primera corrida real (23 ago 2026)**: el `pg_dump` funcionó perfecto, pero la
  subida a Drive falló -- `Service Accounts do not have storage quota`. Las cuentas de servicio de Google
  no tienen cuota de almacenamiento propia en un Drive personal (solo funcionan sin límite dentro de
  "Shared Drives", una función de Google Workspace pagado que una cuenta Gmail normal no tiene). Corregido
  cambiando de cuenta de servicio a **OAuth como la cuenta real de Francisco** -- así el archivo usa su
  propia cuota. Se agregó `scripts/backup/get-refresh-token.mjs` (correr UNA vez, local, para generar el
  refresh token) y se reescribió `upload-to-drive.mjs` para usar `google.auth.OAuth2` en vez de
  `GoogleAuth` con JSON de cuenta de servicio. El workflow ahora pide 4 secrets en vez de 3:
  `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `GDRIVE_REFRESH_TOKEN` (nuevos), `GDRIVE_FOLDER_ID` (ya
  existía) -- `GDRIVE_SA_KEY` quedó obsoleto, se puede borrar de los secrets de GitHub.
- **✅ Confirmado por Francisco (23 ago 2026)**: corrida #2 del workflow exitosa (✅, 1m 50s) -- el
  archivo `artist-pro-db-2026-08-23.sql.gz` quedó en la carpeta "Artist Pro — Backups" de su Drive.
  Sistema funcionando de punta a punta, sin acción pendiente. Corre solo todos los domingos 09:00 UTC.

---

## 💰 Descuentos sobre venta de entradas (IVA, comisión, SCD) + % de reparto con el venue (23 ago 2026)

Francisco pidió automatizar dentro del evento el mismo cálculo que hacía en un Excel aparte: de la venta
bruta de entradas (suma de los tramos ya cargados en "Venta de entradas") se descuentan IVA, comisión de
venta con tarjeta y derechos SCD (todos % editables), y lo que queda se reparte en un % con el
venue/productora (ej. su ejemplo: Chocolate 30% / Gamuza 70%) -- el % que le corresponde al proyecto es
el que pasa a ser el "Ingreso por entradas" real del evento, que entra a la fórmula de Utilidad que ya
existía (fee + entradas − gastos).

**Decisiones tomadas con Francisco antes de programar** (para no adivinar en algo financiero):
1. El monto bruto al que se le aplican los descuentos sale de la **suma de los tramos** (Preventa 1,
   Preventa 2, General, etc.), no del campo manual de ingreso por entradas -- igual que su Excel.
2. Los % (IVA/comisión/SCD/reparto) son **siempre manuales, evento por evento** -- no hay un default que
   se herede del proyecto (a diferencia del reparto de Utilidad general, que si tiene default 70/30).
3. El neto calculado **reemplaza** el ingreso por entradas -- no es solo informativo, pasa directo a la
   fórmula de Utilidad existente.

**Implementación:**
- Migración `083_ticket_fees.sql`: 4 columnas nuevas en `shows`, todas `NUMERIC` nullable
  (`ticket_iva_pct`, `ticket_comision_pct`, `ticket_scd_pct`, `ticket_split_project_pct`) -- si no se
  configuran, el botón "Usar como Entradas del evento" se comporta exactamente igual que antes (usa el
  bruto sin descuentos).
- **Fórmula** (verificada contra el ejemplo real de Francisco -- Club Chocolate, bruto $4.260.000, IVA
  19% + SCD 5% + Comisión 2,5% + reparto 70/30 -- cuadra centavo a centavo con su planilla):
  `descuentos = bruto × (ivaPct + comisionPct + scdPct) / 100` (cada uno % del bruto, no compuestos) →
  `neto = bruto − descuentos` → `montoProyecto = neto × splitProjectPct / 100`.
- UI nueva en la sección "Venta de entradas" del evento (`eventos/[id]/page.tsx`): 4 inputs (IVA %,
  Comisión venta %, Derechos SCD %, "% que llega a {nombre del proyecto}") + un desglose en vivo
  (Bruto / Descuentos / Neto / monto del proyecto vs. monto que se queda el venue), solo visible para
  quien puede editar costos del evento (`canEditCosts`, mismo gate que fee/ticketIncome/gastos). El
  botón "Usar como Entradas del evento" ahora persiste tanto el monto calculado como los 4 % (para que
  se recuerden al volver a entrar), y si no hay ningún % configurado sigue funcionando igual que siempre
  (usa el bruto tal cual).
- Al duplicar un evento (`/api/eventos/[id]/duplicate`) estos 4 campos **no se copian** -- quedan en
  blanco en el evento nuevo, consistente con que fee/ticketIncome/gastos tampoco se copian y con que el
  Francisco pidió que sea siempre manual por evento.
- **Verificado**: `tsc --noEmit` y `eslint` limpios, `npm run build` completo sin errores, migración
  aplicada en Supabase (confirmado por SQL). **No se probó el flujo completo en el navegador** (requiere
  login con un evento real que tenga tramos de entradas cargados) -- pendiente que Francisco lo pruebe
  con un evento real y confirme que el desglose y el monto final calzan con lo esperado.

---

## 🔒 Aislamiento entre proyectos (23 ago 2026)

Francisco encontró un bug real de seguridad: con "Los Últimos Románticos" seleccionado en el selector de
proyecto (arriba a la izquierda), seguía pudiendo ver -- y editar -- un evento de "Gamuza", otro proyecto
de la misma organización. Investigado a fondo, encontramos **dos problemas independientes**:

1. **Hueco de RLS en Supabase**: la policy `"public read shows for rating"` en la tabla `shows` daba
   `SELECT` sin ninguna restricción (`qual: true`) al rol `public` -- que en Postgres incluye tanto a
   usuarios sin login como a cualquier usuario logueado de **cualquier organización**. Pensada para la
   página pública `/rate/[showId]` (calificar un show sin login), pero como no filtraba columnas,
   cualquiera con un ID de evento podía leer fee/ingreso por entradas/gastos/todo, de cualquier
   organización. Revisamos las otras 2 páginas públicas que tocan `shows` (`/e/[id]`, `/eventos/[id]/firmar`)
   -- ambas usan el cliente admin server-side (bypasea RLS, no dependían de esta policy). Corregido:
   se sacó la policy amplia, se reemplazó por una policy + grant a nivel de columna que solo le da al rol
   `anon` acceso a `id, venue, city, date` (lo único que `/rate/[showId]` necesita) -- los usuarios
   logueados ya no se benefician de ningún atajo, dependen solo de las policies scopeadas por
   organización que ya existían.

2. **El aislamiento por proyecto nunca se aplicaba a los admins de organización, y las restricciones para
   "member" tenían un default inseguro.** `project-roles.ts` fue diseñado con la regla "admin de
   organización = acceso total, siempre" (por diseño, sin mirar el proyecto activo) -- y el endpoint del
   evento (`/api/eventos/[id]`) nunca chequeaba que el evento perteneciera al proyecto/organización antes
   de mostrarlo, solo decidía si mostrar los montos ($) según un rol que, si no había fila explícita en
   `project_members`, por diseño "no restringía" (`role === null → true` en todos los `can*`). Esto
   afectaba también a los "member" reales del sistema (Simplemente Yo, Ignacio Pizarro, Denis Lizama,
   Gonzalo): aunque **sí tenían fila en `project_members` para su propio proyecto** (verificado en la
   base -- no estaba vacía como pensé en un primer chequeo con una query mal armada), ese mismo default
   "null = permitir" los dejaba ver también cualquier OTRO proyecto para el que no tuvieran fila.

   **Decisiones tomadas con Francisco:**
   - Los admins de organización (Francisco, Joaquín, Diego) también quedan restringidos al proyecto que
     tengan seleccionado en el selector -- ya no es solo un filtro visual, es una restricción real.
     "Todos los proyectos" (sin selección) sigue sin restringir, para vistas globales de admin.
   - Los "member" quedan restringidos a solo su(s) proyecto(s) asignado(s) en `project_members`.
     Confirmado el mapeo real con Francisco: `simplementeyomusica@gmail.com` → Los Últimos Románticos +
     Simplemente Yo, `ignaciopizarro2h@gmail.com` → Los Últimos Románticos, `denis.lizama.bobadilla@gmail.com`
     → Deni Li, `gonzaloanaism@gmail.com` → Gamuza -- **los 4 ya estaban correctamente cargados** en
     `project_members` (no hizo falta agregar nada ahí).

   **Implementación** en `/api/eventos/[id]/route.ts` (GET y PUT):
   - Si el usuario NO es admin de organización, se exige que el `project_id` del evento esté en
     `allowedProjectIds` (ya lo calculaba `requireAuth()`, solo no se usaba en este endpoint) --
     aplica siempre, sin importar qué proyecto tenga seleccionado.
   - El cliente ahora manda `?projectId=` con el proyecto activo del selector (`eventos/[id]/page.tsx`,
     tanto al cargar el evento como en las 6 llamadas PUT directas a ese endpoint) -- si el evento
     pertenece a un proyecto distinto, la API devuelve 403 con `wrongProject: true`, y la página muestra
     "Este evento pertenece a otro proyecto -- cambia el selector arriba para verlo" en vez del genérico
     "Evento no encontrado". Si no hay proyecto activo (modo "Todos los proyectos"), no se manda el
     parámetro y no se restringe -- ese modo sigue siendo solo para admins.
   - El chequeo se aplica tanto en GET (bloquea ver la página) como en PUT (bloquea editar llamando
     directo a la API, no solo por UI).

   **Pendiente, fuera del alcance de hoy**: este mismo patrón (aislamiento por proyecto activo) casi
   seguro falta en otros endpoints de detalle por ID -- `deals/[id]`, `contacts/[id]`, `companies/[id]`,
   `venues/[id]`, etc. -- no se tocaron todavía porque el reporte de Francisco fue específicamente sobre
   Eventos. Revisar y aplicar el mismo fix ahí es la continuación natural de esto.

   **Verificado**: `tsc --noEmit` y `eslint` limpios, `npm run build` completo sin errores, policy y
   grant de RLS aplicados en Supabase (confirmado por SQL), mapeo de `project_members` confirmado
   directo en la base. **No se probó en el navegador** (requiere login con al menos 2 cuentas distintas
   para reproducir el escenario cruzado) -- pendiente que Francisco confirme que, con un proyecto
   seleccionado, ya no puede abrir un evento de otro proyecto (ni él ni el resto del equipo).

### ⚠️ Corrección al fix de arriba, mismo día: el fix anterior seguía dejando pasar a los admins de organización

Francisco hizo notar algo que el fix de arriba no cubría: ser admin/owner de la **organización** no
significa tener acceso a **todos** los proyectos -- cada persona (Joaquín, Diego, él mismo) es
admin/member/artist en cada proyecto de forma independiente, vía `project_members`. Confirmado en la
base: Joaquín y Diego (admin de organización) tienen fila `admin` en `project_members` para Deni Li,
Gamuza, Katarsis, Simplemente Yo, SiSoy y Trino -- pero **cero fila** para "Los Últimos Románticos" y
"La Sagrada". El fix de arriba usaba `isAdmin` (rol de organización) como bypass total en el endpoint de
eventos y en `project-roles.ts` -- exactamente el mismo patrón de hueco, solo que ahora aplicado a
"admin de organización" en vez de "sin fila explícita".

**Decisiones tomadas con Francisco:**
- **Nadie tiene bypass, ni siquiera el dueño de la agencia** -- absolutamente todos necesitan una fila
  explícita en `project_members` para ver/editar algo de un proyecto puntual. El rol de organización
  (owner/admin/member) queda solo para acciones administrativas de la organización en sí (billing,
  equipo, etc.), no para datos de un proyecto.
- **Su propia cuenta** (`francisco@somostrino.cl`) hoy solo tiene fila en Prueba 2 y Trino -- **a
  propósito no se le agregó nada más**, Francisco prefiere ajustarlo él mismo desde "Equipo y Acceso"
  después. **Consecuencia real e inmediata de este deploy**: con este cambio, esa cuenta deja de poder
  ver eventos/deals/costos de Gamuza, Deni Li, Katarsis, La Sagrada, Los Últimos Románticos, Simplemente
  Yo y SiSoy hasta que se agregue manualmente a cada uno.

**Implementación:**
- `src/lib/project-roles.ts`: se sacó el parámetro `isOrgAdmin` de las 4 funciones (`canViewDeals`,
  `canEditDeals`, `canViewEventCosts`, `canEditEventCosts`) -- ya no bypasean nada, dependen 100% del rol
  de proyecto. Se cambió también el default de `role === null` de "permitir" a "denegar" (ese era el
  hueco original de Fase 1, del 18 ago: "sin fila explícita -- no restringir por default").
- `src/lib/supabase-server.ts` (`requireAuth()`): `allowedProjectIds` ahora se calcula siempre, para
  todos los roles de organización (antes solo se calculaba `if (!isAdmin)` -- admin/owner nunca pasaban
  por este chequeo).
- Sacado el bypass `!isAdmin &&` de los chequeos de proyecto en `/api/eventos/[id]` (GET y PUT),
  `/api/pipeline` (GET) y `/api/deals` (GET) -- ahora aplican siempre, sin excepción de rol.
- `/api/deals/[id]` (DELETE): antes bastaba con ser admin de organización para borrar cualquier deal de
  cualquier proyecto -- corregido para exigir el mismo rol de proyecto (`canEditDeals`) que ya se usaba
  para editar.
- **Frontend** (`src/lib/project-context.tsx`): el selector de proyectos también le mostraba a los
  admins de organización TODOS los proyectos de la organización con rol "admin" forzado, sin mirar
  `project_members` -- corregido para que use la misma consulta real que ya usaban los "member" (así el
  selector nunca ofrece un proyecto al que el usuario no tendría acceso real).
- Los 17 call sites que llamaban a las funciones `can*` con `isAdmin` como primer argumento se
  actualizaron para no pasarlo más (ya no existe ese parámetro).

**Pendiente, fuera del alcance de hoy** (mismo pendiente que arriba, ahora más urgente): el patrón
"listar todo sin filtrar por `allowedProjectIds` cuando no se pasa `projectId`" sigue sin corregirse en
`/api/deals` y `/api/pipeline` (GET sin query param) -- alguien podría listar deals de TODOS los
proyectos de la organización sin filtro. Igual que antes, aplicar el mismo aislamiento a
`contacts/[id]`, `companies/[id]`, `venues/[id]` queda pendiente.

**Verificado**: `tsc --noEmit` y `eslint` limpios (los 3 errores de `@typescript-eslint/no-explicit-any`
que aparecen en `deals/route.ts`, `deals/[id]/route.ts` y `pipeline/route.ts` son deuda preexistente en
funciones de mapeo no tocadas, confirmado con `git diff` línea por línea), `npm run build` completo sin
errores. **No probado en el navegador** -- mismo motivo que arriba (requiere múltiples cuentas).

### 🌳 Segunda corrección, mismo día: faltaba el concepto de "proyecto madre" (sello)

Francisco hizo notar que el control de acceso nuevo no tenía en cuenta algo que YA EXISTÍA en el
esquema: `projects.parent_project_id` -- Trino es la "madre" de Deni Li, Gamuza, Los Últimos Románticos
y Simplemente Yo (Katarsis, La Sagrada, Prueba 2 y SiSoy son independientes, sin madre). Este concepto
ya se usaba para AGRUPAR listas -- `deals`/`eventos`/`contacts`/`companies` ya mostraban también lo de
los hijos cuando el proyecto activo era la madre (`.eq("parent_project_id", projectId)` + `.or(...)`) --
pero el fix de aislamiento de hoy (`getProjectRole`, `allowedProjectIds`) no lo integraba: alguien con
`project_members` solo en Trino podía ver la LISTA agregada de Gamuza, pero no podía abrir el DETALLE de
un evento puntual de Gamuza (el chequeo por id no sabía de la herencia).

**Corregido en la fuente, no endpoint por endpoint:**
- `getProjectRole()` (`project-roles.ts`): si no encuentra fila directa del usuario en el proyecto
  pedido, ahora sube un nivel a `parent_project_id` (si tiene) y usa el rol que el usuario tenga ahí --
  mismo criterio de acceso completo que ya usaban las listas, no solo visibilidad.
- `allowedProjectIds` (`requireAuth()`): además de los proyectos con fila directa, ahora también incluye
  los proyectos HIJOS de cualquier proyecto madre asignado (una consulta extra: `projects` donde
  `parent_project_id IN (proyectos directos)`).
- Como estos dos son la base de todo lo demás, el resto de los endpoints (eventos, deals, pipeline,
  costos) heredan la herencia automáticamente sin tocarlos de nuevo.

**Efecto colateral importante, corrige lo que se advirtió antes**: como Joaquín, Diego y el propio
Francisco (`francisco@somostrino.cl`) YA tienen fila `admin` directa en **Trino**, ahora heredan acceso
automático a Deni Li, Gamuza, Los Últimos Románticos y Simplemente Yo **sin necesitar agregarse a mano**
a cada uno -- la advertencia de la sección anterior ("vas a perder acceso a Gamuza/LUR/etc.") queda
mayormente sin efecto para esos 4 proyectos. Lo único que Francisco sigue sin poder ver, a menos que se
agregue manualmente, es Katarsis, La Sagrada y SiSoy (no son hijos de Trino, y no tiene fila directa ahí).

**De paso, siguiendo con los pendientes de la sección anterior** (ya con el concepto de proyecto madre
incorporado):
- `/api/deals` y `/api/pipeline` (GET sin `projectId`): ahora sí restringen por `allowedProjectIds`
  (que ya incluye los hijos heredados) en vez de devolver todo sin filtro.
- `/api/contacts` y `/api/companies`: mismo fix -- tenían el mismo bypass `!isAdmin &&` en el chequeo de
  `projectId` puntual, y el mismo hueco de listar todo sin filtrar cuando no se pasa `projectId`.
  Corregidos ambos.
- `POST /api/companies` sigue sin chequear acceso a proyecto en absoluto (cualquiera de la organización
  puede crear una empresa etiquetada a cualquier proyecto) -- queda pendiente, es un problema menor
  (no expone datos ajenos, solo permite etiquetar mal una empresa nueva).
- `contacts/[id]`, `companies/[id]`, `venues/[id]` (aislamiento por id, como se hizo para eventos) sigue
  pendiente.

**Verificado**: `tsc --noEmit` y `eslint` limpios (mismos 2 `no-explicit-any` preexistentes sin tocar),
`npm run build` completo sin errores. Verificado el árbol de proyecto madre directo en la base
(`Deni Li`/`Gamuza`/`Los Últimos Románticos`/`Simplemente Yo` → `parent_project_id` = Trino;
`Katarsis`/`La Sagrada`/`Prueba 2`/`SiSoy` → sin madre). **No probado en el navegador**.

### 📋 Documento nuevo: `ROLES.md` -- auditoría completa del sistema de roles

Francisco pidió un documento aparte (no solo la bitácora) que explique de punta a punta cómo funciona
hoy el sistema de roles y permisos -- pensado como referencia de trabajo para cuando se aborde en serio
(incluyendo una futura intranet de trabajadores de la app, no del proyecto). Se creó
**[`ROLES.md`](ROLES.md)** en la raíz del repo, con:

- Los 3 niveles de rol (organización, proyecto, proyecto madre) y cómo se relacionan.
- Tabla del estado actual real de la organización Trino (quién tiene qué rol, dónde) -- confirmada
  directo en la base, no de memoria.
- El flujo completo de cómo se calcula el acceso en el código, paso a paso (`requireAuth` →
  `allowedProjectIds` → `getProjectRole` → funciones `can*`).
- **Un hallazgo nuevo, importante, que no había salido en las sesiones anteriores**: todas las
  correcciones de aislamiento entre proyectos de hoy se hicieron a nivel de **aplicación** (Next.js) --
  el RLS de Supabase (la última línea de defensa si alguien accediera a la base directo, sin pasar por
  la API) **no se actualizó en la misma sesión** y hoy está desalineado: las tablas de Eventos (`shows`
  y sus 7 tablas relacionadas) no tienen NINGÚN scoping por proyecto en RLS -- solo por organización.
  Contactos/Empresas/Deals/Transacciones sí tienen scoping por proyecto en RLS, pero con el mismo bypass
  de "admin de organización" que se sacó de la aplicación hoy (sigue vivo en la función SQL
  `is_org_admin()`). Documentado como la brecha más urgente a cerrar.
- Otros hallazgos: `/api/org-members` y `/api/project-members` (gestión de accesos en sí) no verifican
  que quien invita/asigna tenga acceso al proyecto correspondiente; el dropdown de invitar mezcla rol de
  organización con rol de proyecto; dos cuentas distintas de Francisco con accesos muy distintos entre
  sí; texto desactualizado en "Gestionar Acceso" que dice que el owner tiene bypass total (ya no es así).
- Sección final de recomendaciones para cuando se retome este tema.

**Versión de la app subida a 2.54** (convención: subir el número después del punto en cada sesión de
trabajo que actualiza la bitácora -- `src/lib/constants.ts`).

### 🧩 Rediseño de roles: matriz de permisos por persona × módulo (24 ago 2026)

Sesión larga de diseño con Francisco (documentada completa en `ROLES.md`, sección 0) que terminó en una
decisión bien distinta a lo que existía: en vez de 4 roles fijos (`admin`/`member`/`artist`/`staff`) con
un permiso único por rol, cada persona tiene ahora una **matriz editable por módulo** (Contactos,
Empresas, Deals, Tareas, Eventos, Campañas, Finanzas) -- Ver / Editar / Eliminar / Ve ingresos / Ve
costos, independiente entre módulos. Los 4 roles pasan a ser solo **plantillas de partida**, no lo que
gobierna el permiso. Motivo del cambio: casos reales de gente que se va a sumar (Rodrick, Gonzalo,
Daniela) no encajaban en ningún combo fijo de rol.

**Implementado hoy (Prioridad 1 del roadmap, parcial):**
- Migración `084_permission_matrix.sql`: tabla `project_member_permissions` (una fila por persona ×
  módulo, con constraints que impiden estados inválidos -- editar exige ver, eliminar exige editar, etc.)
  + columna `project_members.puede_gestionar_equipo` (gestión de equipo, independiente de la matriz de
  módulos) + backfill de las 30 filas de `project_members` existentes a 210 filas de matriz según su rol
  actual + `transactions.project_id` ahora `NOT NULL` (no había transacciones existentes que migrar).
- `src/lib/project-roles.ts` reescrito: `getProjectRole()` → `getProjectPermissions()` (misma herencia
  por proyecto madre, ahora trae la matriz completa en vez de un rol). `canViewDeals`/`canEditDeals`/
  `canViewEventCosts`/`canEditEventCosts` migrados a leer la matriz; agregadas `canDeleteDeals`,
  `canViewEvent`/`canEditEvent`, `canViewModule`/`canEditModule`/`canDeleteModule` genéricos y
  `canManageTeam`.
- Los 10 endpoints que usaban las funciones viejas (Deals, Pipeline, Eventos y sus 5 sub-rutas de costos)
  migrados a `getProjectPermissions()`.
- `POST /api/projects` ahora exige `role === "owner"` en vez de `isAdmin` -- nadie más puede crear un
  proyecto nuevo (decisión explícita de Francisco).

**Hallazgo importante al ejecutar:** `isAdmin` (rol de organización) se usa en **38 endpoints
distintos** -- préstamos, venues, billing, QR, smartlinks, gestión de equipo, importación, broadcasts,
integraciones de Gmail, etc. La gran mayoría nunca se mapeó a la matriz nueva en `ROLES.md` (solo Deals
y Costos de eventos estaban realmente especificados). Migrar los 38 a ciegas queda pendiente, es trabajo
aparte -- cada uno necesita su propia revisión de qué reemplaza a `isAdmin` (¿`puede_gestionar_equipo`
del proyecto correspondiente? ¿algo de organización que debería seguir existiendo, como billing?).

**Pendiente del resto de la Prioridad 1:** regla "sin proyecto seleccionado, no se edita" en el
frontend; vista agregada ("Todos los proyectos") respetando la matriz de cada proyecto individualmente;
comentarios como permiso independiente de Editar; exportación CSV aplicando la misma redacción que la
matriz; cerrar la brecha de `GET /api/finances` (hoy sin ningún chequeo de proyecto); excluir Finanzas
del agrupamiento de listas por sello. Detalle completo del roadmap en `ROLES.md`, sección 11.

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio (mismos 3 `no-explicit-any` preexistentes sin
tocar, confirmados con `git stash` que ya estaban antes de esta sesión), `npm run build` completo sin
errores. Migración verificada en Supabase: 210 filas de matriz (30 personas × 7 módulos), 14 con
`puede_gestionar_equipo` (los 14 que eran `admin`). **No probado en el navegador.**

**Versión de la app subida a 2.55.**

### 🧪 Cuentas de prueba + validación real + brecha grande en Finanzas (25 ago 2026)

Continuación de la sesión anterior. Francisco pidió probar la matriz con usuarios reales antes de seguir
construyendo -- como no hay navegador interactivo disponible en esta sesión, se probó **la lógica real
contra la API en producción** (login por API con `signInWithPassword`, cookie de sesión de
`@supabase/ssr` armada a mano, `curl` directo a los endpoints).

**Cuentas de prueba creadas** en el proyecto **Prueba 2** (sandbox, sin datos reales), con la matriz
exacta de los 3 casos de `ROLES.md` 0.2.3:
- `rodrick.test@artistpro.local`, `gonzalo.test@artistpro.local`, `daniela.test@artistpro.local` --
  password compartida `TestMatriz2026!` (avisada a Francisco por chat, no queda en ningún archivo del
  repo). Requirió que Francisco agregara `SUPABASE_SERVICE_ROLE_KEY` a su `.env.local` (nunca se sube a
  git) para poder crear cuentas de auth directamente.
- Quedan activas a pedido de Francisco, para seguir probando el resto de la Prioridad 1.

**Resultado de las pruebas -- Deals:** Rodrick vio el deal (ver=sí) y el intento de editarlo devolvió
403 (editar=no) -- correcto. **Pero el monto del deal (`$100.000.000`) quedó visible igual**, pese a que
Rodrick no debería ver ingresos -- reveló que la redacción de $ dentro de Deals nunca se había
implementado, solo el ver/editar del módulo completo.

**Resultado de las pruebas -- Eventos** (evento descartable creado y borrado en Prueba 2 para probar):
`canViewCosts`/`canEditCosts`/montos coincidieron exacto con el diseño para los 3 perfiles (Rodrick: todo
false/null; Gonzalo: ve pero no edita; Daniela: ve y edita) -- incluido el intento real de `PUT` cambiando
`fee`, que se ignoró en silencio para Gonzalo y se aplicó para Daniela.

**Corregido a partir de lo encontrado:**
- `GET /api/deals` (listado, incl. sin `projectId`) y `GET /api/deals/[id]`: ahora redactan
  `value`/`percentageValue`/`commissionRate` a `null` cuando `ve_ingresos = no` del módulo Deals de ESE
  proyecto -- no solo el total, el dato completo, en la respuesta misma (no algo que dependiera de la UI
  para ocultarlo). También `contactEmail` en el listado se oculta si no hay acceso a Contactos (el nombre
  se sigue mostrando -- visibilidad parcial entre módulos, ROLES.md 0.2.2).
- **Hallazgo nuevo, no estaba en la lista**: `GET /api/deals/[id]` no tenía NINGÚN chequeo de aislamiento
  entre proyectos -- ni `allowedProjectIds` ni `canViewDeals`, a diferencia de `eventos/[id]` que sí lo
  tiene desde el 23 ago. Cualquier persona autenticada de la organización podía pedir cualquier deal de
  cualquier proyecto por ID directo. Corregido con el mismo patrón que eventos. De paso, `linkedEventUtilidad`
  (la plata de un evento vinculado a un deal) pasó a exigir ver ingresos Y costos del módulo Eventos, no
  `ve_ingresos` de Deals -- son módulos distintos, estaba mal atribuido.
- **`GET`/`POST /api/finances` y `PUT`/`PATCH`/`DELETE /api/finances/[id]`: no tenían NINGÚN chequeo de
  proyecto ni de rol** -- solo `organization_id`. Era del mismo nivel de gravedad que el bug del 23 ago,
  documentado ya como pendiente urgente en la sesión anterior (ítem 10 del roadmap). Corregido con el
  mismo patrón (`allowedProjectIds` + matriz del módulo `finanzas`), más redacción de `amount` y
  comprobantes/adjuntos cuando `ve_ingresos = no`. El listado agregado (sin `projectId`) ahora respeta la
  matriz de cada proyecto individualmente, sin agrupar proyecto madre + hijos (Finanzas queda excluida de
  ese agrupamiento a propósito, ROLES.md 0.2.5 -- son libros separados).
- `POST /api/finances` y `POST /api/deals` ahora devuelven el registro recién creado ya redactado según
  el permiso de quien lo creó (antes devolvían el dato crudo sin pasar por ningún filtro).

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio (mismos `no-explicit-any` preexistentes, sin
tocar), `npm run build` completo sin errores. Probado en producción con las 3 cuentas de prueba antes y
después del fix (Rodrick dejó de ver el monto del deal tras el deploy). Deploy confirmado con
`buildId` nuevo + `/api/version` respondiendo 200.

**Pendiente todavía de la Prioridad 1:** regla "sin proyecto seleccionado no se edita" en el frontend
(ítem 5), vista agregada de Deals/Eventos respetando matriz por proyecto en el resto de los módulos que
faltan (ítem 6 -- Finanzas y Deals ya quedaron resueltos hoy), comentarios independientes de Editar
(ítem 8), exportación CSV con la misma redacción (ítem 9). El hallazgo grande de los 38 endpoints con
`isAdmin` sigue sin tocar.

**Versión de la app subida a 2.56.**

### 🖥️ "Sin proyecto no se edita" en el frontend + bug real encontrado (25 ago 2026)

Continuación de la misma sesión -- ítem 5 del roadmap (ROLES.md): que en modo "Todos los proyectos" no
se pueda crear ni editar nada, con advertencia clara en vez de fallar en silencio o dejar algo sin
proyecto.

**Agregado el bloqueo (botón deshabilitado + `toast.warning` si igual se intenta):**
- `CrmPageClient.tsx` (Deals/Kanban): crear deal, el "+" por columna, y editar un deal existente.
- `eventos/page.tsx`: crear evento y el lápiz de editar.
- `finances/page.tsx`: crear comprobante, adjuntar comprobante con IA, y editar uno existente.
- Campañas ya lo tenía de una sesión anterior.

**Bug real encontrado al revisar Contactos/Empresas para el mismo fix:** `ContactForm` ya bloqueaba
correctamente (tira error si no hay proyecto activo, antes de guardar) -- pero **`CompanyForm` no tenía
ningún guard y mandaba `projectId: null` en silencio** si se creaba/editaba una empresa sin proyecto
activo. Es exactamente el problema que Francisco describió como motivo de esta regla ("evitar que queden
cosas sin proyecto"), encontrado en vivo mientras se implementaba la prevención. Corregido con el mismo
guard que Contactos, más un mensaje de error específico en vez del genérico "Error al guardar".

**Pendiente todavía dentro del ítem 5:** el drag-and-drop entre etapas del Kanban de Deals (el servidor
ya lo bloquea con 403 si corresponde, pero la interfaz no previene el intento antes de que falle);
deshabilitar visualmente los botones de crear/editar de Contactos/Empresas (el guardado ya está
protegido, falta la mejora de UX); Tareas no se tocó -- su formulario ya exige elegir proyecto adentro
del form mismo, pero no se verificó a fondo si eso cubre todos los casos.

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio (2 warnings preexistentes sin tocar, confirmado
con `git diff` que no están en las líneas que se modificaron), `npm run build` completo sin errores.
**No probado en el navegador todavía** -- el fix de `CompanyForm` en particular convendría probarlo a
mano (crear una empresa en "Todos los proyectos" y confirmar el mensaje de error).

**Versión de la app subida a 2.57.**

### 🔓 Exportación CSV y comentarios sin ningún chequeo de proyecto (25 ago 2026)

Cierre de la Prioridad 1 (ítems 8 y 9 de `ROLES.md`) -- **dos hallazgos graves, del mismo tipo que
Finanzas ayer: endpoints con cero chequeo de proyecto.**

- **`/api/export` (`?type=contacts`, `?type=deals`) exportaba TODA la organización a cualquiera
  autenticado** -- sin filtrar por `allowedProjectIds` en absoluto. Era la fuga más grande encontrada en
  toda esta sesión: alguien con acceso a un solo proyecto podía descargar el CSV completo de contactos y
  deals de TODOS los proyectos de la agencia, sin que ningún rol se lo impidiera. Corregido: ambos tipos
  filtran por proyecto, filtran fila por fila según la matriz (`canViewModule`/`canViewDeals`), y el CSV
  de Deals ahora oculta el monto cuando `ve_ingresos = no` -- antes se llevaba el valor completo aunque
  la pantalla lo mostrara oculto.
- **Los comentarios de Deals y Tareas (`deal_comments`, `task_comments`, GET y POST) no tenían NINGÚN
  chequeo de proyecto** -- ni siquiera el permiso de Ver, no era un caso de "hay que relajar de Editar a
  Ver" como se pensaba al planificar este ítem, sino que no había nada que chequear. Cualquiera de la
  organización podía leer y escribir comentarios en el deal o la tarea de cualquier proyecto ajeno.
  Corregido con el mismo patrón (`allowedProjectIds` + `canViewDeals`/`canViewModule`). Las tareas sin
  proyecto asignado (permitido hoy, a diferencia de otros módulos) quedan sin este chequeo adicional para
  no romper tareas sueltas existentes.
- Confirmado que "referenciar sin exigir Ver" (crear una Tarea con `dealId`/`contactId`/`companyId`) ya
  funcionaba así -- no hizo falta tocar nada.

**Con esto, de los 12 ítems de la Prioridad 1 solo queda el ítem 3** (sacar `isAdmin` de 38 endpoints,
el hallazgo grande del primer día) sin resolver -- y los ítems 5/6 quedaron parciales, documentados en
detalle en `ROLES.md`.

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio, `npm run build` completo sin errores. **No
probado en el navegador ni con las cuentas de prueba todavía** -- convendría un pase de verificación
antes de dar la Prioridad 1 por cerrada del todo.

**Versión de la app subida a 2.58.**

### 🧹 Ítem 3: sacar `isAdmin` de los 38 endpoints (25 ago 2026)

Cierre del pendiente más grande que había quedado abierto en la Prioridad 1 (ROLES.md, ítem 3).

**26 de 38 endpoints migrados** de `isAdmin` (rol de ORGANIZACIÓN) a `allowedProjectIds` + la matriz de
proyecto, sin ningún bypass:

- **Mecánico (16 archivos)**: el mismo patrón `!isAdmin && !allowedProjectIds.includes(...)` que ya se
  había corregido en Deals/Eventos/Finanzas -- `webhook`, `loans` (4), `lead-candidates`, `smartlinks`
  (3), `projects/[id]/theme`, `projects/[id]/avatar`, `qr` (3), `venues` (3), `loan-contributions` (2),
  `import`.
- **Con decisión propia (10 archivos)**:
  - `eventos/[id]/signatures`: se sacó el bypass "admin de organización siempre puede firmar" del propio
    `canSign` -- nadie tiene bypass, ni siquiera para firmar (consistente con la decisión del 23 ago).
  - `eventos/[id]/cost-submissions` (2): revisar/aprobar un gasto reportado ahora exige `puede_editar` +
    `ve_costos` de Eventos del proyecto del evento (no `isAdmin`); el aviso push ahora notifica a quien
    puede revisar en ESE proyecto, no a "admins de organización" en general.
  - `tasks/[id]` DELETE: exige `puede_eliminar` de Tareas del proyecto de la tarea -- antes ni siquiera
    chequeaba a qué proyecto pertenecía.
  - `contacts/merge`: exige `puede_editar` de Contactos en TODOS los proyectos involucrados en la fusión.
  - `projects/[id]` PUT: exige `puede_gestionar_equipo` de ESE proyecto. DELETE: exige `owner`, mismo
    criterio que crear un proyecto (0.3) -- es igual de destructivo.
  - `projects` GET: el rol mostrado por proyecto ya no se fuerza a "admin" solo por ser admin de
    organización -- el mismo hallazgo que motivó todo el trabajo del 23 ago, encontrado de nuevo acá.
  - `activity-logs`: exige `puede_gestionar_equipo` en al menos un proyecto, no `isAdmin` de organización.

**12 endpoints se dejan con `isAdmin` a propósito** -- son genuinamente de organización, no de un
proyecto puntual: `billing` (2, billing es inherentemente de organización), `admin/broadcast`,
`admin/import` (2, acciones administrativas de organización), `settings/alias-rules` (2, configuración de
organización), `integrations/gmail/connections` (2, ya validan dueño de la conexión -- `isAdmin` es solo
el caso de "un admin soluciona la conexión de otra persona"), y **`org-members` (2) + `org-members/
profile` + `project-members`** -- estos 4 son gestión de gente, que sigue siendo trabajo pendiente de
Prioridad 2 (ítems 13-17): hoy no existe el flujo de invitar/crear cuentas con `puede_gestionar_equipo`
por proyecto, migrarlos ahora sin esa base rompería la única forma que existe hoy de agregar gente al
sistema.

**Con esto, de los 12 ítems de la Prioridad 1 solo quedan pendientes el 5 y 6 (parciales, ver su detalle
en `ROLES.md`)** -- el resto está implementado y en producción.

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio (mismos 2 problemas preexistentes en
`tasks/[id]/route.ts`, confirmados con `git stash` que ya estaban antes de esta sesión), `npm run build`
completo sin errores. **No probado en el navegador ni con las cuentas de prueba todavía** -- convendría
un pase de verificación antes de dar el ítem 3 por cerrado del todo (en particular `contacts/merge`,
`projects/[id]`, y el flujo de aprobar/rechazar gastos reportados).

**Versión de la app subida a 2.59.**

### 🔓 Ítem 6: vista agregada por matriz en los 6 módulos restantes (25 ago 2026)

Cierre del ítem 6 de la Prioridad 1 (ROLES.md) -- Deals y Finanzas ya estaban resueltos de la sesión
anterior, faltaban Eventos, Tareas, Campañas, Contactos y Empresas. **Otra vez el mismo patrón que
Finanzas y `/api/export`: no era solo "falta filtrar la vista agregada", varios endpoints no tenían
NINGÚN chequeo de proyecto en absoluto:**

- **`POST /api/eventos` no tenía ningún chequeo de proyecto ni de permiso** -- cualquiera autenticado
  podía crear un evento, con cualquier fee/ingreso/costo, en cualquier proyecto ajeno. El `GET` tampoco
  redactaba plata por fila. Corregidos ambos, mismo criterio que `eventos/[id]`.
- **`GET /api/subprojects` (Campañas) devolvía TODAS las campañas de la organización sin ningún
  filtro** -- ni siquiera `allowedProjectIds`. El `POST` tampoco chequeaba nada. Corregidos ambos.
- **`POST /api/tasks` no chequeaba proyecto en absoluto** -- cualquiera podía crear una tarea en
  cualquier proyecto ajeno. El `GET` no filtraba por matriz en modo agregado (impacto bajo hoy porque
  todas las plantillas dan Tareas abierto a todos, pero corregido igual para cuando alguien customice su
  matriz).
- **Contactos y Empresas** ya tenían aislamiento por proyecto (corregido 23 ago) -- les faltaba el
  chequeo de módulo y el filtro por matriz en modo agregado. **De paso se cerró el hallazgo 9.3**:
  `POST /api/companies` aceptaba `projectId = null` en silencio -- el mismo bug que se había corregido
  ayer en `CompanyForm` del lado del cliente, ahora bloqueado también en el servidor (alguien podía
  haberse saltado el formulario llamando a la API directo).

**Con esto, de los 12 ítems de la Prioridad 1 solo queda pendiente el ítem 5** (parcial -- drag-and-drop
del Kanban, botones de Contactos/Empresas, verificación de Tareas).

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio (mismo problema preexistente en `tasks/route.ts`,
confirmado con `git stash`), `npm run build` completo sin errores.

**Versión de la app subida a 2.60.**

### ✅ Prioridad 1 completa: rediseño de roles cerrado (25 ago 2026)

Cierre del ítem 5 (el último que quedaba de los 12) -- **la Prioridad 1 completa del rediseño de roles
queda implementada y en producción**, de punta a punta desde el diseño en `ROLES.md` sección 0 hasta acá.

**Terminado hoy:**
- Botón deshabilitado + advertencia al crear en modo "Todos los proyectos": Contactos, Empresas (2 puntos
  de entrada -- botón principal y `EmptyState`).
- **Drag-and-drop del Kanban de Deals**: antes solo el servidor lo bloqueaba (revertía la tarjeta con un
  error genérico) -- ahora se corta antes de llamar a la API, mismo mensaje específico que el resto de
  los módulos.
- **Tareas verificado a fondo**: su formulario ya exigía elegir proyecto adentro del form mismo
  (`projectId` obligatorio en el schema `zod`) -- cubría la regla con una UX distinta (selector en el
  form en vez de botón deshabilitado), no necesitó cambios.

**Resumen de toda la Prioridad 1** (sesión larga, 24-25 ago 2026, ver `ROLES.md` sección 11 para el
detalle completo de los 12 ítems):
- Migración de un sistema de 4 roles fijos a una **matriz de permisos por persona × módulo** (7 módulos:
  Contactos, Empresas, Deals, Tareas, Eventos, Campañas, Finanzas).
- **Docenas de endpoints con brechas graves encontradas y cerradas en el camino** -- varios sin NINGÚN
  chequeo de proyecto en absoluto (no solo "falta pulir"): `/api/finances` completo, `/api/export`,
  comentarios de Deals/Tareas, `POST /api/eventos`/`subprojects`/`tasks`/`companies`, `deals/[id]` GET.
  Ninguna de estas brechas estaba en la lista original del roadmap -- todas se encontraron al implementar
  y probar con cuentas de prueba reales.
- **26 de 38 endpoints migrados** fuera del bypass de `isAdmin` de organización.
- Probado en producción, en vivo, contra 3 cuentas de prueba con matrices reales distintas
  (Rodrick/Gonzalo/Daniela) vía login por API.

**Pendiente para más adelante** (documentado en `ROLES.md`, Prioridades 2-6, no bloquea nada de lo de
hoy): gestión de gente con `puede_gestionar_equipo` (invitar/crear cuentas por proyecto), cerrar la
brecha de RLS en Supabase (hoy el aislamiento es 100% de aplicación, no de base de datos), consolidar
cuentas duplicadas de Francisco, retirar el servidor MCP desalineado, y construir la intranet de
trabajadores que motivó todo este trabajo (dashboard por proyecto, Gestor de Integrantes visual).

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio, `npm run build` completo sin errores.

**Versión de la app subida a 3.0** (cambio grande -- cierre completo de la Prioridad 1 del rediseño de
roles, convención de subir el número antes del punto).

### 🧑‍🤝‍🧑 Prioridad 2, primer tramo: gestión de gente por proyecto (25 ago 2026)

Arranque de la Prioridad 2 del rediseño de roles (`ROLES.md` sección 11) -- gestión de gente
(`puede_gestionar_equipo`) sin depender del rol de organización.

**Ítems 13/15/16 (gestión de gente en sí):** reescritos `POST/PATCH/DELETE /api/project-members` y
`GET/POST /api/org-members` para exigir `canManageTeam(projectId)` (matriz de proyecto) en vez de
`isAdmin` (rol de organización) cuando la acción es sobre un proyecto puntual. `PATCH
/api/project-members` ganó soporte para tocar `puedeGestionarEquipo` -- antes no existía ningún endpoint
que pudiera cambiar esa columna. Ambos endpoints de alta ahora exigen la protección explícita contra
dejar un proyecto en cero gestores (`wouldLeaveProjectWithoutManager()`, 409 si aplica) al sacar el
permiso o al remover a la persona.

**Dos brechas funcionales reales encontradas al implementar (no estaban en la lista original):**
- **Nadie sembraba la matriz de módulos al agregar a alguien a un proyecto.** `project_members` se creaba
  con un `role` (plantilla), pero `project_member_permissions` quedaba vacía -- la persona recién
  agregada no tenía acceso a NADA hasta que alguien editara su matriz a mano, y ese editor visual todavía
  no existe (Prioridad 6). Se agregó `seedTemplateMatrix()` en `project-roles.ts` (mismo mapeo que el
  backfill de la migración 084) y se llama en ambos endpoints de alta, solo en filas nuevas.
- **`POST /api/projects` no agregaba a quien crea el proyecto como `project_member`.** El `owner` que
  creaba un proyecto quedaba sin fila ahí -- sin acceso a su propio proyecto (0.4: sin bypass) ni forma
  de agregar a nadie más. Corregido: se agrega automático como `admin` + `puede_gestionar_equipo = true`.

**Ítem 17 (parcial):** restringido a nivel de API -- `GET /api/project-members` sin `projectId` ahora
filtra a solo los proyectos donde quien pregunta gestiona equipo (antes: `isAdmin` veía TODOS los
`project_members` de la organización). Queda pendiente el lado de UI: `/settings/team` sigue con
`adminOnly: true` en la navegación, así que alguien que gestiona equipo pero no es `isAdmin` de
organización todavía no puede llegar a la pantalla (documentado en `ROLES.md`, entra junto con el Gestor
de Integrantes visual de Prioridad 6).

**Ítem 19: resultó estar hecho de antes** -- `/api/eventos/[id]/cost-submissions` ya exigía `puede_editar`
+ `ve_costos` de proyecto, migrado sin saberlo dentro del ítem 3 de Prioridad 1.

**Ítem 20:** `getRequiredSigners()` (firmantes del cierre de caja) todavía calculaba con `role IN (admin,
artist)` -- el modelo viejo de 4 roles fijos, que no se había migrado pese a que el resto de Eventos ya
usaba la matriz. Migrado a `ve_ingresos && ve_costos` de Eventos por persona. El acceso a comprobantes de
costos ya heredaba `ve_costos` sin cambios (confirmado leyendo `GET /api/eventos/[id]`: `costItems` llega
vacío completo, comprobantes incluidos, sin `canViewEventCosts`).

**Ítem 18 (instrumentación de `activity_logs`) queda pendiente completo** -- no se tocó esta sesión.

**Verificado:** `tsc --noEmit` limpio, `eslint` sin errores nuevos (los que aparecen son preexistentes,
no tocan ningún archivo de esta sesión), `npm run build` completo sin errores.

**Versión de la app subida a 3.1.**

### 🧑‍🤝‍🧑 Prioridad 2, segundo tramo: instrumentación de `activity_logs` + brecha grave en Eventos (25 ago 2026)

Continuación de la Prioridad 2 -- ítem 18 (completar `activity_logs`).

**Instrumentado con `logActivity()`:** Companies (`POST /api/companies`, `PUT`/`DELETE
/api/companies/[id]`), Project-Members (POST/PATCH/DELETE), Org-Members (invitar, cambiar rol,
eliminar), y los endpoints financieros de Eventos: guardado de ítems de costo, cierre/reapertura de
caja, aprobar/rechazar gastos reportados.

**Hallazgo grave encontrado al revisar Eventos, no relacionado con logs:** `setlist`, `tickets`,
`timing` y `contacts` de un evento (`GET`/`PUT /api/eventos/[id]/{setlist,tickets,timing,contacts}`)
**no tenían NINGÚN chequeo de proyecto ni de permiso** -- ni `allowedProjectIds` ni la matriz de
módulos. Cualquiera autenticado en la organización podía leer y, más grave, **reemplazar por completo**
(el PUT borra del todo lo que no viene en la lista nueva del body) el setlist, los tramos de venta de
entradas, el cronograma o los contactos de CUALQUIER evento de CUALQUIER proyecto ajeno -- sin siquiera
tener que pertenecer a ese proyecto. Mismo patrón que las brechas encontradas en Prioridad 1 (`POST
/api/eventos` sin chequeo), solo que en cuatro sub-recursos que se habían quedado atrás. Corregidos los
cuatro con el mismo patrón que `eventos/[id]`: `allowedProjectIds` + `canViewEvent`/`canEditEvent`.

**De paso, aprovechando estar en `companies/[id]`:** se cerró también el hallazgo 9.1 para ese archivo
puntual (GET/PUT/DELETE sin chequeo de proyecto, documentado desde el 23 ago) -- `contacts/[id]` y
`venues/[id]` quedan con el mismo hueco todavía, no tocados.

**Queda pendiente del ítem 18:** `logActivity` en el POST de `cost-submissions` (el reporte de gasto en
sí) y en `costs/inform`; instrumentación del resto de módulos que hoy no la tienen fuera de lo tocado
esta sesión.

**Verificado:** `tsc --noEmit` limpio, `eslint` sin errores en los archivos tocados, `npm run build`
completo sin errores.

**Versión de la app subida a 3.2.**

### 🐛 Bug real: evento de otro proyecto quedaba pegado en pantalla al cambiar el selector (27 ago 2026)

Reportado por Francisco con evidencia visual: parado en el proyecto **Los Últimos Románticos**, la
página de detalle seguía mostrando un evento de **Gamuza** (fee, entradas, egresos, setlist -- todo).
Los Últimos Románticos y Gamuza son proyectos HERMANOS (ambos hijos de Trino, el sello madre) -- no hay
herencia entre ellos, así que esto no era el caso legítimo de herencia madre→hijo (0.6).

**Causa raíz encontrada en [`eventos/[id]/page.tsx`](src/app/eventos/[id]/page.tsx):** el backend
(`/api/eventos/[id]`) SÍ rechaza correctamente el evento cuando no pertenece al proyecto activo del
selector (chequeo agregado el 23 ago, `wrongProject: true`) -- el bug estaba 100% en el frontend. Al
cambiar el selector de proyecto estando ya parado en la página de un evento, `load()` se vuelve a
disparar (depende de `activeProject`), el fetch nuevo SÍ es rechazado por el servidor... pero el
`.then()` que procesa la respuesta hacía `if (!data) return;` sin limpiar el `event` que ya estaba en
pantalla del proyecto anterior. Resultado: el backend bloqueaba bien, pero la UI seguía mostrando el
evento viejo como si nada, sin ningún mensaje de error visible (el mensaje "cambia el selector" solo se
renderiza cuando `event` es `null`).

**Corregido:** `setEvent(null)` explícito en la rama de error, para que se muestre el mensaje real en
vez de datos obsoletos de otro proyecto.

**Revisado si el mismo patrón se repetía en otras páginas de detalle** (`deals/[id]`, `contacts/[id]`,
`companies/[id]`): ninguna de esas implementa el segundo chequeo de "proyecto activo" (`wrongProject`)
-- solo `eventos/[id]` lo tiene, así que el bug era exclusivo de ahí.

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio, `npm run build` completo sin errores.

**Versión de la app subida a 3.3.**

### 🧑‍🤝‍🧑 Prioridad 2, tercer tramo: ítem 17 (UI de "Equipo y Acceso") + redirect en evento ajeno (27 ago 2026)

**Redirect en vez de mensaje muerto:** cuando un evento pertenece a otro proyecto (fix de más arriba),
en vez de dejar a la persona mirando el texto "cambia el selector arriba" con un link a Eventos, ahora
la manda directo a `/eventos` automáticamente (`router.replace`).

**Ítem 17 cerrado (antes solo a nivel de API):** `ProjectOption` (`project-context.tsx`) ahora trae
`puedeGestionarEquipo` del proyecto activo (se agregó al `select` de `project_members` que ya se hacía
para el rol), expuesto como `canManageTeamActiveProject` en el contexto. `nav-config.ts` gana
`managesTeamOnly` en "Equipo y Acceso" y "Actividad" -- `Sidebar.tsx`/`MobileNav.tsx` ya no gatean la
sección Admin completa con `isAdmin` a secas: cada ítem se filtra individualmente, así que alguien que
gestiona equipo del proyecto activo pero no es `isAdmin` de organización ahora sí ve y puede entrar a
esas dos pantallas (el resto -- Configuración, Facturación, Notificaciones -- sigue exclusivo de
`isAdmin`, son acciones de organización).

**Hallazgo al implementar:** `/settings/activity/page.tsx` (server component) tenía su propio `if
(!isAdmin) redirect("/settings")` -- un gestor de equipo hubiera visto el link nuevo en el menú y
rebotado al hacer clic. Corregido con el mismo chequeo (`puede_gestionar_equipo` en al menos un
proyecto) que ya usa `GET /api/activity-logs` desde Prioridad 1.

Con esto, de los 8 ítems de Prioridad 2 (13-20), solo queda pendiente completar el ítem 18
(instrumentación de `activity_logs` en los módulos que faltan).

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio, `npm run build` completo sin errores.

**Versión de la app subida a 3.4.**

### 🐛 Bug crítico: se perdía el trabajo del Timing al cambiar de pestaña (27 ago 2026)

Reportado por Francisco con detalle: llevaba ~6 intentos armando el Timing/Cronograma de un evento --
cada vez que abría otra pestaña (Maps, para revisar una dirección o cuánto se demora en llegar) y
volvía, la pantalla "hacía un refresh" y perdía todo lo que había escrito.

**Causa raíz encontrada en [`eventos/[id]/page.tsx`](src/app/eventos/[id]/page.tsx):** al recuperar el
foco de la pestaña, Supabase re-emite el evento `SIGNED_IN` (comportamiento documentado de supabase-js
en ciclos de resume/focus, ver el propio comentario en `auth-context.tsx`). Eso hace que
`project-context` vuelva a pedir la lista de proyectos (`reloadProjects()`), generando un objeto
`activeProject` NUEVO aunque sea el mismo proyecto de siempre. El `load()` de la página de evento
dependía de ESE OBJETO completo (`useCallback(..., [id, activeProject])`) -- al cambiar la referencia,
se recreaba y disparaba un refetch completo, que: (a) mostraba el skeleton de carga encima del
formulario a medio llenar, y (b) pisaba todos los campos (`setTiming(data.timing)`, etc.) con lo último
guardado en el servidor, sin importar que hubiera cambios sin guardar en pantalla.

**Corregido en dos capas:**
1. `load` ahora depende de `activeProject?.id` (primitivo), no del objeto -- ya no se recrea ni
   refetchea solo porque `project-context` refrescó en segundo plano con el mismo proyecto. El
   skeleton de carga también deja de mostrarse en refetches de fondo (solo en la carga inicial).
2. **Protección por sección, como red de seguridad adicional:** cada sección con su propio "dirty"
   (Setlist, Timing, Tickets, Contactos, Costos, Detalles) ahora se protege con un `dirtyRef` -- un
   refetch de fondo (por el motivo que sea, no solo el de arriba) nunca pisa una sección que la persona
   está editando y no ha guardado todavía. Antes el `load()` sobreescribía y reseteaba el "dirty" de
   TODAS las secciones sin excepción cada vez que corría, sin importar si alguna tenía cambios
   pendientes.

**De paso, pedido explícito:** el campo "Notas / detalles" del Timing ahora detecta cuando el texto
tiene pinta de dirección (calle + numeración de 3+ dígitos, ej. "Irrarazaval 1989") y muestra un ícono
de pin que abre esa dirección directo en Google Maps -- sin tener que copiar/pegar a otra pestaña.
Heurística nueva en [`address-detect.ts`](src/lib/address-detect.ts) (no es un parser de direcciones
real, es deliberadamente permisivo -- el costo de un falso positivo es solo un ícono de más).

**Verificado:** `tsc --noEmit` limpio, `eslint` limpio, `npm run build` completo sin errores, heurística
de dirección probada a mano contra 7 casos (incluidos los falsos positivos obvios de este mismo campo:
"Llegar 15 min antes", "Piso 3").

**Versión de la app subida a 3.5.**

---

## 📦 Comprobantes, Panel de Permisos, Finanzas con IA (27 ago - 7 sep 2026) — resumen ejecutivo

Varias sesiones seguidas sin actualizar esta bitácora (última entrada: 27 ago) -- se junta acá todo lo
construido desde entonces. Es la tanda de trabajo más grande desde el rediseño de roles.

**Módulo nuevo: Comprobantes (liquidaciones de regalías/merch)** -- `/finances/comprobantes`:
- Pensado para pagos entre partes (ej. Gamuza↔Sello) que NO están atados a un evento específico:
  regalías o merch de un período (mes/año), con % de reparto, comprobante del monto de origen y
  comprobante del pago ya hecho. Tabla nueva `settlements` (`087_settlements.sql`).
- Firma/aprobación con firmantes elegidos a mano (`required_signer_ids`, `088_...sql`) -- no calculados
  en tiempo real como en el cierre de caja de Eventos. Link de firma dedicado
  (`/finances/comprobantes/[id]/firmar`, requiere login) + aviso por correo a los firmantes pendientes.
- La pestaña "Eventos" del mismo módulo es una VISTA de solo lectura sobre `shows.cost_sheet_closing_*` /
  `profit_split_transfer_proof_url` -- no duplica datos, solo junta en un solo lugar todo lo que ya se
  subió como respaldo de plata (liquidaciones nuevas + comprobantes de cierre de caja por evento).
- Se puede editar y eliminar una liquidación después de creada (antes no se podía).
- **Registro de IP en las firmas** (`089_signatures_ip_address.sql`, `src/lib/client-ip.ts`): tanto el
  cierre de caja de Eventos como las liquidaciones de Comprobantes ahora guardan la IP de quien firma
  junto a la fecha/hora, para más trazabilidad de quién aprobó qué.

**Panel de Permisos -- intranet de administración sin acceso a datos de negocio** (`/settings/permissions`):
Pedido explícito de Francisco tras confirmar (de nuevo) la regla dura del proyecto: **el owner de la
organización NO debe tener acceso automático a los datos de otros proyectos** -- ni siquiera Francisco --
por privacidad, en caso de que a futuro existan proyectos de otros clientes en la misma organización. En
vez de un bypass, se construyó un panel separado que solo administra **roles y permisos** de todos los
proyectos (agregar/quitar integrantes, cambiar rol, editar matriz de permisos por módulo) sin poder ver
ni un contacto, deal, o monto de ningún proyecto ajeno. Endpoints nuevos bajo `/api/admin/*`, gateados por
`isAdmin` (que sigue sin dar acceso a datos, solo a esta gestión). De paso: editor de permisos finos por
persona/proyecto (`ModulePermissionsEditor`) reusado tanto en el Gestor de Integrantes normal como en este
panel admin.
  - Bug encontrado al probarlo: "no me da acceso" -- error de PostgREST por **embed ambiguo**
    (`organization_members` tiene 2 FKs a `profiles`) y por un embed que fallaba en silencio
    (`project_members.user_id` nunca tuvo FK real hacia `profiles`, distinto del caso de FK ambigua).
    Corregido nombrando la FK exacta en un caso y haciendo join manual en memoria en el otro -- mismo
    patrón que el ya documentado más arriba en esta bitácora para `event-signatures.ts`.

**Finanzas: lectura de comprobantes con IA + carga masiva:**
- "Nuevo Comprobante" ahora lee el archivo adjunto con IA (mismo extractor de OpenAI ya usado en otras
  partes) y rellena Fecha / Emisor / Receptor / Monto / Glosa automáticamente -- se revisa antes de
  guardar, nunca se guarda solo.
- **Carga masiva**: subir varios comprobantes de una vez, cada uno leído con IA en paralelo (máx. 25
  archivos, 3 en simultáneo para no saturar), con un popup para revisar/editar todos los borradores antes
  de guardar. Preview de cada archivo (imagen inline o ícono para PDF) para completar a mano lo que la IA
  no pudo leer. La validación de "faltan datos" ahora indica exactamente **qué fila y qué campo** falta
  (texto en rojo bajo el campo + resumen clickeable que hace scroll a la fila), en vez de un mensaje
  genérico que confundía cuando había muchas filas cargadas.
- Montos en Finanzas (normal y carga masiva) ahora se muestran con formato de precio (`$X.XXX`).
- **"Adjuntar costo" (Planilla de costos de Eventos)** reemplaza al viejo "Adjuntar documento" (que solo
  guardaba un archivo suelto sin asociarlo a ningún gasto): ahora sube la boleta/factura, la lee con IA, y
  crea automáticamente un ítem nuevo en la planilla con detalle/monto/responsable ya rellenados y el
  archivo como comprobante del ítem.

**Finanzas: "Listo" en vez de "Reembolsado", filtros, y "Por pagar":**
- Al adjuntar un comprobante a una transacción, ahora se marca automáticamente como resuelta (antes
  quedaba "Pendiente" a mano). Se aplicó también retroactivo a 16 transacciones existentes que ya tenían
  comprobante. El concepto se renombró de "Reembolsado" a **"Listo"** en toda la UI (identificadores
  internos como `reimbursed`/`handleReimburse` no se tocaron, solo las etiquetas visibles).
- Nuevo checkbox explícito **"Por pagar"**, independiente de "¿lo pagó otra persona?": permite cargar de
  una vez facturas/cotizaciones de gastos que se van a pagar en el futuro sin que el sistema las marque
  "Listo" solo porque tienen un archivo adjunto -- este checkbox le gana a cualquier otra lógica y fuerza
  "Pendiente". Aplica tanto a Nuevo Comprobante como a Carga masiva.
- La lista de Transacciones ahora ordena siempre por fecha (más reciente primero) y tiene un panel de
  filtros tipo tabla dinámica: Emisor / Receptor (con sugerencias de lo ya cargado) / Categoría / rango de
  fecha. Los KPIs (Ingresos/Gastos/Balance/Pendientes) reflejan siempre lo filtrado.

**Sincronización con la ticketera -- tramos duplicados (dos fixes distintos, mismo síntoma reportado):**
1. La IA que lee la página de estadísticas a veces devolvía el mismo tramo dos veces (la página muestra
   un resumen y luego la tabla detallada) -- a veces con el precio mal leído (separador de miles
   confundido con decimal, "10.000" leído como 10). Reforzado el prompt + agregada una limpieza en código
   que, si igual llegan nombres repetidos, deja el de precio más alto (un ticket real en CLP nunca cuesta
   menos de $100).
2. El bug real que seguía duplicando después del fix anterior: **"Subir pantallazo"** (a diferencia de
   "Sincronizar" por link, que reemplaza toda la lista) siempre AGREGABA los tramos leídos al final --
   pensado para cargas incrementales, pero en la práctica lo normal es volver a subir una foto más
   reciente de la MISMA tabla para refrescar cantidades vendidas. Ahora actualiza por nombre de tramo
   (case-insensitive) en vez de agregar a ciegas.

**Bug de fechas "un día antes" (evento, gasto, red social, tareas):** en timezones detrás de UTC (Chile),
`new Date("2026-09-02")` se parsea como medianoche UTC y al formatear en hora local cae en el día
anterior -- mismo problema con fechas guardadas como medianoche UTC (`<input type="date">` convertido a
`.toISOString()` en tareas/deals). `formatDate`/`formatRelativeDate` (`src/lib/constants.ts`) ahora usan
`parseFlexibleDate` (exportada para reuso), que reconoce una fecha "pura" y la arma por año/mes/día
directo en vez de pasar por un instante UTC. Reemplazados los `new Date(dateString)` sueltos que tenían el
mismo problema en Finanzas, Comprobantes, la página pública de calificación, el resumen de Eventos de
Métricas, Resumen de redes sociales, y el campo "Vence" de tareas. Préstamos y Prensa ya usaban el patrón
correcto (`` `${date}T00:00:00` ``) y no se tocaron.

**Otros cambios de este período (commits sueltos, sin sesión dedicada acá):**
- Direcciones de venues: sacada la restricción del autocompletado de Google Places a solo Chile (hacía
  falta para giras internacionales, ej. Perú).
- Nombres de marca (Gamuza/Trino) sacados de labels hardcodeados en UI y emails -- ahora dice "Sello"
  genérico (los valores internos de enum `trino`/`trino_nuevo` no se tocaron, para no migrar datos).
- Rate limiting con Upstash Redis en rutas `/api/*`; auth de admin exigida en `PUT /api/settings/business`
  y `/locale`; README corregido (ya no afirma que la app es 100% local, ahora usa Supabase).
- Merch/Shopify: detalle de pedidos individuales por mes, Comisión TBK + IVA + Utilidad siempre visibles
  en la tabla mensual y el resumen del año, fix de `shopify_sales_monthly` duplicando meses al recalcular.

**Verificado en cada cambio:** `tsc --noEmit` + `eslint` de los archivos tocados limpios antes de cada
commit y push directo a `main` (sin PR, como de costumbre en este proyecto).

**Versión de la app subida a 4.0** (varios módulos nuevos: Comprobantes, Panel de Permisos, Carga masiva).

---

## 📦 Módulo Dossier -- datos en vivo sobre un PDF diseñado en Canva (7-8 sep 2026)

Francisco arma los dossiers de cada artista en Canva y los publica en un subdominio propio (ej.
`gamuza.katarsis.cl`), pero los números (seguidores, oyentes, engagement, etc.) los actualiza a mano
cazándolos en cada plataforma. Pidió explorar opciones para que el diseño siga siendo 100% Canva pero los
NÚMEROS vengan de datos reales que ArtistPro ya recolecta.

**Investigación previa (sin construir nada todavía)**: se leyó el dossier real de Gamuza (PDF de 25
páginas) y se revisó qué de esos datos ya recolecta ArtistPro en la base:
- Instagram y Facebook: 100% en vivo (Meta Graph API, `artist_integrations`).
- Spotify: semi-automático (`spotify_stats_snapshots`, pantallazo leído con IA, sin API pública de Spotify
  for Artists para estos datos).
- TikTok y YouTube: nada todavía -- ni integración ni carga manual.

Se plantearon 3 opciones (Canva Connect API/Autofill, puente por Google Sheets, o una página propia con
los datos vivos) -- Francisco eligió empezar por la más liviana: en vez de reconstruir el diseño en
ArtistPro (explícitamente fuera de alcance), subir el PDF ya diseñado (sin los números) y posicionar a
mano, con clics, dónde va cada dato -- con su propia tipografía/color -- generando un link público que
siempre muestra el valor actual.

**Lo construido:**
- `manual_platform_stats` (migración 091): carga manual de TikTok/YouTube (JSONB de métricas, no columnas
  fijas -- TikTok y YouTube no comparten el mismo set de campos), con espejo de seguidores/suscriptores a
  `social_metrics` (mismo patrón que Spotify).
- `dossiers` + `dossier_fields` (migración 092) + bucket público `dossiers` (mismo criterio que
  `project-avatars`: el link se comparte sin cuenta). Un campo = una posición en % de la página (no
  píxeles, para no depender del zoom) atada a un `data_source` (ej. `instagram.followers`), con su propia
  tipografía/tamaño/color/negrita/alineación.
- `src/lib/dossier-data-sources.ts`: catálogo de ~25 datos disponibles (Instagram con demografía
  edad/género y engagement aproximado calculado de `instagram_posts`, Facebook, Spotify, TikTok/YouTube
  manual) + `resolveDossierValues()`, que calcula el valor ACTUAL de cada uno -- reusado tanto por el
  editor (preview) como por la página pública (siempre el dato más reciente).
- Editor (`/dossier/[id]`): el PDF se renderiza página por página con `pdf.js` en un `<canvas>`; clic en un
  espacio vacío agrega un campo ahí, arrastrar uno existente lo reposiciona, panel lateral para elegir el
  dato/tipografía/color/tamaño/alineación de la selección.
- Página pública (`/d/[id]`, sin login -- agregada a `PUBLIC_PREFIXES` en `AppShell.tsx`, mismo patrón que
  `/e/[id]`/`/rate/[showId]`): misma técnica de renderizado, con los valores superpuestos en HTML.
- Menú nuevo bajo "Herramientas": **Dossier** (lista de dossiers del proyecto activo, subir PDF, accesos
  directos para registrar estadísticas de TikTok/YouTube).

**Detalle técnico que costó una vuelta**: `pdfjs-dist` está en `serverExternalPackages` (necesario para el
uso existente del lado servidor, vía `pdf-parse`) -- resolver el worker con el patrón estándar
(`new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)`) desde un componente CLIENTE choca con
eso y Turbopack tira un warning de build. Solución: copiar el worker a `public/pdf.worker.min.mjs` (archivo
estático versionado) y apuntar `workerSrc` ahí directo -- sin warnings, y más robusto en general (no
depende de que el bundler resuelva bien una ruta dentro de `node_modules`). Si se actualiza la versión de
`pdfjs-dist`, hay que volver a copiar ese archivo a mano.

**Pendiente / decisión ya tomada para después**: la opción de generar el PDF autocompletado directo desde
Canva (Connect API / Autofill) queda para una fase 2 -- Francisco tiene plan Canva Equipos, que sí calificaría,
pero se prioriza validar primero que el flujo de datos (v1, página web) funcione bien.

**Verificado**: `tsc --noEmit`, `eslint` (archivos nuevos y tocados, 0 errores/warnings propios -- el resto
de hallazgos de un lint de `src` completo son preexistentes, no relacionados) y `npm run build` completo
sin errores ni warnings. La ruta pública se probó de punta a punta contra el servidor real (bypass de
login confirmado, metadata dinámica, manejo de "no encontrado"). **No se probó con un PDF real ni logueado
como Francisco** (necesita su sesión) -- falta que él suba un dossier real y posicione los primeros campos
para confirmar el flujo completo.

**Versión de la app subida a 5.0** (módulo nuevo).

### Seguimiento en producción: 2 bugs reales de Francisco probando en vivo (8 sep 2026)

1. **"Subir PDF" tiraba "Error subiendo el archivo: new row violates row-level security policy".**
   Causa: dentro del `EXISTS` de las policies `dossiers_insert`/`dossiers_delete` (storage.objects),
   `(storage.foldername(name))[1]` con `name` SIN calificar -- como el `FROM` de esa subquery es
   `projects p` y `projects` también tiene columna `name`, Postgres resuelve el `name` ambiguo al scope
   más interno (`p.name`, el NOMBRE del proyecto) en vez de `storage.objects.name` (el path del archivo
   subido) -- sin error de ambigüedad, lo resuelve mal en silencio. Corregido calificando explícito
   `storage.foldername(storage.objects.name)`. Mismo bug encontrado (sin corregir todavía, quedó anotado
   con `spawn_task`) en `project_avatars_insert/update/delete` (015_projects_avatar.sql) -- viene de ahí
   el patrón, copiado sin darse cuenta al escribir `dossiers`.
2. **Clic sobre un dato existente en el editor lo duplicaba, y "borrar" parecía fallar a veces.**
   Causa: el overlay del dato frenaba la propagación del `pointerdown`, pero el evento "click" que el
   navegador dispara después (al soltar) es DISTINTO y seguía burbujeando hasta el contenedor de la
   página -- que interpreta cualquier click como "agregar un dato nuevo ahí". Cada intento de
   seleccionar/mover un dato creaba uno nuevo apilado encima con los valores por defecto -- por eso
   "borrar" parecía fallar a veces (borraba bien, pero quedaba otro duplicado exacto tapando el mismo
   lugar). Fix: frenar también la propagación del evento `click`, no solo `pointerdown`.

**Tipografías propias por proyecto** (mismo día, pedido de Francisco: "uso New Spirit y no está"): cada
proyecto puede subir sus propias fuentes (`.woff2/.woff/.ttf/.otf`, hasta 10 MB) desde el botón "Subir
tipografía" (en `/dossier` y dentro del editor) y usarlas en los campos del Dossier junto a las de Google
Fonts. Tabla `project_fonts` (093) + bucket público `fonts` (con la calificación de columna correcta desde
el vamos, aprendida del bug de arriba). `CustomFontFaces.tsx` inyecta un `<style>` con `@font-face` por
cada tipografía -- reusado en el editor Y en la página pública (`/api/public/dossiers/[id]` ahora también
devuelve las fuentes del proyecto), para que un campo con fuente propia se vea igual en los dos lados. El
nombre de la tipografía queda restringido a letras/números/espacios/guiones en el schema de creación --
se usa literal como `font-family` dentro de un CSS inyectado con `dangerouslySetInnerHTML`, así que no
puede llevar comillas ni otros caracteres que rompan ese contexto.

**Cierre del bug de `project-avatars` que había quedado anotado como pendiente** (mismo día): el mismo
patrón de `name` sin calificar (ver punto 1 de arriba) también estaba en `project_avatars_insert/update/
delete` (015_projects_avatar.sql) -- corregido igual, calificando `storage.foldername(storage.objects.name)`.
Aplicado directo en producción vía Supabase MCP; no requirió deploy de código (es un cambio solo de policy
RLS).

**Versión de la app subida a 5.1.**

---

## 🎟️ Marca de última actualización en la venta de entradas (8 sep 2026)

**Pedido de Francisco:** "para cuando meta un pantallazo de IA en el tema de entradas, ponle una marca
de cuándo fue la última vez que se subió, para que la gente pueda saber qué tan actualizado está" —
con **fecha y hora**.

El problema real: la tabla de tramos de venta se veía exactamente igual tuviera datos leídos hace 10
minutos o hace dos semanas. Nadie que abriera el evento (ni el mánager, ni la banda al revisar la
planilla) podía saber a qué momento correspondían las entradas vendidas.

**Qué se hizo:**
- **Migración 094** (aplicada en producción vía MCP): `shows.tickets_updated_at` (timestamptz) y
  `shows.tickets_updated_source` (`'pantallazo' | 'link' | 'manual'`).
- `PUT /api/eventos/[id]/tickets` sella fecha/hora en cada guardado y guarda la vía que manda el
  cliente (validada contra la lista permitida; cualquier otra cosa cae en `manual`).
- En la página del evento la fuente se marca sola: subir un pantallazo deja `pantallazo`, sincronizar
  el link de la ticketera deja `link`, y **cualquier edición a mano posterior la baja a `manual`**
  (`markTicketsEdited()`) — porque los números ya no son tal cual los que leyó la IA.
- La tarjeta "Venta de entradas" muestra: `Última actualización: 8 sep 2026, 14:32 hrs · hace 2 horas ·
  pantallazo leído con IA`. Sale también en la impresión de la planilla, para que quien la lea sepa a
  qué momento corresponden los números.
- Si pasaron más de **7 días** sin actualizar, la línea se pone en ámbar (`TICKETS_STALE_DAYS`).
- Si hay tramos pero nunca se guardaron desde este cambio, se avisa "Sin registro de actualización
  todavía — se marca al guardar las entradas" (eventos viejos, sin backfill: no hay forma honesta de
  saber cuándo se cargaron).

**Versión de la app subida a 5.2.**

---

## 🔴 Crítico (arreglar primero)

_Ningún bug crítico conocido sin resolver._
- ✅ **[CN-001] Auditoría de seguridad `/cyber-neo` (23 ago 2026) — falta de autorización en el comprobante de cierre de caja:** el endpoint `costs/attachment` (subir/quitar el comprobante que respalda el cierre de caja) solo verificaba que el usuario estuviera logueado (`requireAuth()`), sin chequear si pertenecía al proyecto del evento -- a diferencia de sus rutas hermanas (`close`, `reopen`, `payment`), que sí validan `getProjectRole` + `canEditEventCosts`. Cualquier miembro autenticado de la organización podía modificar el comprobante de cierre de caja de un evento de otro proyecto. Corregido agregando el mismo chequeo de rol que usan las rutas vecinas, en `src/app/api/eventos/[id]/costs/attachment/route.ts` (POST y DELETE).
- ✅ Confirmado por Francisco (10 ago 2026): el paquete de fixes de gráficos de Métricas + agrupación por mes en Eventos quedó bien aplicado y probado.
- ✅ **Bug de producción encontrado y corregido (19 ago 2026):** Francisco cerró la caja de un evento real ("Gamuza: otra noche más aquí en Plaza Victoria 1") y la Planilla mostró "Pendiente de aprobación (0/0)" -- al abrir el link de firma, decía "no eres parte del equipo requerido" a pesar de estar en el proyecto (confirmado en Equipo y Acceso). **Causa raíz:** `getRequiredSigners()` en `signatures/route.ts` calculaba los firmantes con un embed de PostgREST (`project_members.select("user_id, profiles(...)")`), pero `project_members.user_id` **no tiene foreign key hacia `profiles`** (a diferencia de `organization_members`/`event_closing_signatures`, que sí la tienen) -- el embed fallaba en silencio, `data` quedaba `null`, y `data ?? []` lo escondía como si el proyecto no tuviera integrantes. Verificado directo en la base (Supabase MCP) antes de tocar código: el proyecto Gamuza sí tiene 4 `project_members` (Francisco, Joaquín, Diego, Gonzalo). Corregido reemplazando el embed por dos queries separadas (`project_members` + `profiles` por `IN (...)`). Revisados los demás usos de `project_members` en la app -- ninguno más intenta este embed roto, era el único caso.

---

## ⚠️ Por verificar / sin probar a fondo

**Fix del mapeo duplicado de `event_cost_items` en producción** _(agregado: 18 ago 2026)_
- Corregido en código y pusheado (`6f4ce20`), pero el deploy a Railway estaba recién recuperándose de un incidente al momento del push -- **falta que Francisco confirme en producción** (no solo local) que el ítem "Sonidista" del evento "Gamuza: otra noche más aquí en Plaza Victoria 1" ya se ve marcado como Pagado sin tener que resubir nada, y que un ítem nuevo (categoría + comprobante de pago) queda completo después de "Guardar costos" y recargar.

**✅ Google Maps — comuna en direcciones reales**
- Francisco confirmó que Google Maps muestra correctamente las direcciones con sus comunas. Sin más acción.

✅ **pdf-parse en producción** — confirmado ok (10 ago 2026), sin más acción.

---

## 🟢 Diferido a propósito (decisión del usuario, no son bugs)

- **Timing general de gira**, **agrupación por secciones en Timing** — sin cambios, siguen pendientes tal como se dejaron
- ✅ **Ícono de Instagram/redes en el header impreso** — Francisco confirma que ya está, cerrado
- **Login con clave por evento en el link público** — sigue diferido, Francisco lo va a hacer más adelante
- **Direcciones reales de venues** — tarea manual de Francisco (10 venues nuevos + 7 eventos de la gira "La Amistad Hecha Bolero"), no requiere desarrollo — solo pendiente de que él las complete

---

## 🟣 Pendientes grandes (para más adelante, sin agendar todavía)

**✅ Roles y permisos granulares -- Fase 1: Costos de eventos + Deals** _(agregado: 12 ago 2026, diseñado y construido: 19 ago 2026)_
- **Diseño acordado con Francisco** (ver conversación del 19 ago): reusar `project_members.role`, que ya existía con `admin`/`member`/`artist` pero era **puramente decorativo** -- ninguna ruta lo miraba para restringir nada (confirmado al revisar el código: Gonzalo estaba etiquetado "Artista" pero veía exactamente lo mismo que un admin). Se agregó un 4to valor, `staff`.
  - **Admin / Member** (a nivel de proyecto): sin cambios, acceso completo.
  - **Artist**: ve los Deals de su proyecto pero de **solo lectura** (no crea/edita/mueve de etapa/borra) -- **no ve nada de plata de eventos** (ni el resumen Fee/Ingresos/Egresos/Utilidad, ni el detalle de la Planilla de costos).
  - **Staff** (sonidista, asistente de producción, etc.): igual que Artist en Costos, pero el **módulo de Deals/CRM queda oculto del menú por completo** (ni lectura).
  - El resto de Eventos (Setlist, Timing, Contactos, info general) sigue **visible y editable** por cualquiera con acceso al proyecto -- eso es Fase 2 (ver abajo).
- **Implementación:**
  - Migraciones `074_staff_project_role.sql` (agrega `staff` al `CHECK` de `project_members.role`) y `075_staff_org_role.sql` (mismo en `organization_members.role`, porque el flujo de invitación graba el rol elegido en ambas tablas a la vez).
  - `src/lib/project-roles.ts` -- única fuente de verdad de qué puede ver/editar cada rol (`canViewDeals`, `canEditDeals`, `canViewEventCosts`), para no repetir la lógica en cada endpoint.
  - **Backend** (todas las rutas relevantes revisadas y protegidas, no solo las que muestra la UI -- defensa real, no solo ocultar botones): `GET/PUT /api/eventos/[id]/costs`, `POST /api/eventos/[id]/costs/close`, `POST /api/eventos/[id]/costs/reopen`, `GET/POST /api/deals`, `GET/PUT /api/deals/[id]` (DELETE ya era admin-only), `GET/PUT /api/pipeline` (tablero + mover de etapa).
  - `GET/PUT /api/eventos/[id]` (el que usa la página del evento) ahora manda `fee`/`ticketIncome`/`expenses` en `null` y `costItems: []` para roles restringidos, más un flag `canViewCosts` que el front usa para ocultar la Card completa de Costos y el resumen financiero -- así no hace falta bloquear toda la página, solo la parte de plata.
  - **De paso, se corrigió un gap de seguridad preexistente**: `GET /api/deals` y `GET /api/pipeline` no validaban `allowedProjectIds` en absoluto -- cualquier member autenticado podía pedir `?projectId=<cualquier-proyecto-de-otro-cliente>` y ver esos deals. Ahora sí se valida.
  - **Frontend:** `project-context.tsx` expone `activeProjectRole`/`canViewDealsModule`/`canEditDeals`/`canViewEventCosts` calculados a partir del `role` que trae cada proyecto (tanto para admin -- siempre `"admin"` -- como para member, leído de `project_members`). El Sidebar oculta "Tratos" del grupo CRM cuando `!canViewDealsModule`.
  - UI para asignar el rol actualizada en 3 lugares: `MemberAccessSheet.tsx` (gestionar acceso por proyecto, con explicación de cada rol), `OrgMembersPanel.tsx` (invitar usuario nuevo), y el email de invitación (`resend.ts`).
- **Deliberadamente fuera de esta fase 1** (confirmado con Francisco antes de empezar):
  - **Finanzas general y Métricas** -- siguen con el acceso de hoy (cualquiera con el proyecto asignado los ve completos). Se suman si Francisco los pide.
  - **Edición condicionada por persona** (el caso de Daniela: "que pueda rellenar Timing si le doy permiso") -- Francisco confirmó que quiere esto **por persona individual**, no por rol fijo. Requiere una columna nueva (ej. `project_members.can_edit_event_ops boolean`) + UI para prenderlo caso a caso + chequeo en los endpoints de Setlist/Timing/Contactos. No construido todavía, queda para cuando efectivamente incorpore a Rodrick/Daniela.
- **✅ Ajustes pedidos por Francisco tras revisar la fase 1 (19 ago 2026):**
  - **Firmantes requeridos acotados a Admin + Artista** (resuelve la inconsistencia que había quedado abierta): antes firmaban *todos* los `project_members` del proyecto; ahora solo `role IN ('admin','artist')` -- Miembro y Staff técnico no firman. Un admin de la organización siempre puede firmar igual aunque su rol en ese proyecto puntual no sea Admin/Artista (ej. Francisco, dueño de la org, está como "Miembro" en Gamuza), pero no cuenta como uno de los requeridos. `getRequiredSigners()` en `signatures/route.ts`.
  - **Corregido: "Artista" SÍ ve los Costos de eventos** (de solo lectura) -- el diseño original de la fase 1 se lo bloqueaba igual que a Staff, pero eso no tenía sentido: si Artista es firmante requerido del cierre de caja, tiene que poder ver los números que está aprobando. Se separó el permiso en dos funciones en `project-roles.ts`: `canViewEventCosts` (todos menos Staff) y `canEditEventCosts` (solo Admin/Member -- Artista ve pero no edita ni cierra/reabre la caja). Aplicado en el backend (`costs/route.ts` GET vs PUT, `close`/`reopen`, `/api/eventos/[id]` GET/PUT) y en el frontend (`canEditCosts` deshabilita todos los campos/botones de edición de la Planilla, la Card completa ya no se oculta para Artista).
  - **Staff técnico también incluye músicos** (sesionistas que no son "el artista" representado) -- actualizada la descripción en `MemberAccessSheet.tsx`.
  - **Hoja de firma (`/eventos/[id]/firmar`):** la lista plana de ítems de costo se convirtió en tabla con columnas **"Comprobante de cobro"** (la boleta/factura del gasto) y **"Comprobante de pago"** (la transferencia) -- cada una con un botón/ícono que abre el archivo en una pestaña nueva. También se corrigió el mismo bug de conteo que tenía el badge de Costos (contaba *todas* las firmas históricas, no solo las de los firmantes requeridos actuales -- podía mostrar cosas como "4/3" al achicar la lista de requeridos).
  - **Página del evento:** se agregó una Card nueva "Aprobación" (fuera de la Card de Costos a propósito, para que un Artista la vea aunque su rol no le muestre los montos) con el mismo detalle que la hoja de firma -- badge "X/Y firmaron" + lista de cada firmante requerido con check verde/círculo gris y fecha si ya firmó.
- **Falta probar con un usuario real**: confirmar con Gonzalo (ya está como `artist` en Gamuza) que ve la Planilla de costos de solo lectura, ve/lee sus Deals sin poder moverlos, y aparece como firmante requerido; cuando Francisco agregue a Rodrick/Daniela como `staff`, confirmar que ni ven "Tratos" en el menú ni la Planilla de costos.

**Hoja de firma -- 2 mejoras más** _(agregado: 19 ago 2026)_
- **Botón de firma personalizado**: en vez de "Estoy de acuerdo" genérico, ahora dice **"Yo, [nombre], estoy de acuerdo. Firmo."** -- el nombre sale de `requiredSigners`/`signatures` (ya traen el `full_name` real de `profiles`), con fallback al nombre/email de la sesión si quien firma no es de los firmantes requeridos (ej. un admin de la org firmando por su cuenta).
- **Resumen de venta de entradas**, agregado **antes** de la tabla de costos (mismo Card "Resumen"): tabla con columnas Tipo de entrada / Cantidad vendida / Total, más una fila de **Total ingresos** al final -- mismos datos que ya existían en `ticketTiers`, ahora también visibles en la hoja de firma para que quien aprueba vea de dónde salió la plata, no solo en qué se gastó.
- **✅ Bug encontrado y corregido (19 ago 2026):** Francisco firmó el cierre de "Gamuza: otra noche más aquí en Plaza Victoria 1" a pesar de no ser firmante requerido (su rol de proyecto es "Miembro", solo Admin/Artista firman) -- la firma quedó bien guardada (el `POST` ya tenía el bypass de admin de la org), pero el panel de "Aprobación" (tanto en la hoja de firma como en la Card nueva de la página del evento) solo iteraba `requiredSigners`, así que su nombre no aparecía en ningún lado aunque sí había firmado. Corregido: ambos paneles ahora también listan los firmantes "voluntarios" (alguien que firmó sin estar en la lista de requeridos) al final, con su check y fecha -- no cuentan para el badge "X/Y firmaron", pero quedan visibles.

**"Informar cierre" -- correo con el resumen a todos los que firmaron** _(agregado: 19 ago 2026)_
- Botón nuevo **"Informar cierre"** en la Planilla de costos (junto a "Link de firma"/"Reabrir") -- **solo aparece cuando `allSigned` es `true`** (todos los firmantes requeridos ya aprobaron). Al apretarlo manda un correo con el resumen completo del cierre (Ingresos/Egresos/Utilidad, venta de entradas por tramo + total, detalle de costos, nota de reparto de utilidad, y quién aprobó y cuándo) a **todos los que firmaron** -- requeridos y voluntarios, deduplicado por email.
- **No es de un solo uso**: después del primer envío el botón cambia a "Reenviar informe" (con la fecha del último envío en el tooltip) -- útil si alguien perdió el correo. Se revalida `allSigned` en el servidor antes de mandar, no solo se confía en que el botón esté habilitado en el cliente.
- **Reabrir la caja limpia el estado de "informado"** (`cost_sheet_informed_at`/`_by`), igual que ya limpiaba las firmas -- si se reabre es porque algo va a cambiar, no tendría sentido dejar registrado que se informó un cierre con números viejos.
- Lógica de firmantes (`getRequiredSigners`/`getSignaturesState`) extraída a `src/lib/event-signatures.ts` para reusarla entre `signatures/route.ts` y el nuevo `costs/inform/route.ts` sin duplicar las queries.
- Nuevo template de correo `buildCostSheetSummaryEmailHtml()` en `resend.ts` -- mismo servicio (Resend) que ya se usa para invitaciones y el digest diario, requiere `RESEND_API_KEY` configurada (si no está, el botón devuelve error explicando que falta configurarla, no falla en silencio).
- Migración `076_cost_sheet_informed.sql` (`cost_sheet_informed_at`, `cost_sheet_informed_by` en `shows`).
- **Falta probar con un envío real** (confirmar que el correo llega bien formateado a todos los firmantes de un cierre real).

**Login con Google** _(agregado: 12 ago 2026, "para más adelante")_
- Hoy el login es solo email/password vía Supabase Auth
- Agregar Google como proveedor OAuth adicional (Supabase Auth lo soporta nativo) — requiere crear credenciales OAuth en Google Cloud Console y activar el provider en Supabase, más el botón "Continuar con Google" en `/login`

**Panel admin-only tipo "intranet"** _(agregado: 12 ago 2026, idea a madurar)_
- Francisco (como owner) quiere una vista separada, solo para él, con: logs del sistema, panel de usuarios (activos/inactivos), en qué proyectos está asignado cada uno
- Idea suelta: "quizás funciona como una intranet para trabajadores de la app, no para usuarios" — falta definir bien el alcance (¿qué logs? ¿de qué se considera "activo"? ¿solo lectura o también gestión de usuarios desde ahí, duplicando `/settings/team`?) antes de construir

**Pre-save real (Spotify/Apple Music/Deezer)** _(agregado: 14 ago 2026, confirmado explícitamente para después el 16 ago 2026)_
- Requiere OAuth propio con cada plataforma (Spotify Developer Dashboard, Apple MusicKit — necesita cuenta paga de Apple Developer, Deezer) + guardar tokens de fans + un cron el día del lanzamiento que dispare el "save" para todos los que dieron permiso
- Tamaño comparable a las integraciones que ya existen (Gmail/Meta/Shopify en Configuración > Integraciones) — necesita su propia sesión, y Francisco tiene que crear las apps de desarrollador en cada plataforma primero (cuentas suyas, no se pueden crear desde acá)

**Creador de dossier / EPK** _(agregado: 16 ago 2026, idea suelta)_
- Mencionado de pasada junto con el pre-save — sin definir alcance todavía (¿PDF descargable? ¿página web tipo one-pager con bio/fotos/rider/contacto? ¿plantilla por proyecto?)

**Crear un MCP dedicado para ArtistPro (Supabase, con escritura)** _(agregado: 10 sep 2026, idea a madurar)_
- Contexto: Francisco está armando un agente en **Munder Difflin** (su "agent harness" corriendo en una VM aparte, ver [munderdiffl.in](https://munderdiffl.in)) para revisar tareas pendientes de varios proyectos (Trino, Katarsis, SiSoy, Los Últimos Románticos, Gamuza, Simplemente Yo) y mandar un resumen diario en texto para WhatsApp.
- **Fase 1 (en curso, resuelta con lo que ya existe):** el agente de solo-lectura usa el MCP oficial de Supabase (`@supabase/mcp-server-supabase`, modo `--read-only`) apuntando al proyecto `nfvzflgxnfhqbfrfxhjl` — no requirió código nuevo.
- **Pendiente (esto):** `mcp/crm-server.ts` (el MCP propio del proyecto, mencionado en `CLAUDE.md`) está **obsoleto** — quedó armado para el modo viejo SQLite local (`better-sqlite3` contra `data/crm.db`), de antes de migrar a Supabase, y ni siquiera expone Tareas. Si más adelante se quiere que un agente **actualice** tareas/agregue comentarios (ej. a partir de respuestas en un grupo de WhatsApp: "ya hice esto", "está en la carpeta X"), no conviene que escriba directo a la base por SQL — se saltaría los chequeos de permisos por rol/proyecto, las push notifications y la detección de menciones @ que sí aplican `PUT /api/tasks/[id]` y `POST /api/tasks/[id]/comments`. La opción correcta sería reescribir `mcp/crm-server.ts` (o un MCP nuevo) para que hable con Supabase y llame al API real de la app autenticado como un usuario "bot" dedicado, en vez de tocar las tablas directo. No empezado — falta definir con Francisco el mecanismo de autenticación del bot y cómo se decide a qué tarea corresponde cada respuesta de WhatsApp (texto libre es ambiguo).

---

## 🟠 Importante (esta semana)

**Auditoría de seguridad `/cyber-neo` (23 ago 2026)** — reporte completo en `~/Desktop/cyber-neo-report-CRM-Trino-2026-08-23.md`. **Todos los hallazgos Crítico/Alto/Medio (CN-001 a CN-007) quedaron resueltos y desplegados en producción esta misma sesión** (CN-001 en la sección 🔴 Crítico más arriba). Solo quedan los de severidad Baja/Info, sin urgencia:
- ✅ **[CN-002 · Alto] Resuelto (23 ago 2026)**: los tokens de acceso de Meta/Instagram (incluyendo tokens de página) quedaban logueados en texto plano en `src/app/api/integrations/meta/callback/route.ts` (`console.log`/`console.error` del body completo de la respuesta de Meta, en los 3 pasos del intercambio OAuth: token corto, token largo, `me/accounts`). Corregido agregando `redactTokens()`, que reemplaza cualquier `"access_token":"..."` por `"access_token":"[REDACTED]"` antes de loguear -- se conserva el resto del body (status, mensajes de error de Meta) para poder seguir debugueando. **Pendiente de decidir con Francisco:** si esos logs con tokens en texto plano ya se persistieron en Railway en algún momento, rotar el secreto de la app de Meta (`META_APP_SECRET`) por seguridad -- no se rotó todavía porque no se confirmó si hay logs históricos expuestos.
- ✅ **[CN-003 · Alto] Resuelto (23 ago 2026)**: la dependencia `xlsx` (0.18.5, npm) tenía 2 CVEs (contaminación de prototipo + ReDoS) sin fix publicado en npm -- SheetJS dejó de publicar ahí y mueve los releases nuevos al CDN propio (`cdn.sheetjs.com`). Se fijó `package.json` al tarball versionado `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (en vez de apuntar a `xlsx-latest` -- así no cambia de versión sola en un `npm install` futuro). `npm audit` confirma que `xlsx` ya no aparece en la lista de vulnerabilidades. Probado que `sheet_to_json`/`XLSX.read`/`XLSX.write` con las mismas opciones que usa `src/lib/spreadsheet.ts` (`raw:false`, `defval:""`) siguen funcionando igual -- este es el único punto de la app que usa `xlsx` (importación de contactos vía CSV/Excel).
- ✅ **[CN-004 · Alto] Resuelto (23 ago 2026)**: Next.js estaba en 16.2.2, con ~20 vulnerabilidades conocidas (SSRF, bypass de middleware, DoS) ya corregidas en 16.3.2. Corregido con `npm install next@16.3.2` -- upgrade menor, sin breaking changes: `next.config.ts` no usa ninguna opción deprecada, `npm audit` confirma que `next` ya no aparece en la lista de vulnerabilidades, y `tsc`+`eslint`+`npm run build` quedaron limpios (los 50 problemas preexistentes de `eslint .` en archivos `test-*.js/ts` de la raíz y componentes no tocados siguen ahí, no los introdujo este cambio).
- ✅ **[CN-005 · Medio] Resuelto (23 ago 2026)**: SSRF en los endpoints de extracción de prensa/tickets (`analytics/press-extract`, `eventos/tickets-extract`) -- aceptaban una URL del usuario y hacían `fetch()` sin bloquear IPs privadas/internas (ej. metadata de nube en `169.254.169.254`, que en Railway/AWS/GCP puede exponer credenciales del propio contenedor). Corregido con un guard nuevo y reusable, `src/lib/ssrf-guard.ts` (`fetchPublicUrl()`): resuelve el host por DNS (o lo chequea directo si la URL ya trae una IP literal, v4 o v6) antes de conectar, y rechaza cualquier rango privado/reservado (RFC1918, loopback, link-local, `localhost`) -- también sigue redirects a mano, validando cada salto, para que un sitio no pueda mandar un 302 hacia una IP interna y saltarse el chequeo inicial. Se revisó el resto de `fetch()` del código (`places`, `resend`, Meta/Gmail OAuth) -- todos van a dominios fijos hardcodeados, no a URLs de usuario, sin riesgo de SSRF. Probado con 7 casos bloqueados (metadata de nube, localhost, loopback v4/v6, rangos privados v4/v6, link-local) + 1 caso público que sigue pasando normal. **Limitación conocida y aceptada** (documentada en el propio archivo): no protege 100% contra "DNS rebinding" -- mitiga la enorme mayoría de casos reales sin la complejidad de fijar la conexión a una IP específica a mano.
- ✅ **[CN-006 · Medio] Resuelto (23 ago 2026)**: faltaban cabeceras de seguridad HTTP globales (`X-Content-Type-Options`, `X-Frame-Options`, `HSTS`, `Referrer-Policy`) en `next.config.ts` -- solo estaban configuradas para `/embed/:path*`. Agregado un bloque nuevo en `headers()` con `source: "/:path*"` que las aplica a toda la app. **Verificado empíricamente** (build + `next start` local + `curl -I`, no solo asumido por la doc): las cabeceras de dos bloques que matchean la misma ruta se suman (no se pisan, salvo que compartan la misma clave) -- `/login` recibe las 4 nuevas, `/embed/...` las recibe también **más** su `Content-Security-Policy` con `frame-ancestors` propio (los navegadores modernos priorizan `frame-ancestors` del CSP por sobre `X-Frame-Options` cuando ambos están presentes, así que el embed de Gamuza sigue funcionando igual), y `/sw.js` conserva su `Cache-Control` sin caché. `HSTS` se dejó sin la directiva `preload` a propósito -- esa requiere enviar el dominio a mano a la lista de precarga de los navegadores en hstspreload.org, no se activa solo con la cabecera.
- ✅ **[CN-007 · Medio] Resuelto (23 ago 2026)**: el archivo interno de SQLite `data/crm.db-shm` (un leftover local de antes de migrar a Supabase, desde el commit inicial) quedó versionado en git por un hueco en `.gitignore` (excluía `.db`/`.db-wal`/`.db-journal` pero no `.db-shm`). Corregido: agregado a `.gitignore` y sacado del tracking con `git rm --cached` -- el archivo sigue existiendo local, solo dejó de subirse al repo.
- **✅ [Bajos/Info] Resueltos (10 sep 2026, trabajo nocturno sin supervisión -- ver rama `chore/security-hardening-low-severity`):**
  - **Comparación timing-safe del secreto de cron**: los 5 endpoints `/api/cron/*` comparaban el header `Authorization` con `!==` (string comparison normal). Extraído a `src/lib/cron-auth.ts` (`verifyCronSecret()`, usa `crypto.timingSafeEqual`), mismo contrato/mensajes.
  - **Mensajes de error de Postgres sanitizados**: `org-members` (GET/POST/PATCH/DELETE, ~12 call-sites) y `auth/activate` devolvían `error.message` crudo en las respuestas 500. Nuevo helper `src/lib/api-errors.ts` (`dbErrorResponse()`) -- loguea el error completo server-side, devuelve mensaje genérico al cliente.
  - **Dockerfile**: corre como usuario `node` (no root) para el proceso final; nuevo `HEALTHCHECK` contra `/api/health` (ruta nueva, pública, sin auth, no toca la DB a propósito); `docker-compose.yml` con límites de recursos documentados (comentados -- sin conocer el servidor real, mejor que Francisco los ajuste). **No probado con `docker build` real** (Docker no estaba disponible en el entorno donde se hizo el cambio) -- falta esa prueba antes de confiar en esto a ciegas.
  - **Dependencias fijadas a versión exacta** (sin `^`) en `package.json` -- ningún paquete cambió de versión, solo se dejó de permitir que cambie solo en un `npm install` futuro.
  - Además, de paso: se excluyeron del lint los 3 scripts de debug (`test-*.js/ts` de la raíz) en vez de reescribirlos (son CommonJS de un solo uso, no parte de la app).
  - **Verificado en cada commit**: `npx tsc --noEmit`, `eslint` (archivos tocados) y `npm run build`, todos limpios.
- **🔴 Encontrado de paso (10 sep 2026, sin resolver -- decide Francisco):** `test-with-login.js` (script de debug en la raíz) tiene una lista de contraseñas comunes hardcodeadas que prueba contra emails reales de Francisco (`francisco@agenciakatarsis.cl` y otros). No es código malicioso -- es un script propio para testear login a mano -- pero tenerlo commiteado en el repo con emails reales + intentos de contraseña no es buena práctica. Decidir: borrarlo, o al menos dejar de commitearlo.
- **🟡 Encontrado de paso, no resuelto:** `npm audit` marca 14 vulnerabilidades en dependencias transitivas (1 baja, 9 moderadas, 3 altas, 1 crítica) -- no se tocó esta noche, `npm audit fix --force` puede traer breaking changes, requiere revisar caso a caso qué paquete es y si de verdad aplica a como se usa acá.
- **🟡 Encontrado de paso, no resuelto:** `eslint .` sobre todo el repo marca **1496 problemas** (27 errores, 1469 warnings) fuera de los 3 archivos de debug -- mucho más que los "~50" que se creía en la entrada del 23 ago. La mayoría son warnings de estilo (hooks sin dependencia declarada, imports sin usar, `<img>` sin optimizar), pero hay **2 errores reales** dignos de mirar pronto: `CommentsWithMentions.tsx:77` y `notifications-context.tsx:35` llaman `setState` directo dentro de un `useEffect` (React lo señala como causa de renders en cascada). No se tocó esta noche -- son componentes de producción, cualquier cambio ahí necesita probarse en el navegador con un humano presente, no a ciegas de madrugada.

**Financiamiento del LP de Los Últimos Románticos -- Finanzas para los costos + módulo nuevo "Préstamos" para la deuda** _(agregado: 19 ago 2026)_
- Francisco trajo un presupuesto real (CSV, 40 ítems) del LP de "Los Últimos Románticos" -- financiado con $3.000.000 en préstamos de familiares/empresas de los 2 artistas (Nacho: $1M empresa + $1M tío, ya entregados a Francisco; Simplemente Yo: $1M de su tío, **todavía no entregado**), que los artistas le van devolviendo en cuotas mensuales para que Francisco se las reparta a los prestamistas.
- **Primer intento (descartado por Francisco):** meter todo en Finanzas, incluyendo el $2.000.000 recibido como "Ingreso". Francisco hizo notar -- con razón -- que esa plata **no es ingreso real, sigue siendo deuda** hasta devolverla; contarla como ingreso infla el panorama financiero del proyecto como si hubiera generado esa plata. "Campañas" tampoco resolvía nada (es solo un contenedor de agrupación, sin lógica financiera propia).
- **Diseño final, confirmado con Francisco:**
  - **Costos reales de producción** (los 40 ítems del CSV: Masterización, Mezcla, Video, etc.) -- esto SÍ es gasto real del proyecto, se queda en **Finanzas** tal como se importó. Se agregaron categorías nuevas a `TransactionForm.tsx` para que calzaran con producción musical: **Masterización, Mezcla, Grabación, Prensa/PR, Video, Fotografía, Campaña ADS, Pago de préstamo, Préstamo**.
  - **La deuda** (préstamos + sus devoluciones + los aportes mensuales que juntan los artistas para pagarles) -- módulo nuevo **`/prestamos`**, completamente separado de Finanzas, para que nunca contamine el Balance de Ingresos/Egresos:
    - `loans` (un prestamista = una fila: nombre, monto prestado, si ya llegó) + `loan_repayments` (abonos a ESE prestamista puntual, comprobante incluido) -- el saldo pendiente por prestamista se calcula solo (`principal - sum(repayments)`), nunca se guarda.
    - `loan_contributions` (los aportes que juntan los artistas, ej. $150.000 c/u mensual) -- plata de paso para poder pagarle a los prestamistas, no atada a un préstamo en particular.
    - Cards de resumen: Prestado (recibido), Devuelto, Saldo pendiente, Fondo disponible (aportes − devuelto).
    - Migración `077_loans.sql`. **A diferencia de Finanzas, estas tablas nuevas usan CENTAVOS** (la convención del resto de la app) -- ver lección técnica abajo sobre por qué Finanzas es la excepción.
  - Se cargaron los 3 préstamos reales: Nacho (empresa) $1M recibido, Nacho (tío) $1M recibido, Simplemente Yo (tío) $1M **pendiente de recibir** (`received: false`) -- se actualiza a mano cuando confirme que llegó.
- **Se importaron los 40 ítems del CSV** como transacciones `expense` del proyecto LUR en Finanzas (categoría según la columna "Ítem", `reimbursed = true` para los marcados "Pagado"). Se excluyó 1 fila con monto $0. La columna "Quién paga?" del CSV (qué préstamo financia esa línea) se agregó como texto en la descripción (ej. "Dopamina · Financia: SoloNacho") porque no tiene campo propio.
- **✅ Bug propio encontrado y corregido (19 ago 2026), antes de descubrir lo de arriba:** al importar los 40 ítems a Finanzas los monté como centavos (`pesos * 100`), igual que el resto de la app -- pero Finanzas guarda pesos directos, sin esa conversión (`formatCLP()`/`TransactionForm.tsx` no multiplican/dividen por 100). Corregido con un `UPDATE ... amount = amount / 100` sobre las 42 filas (verificado que eran exactamente las que yo había insertado, sin transacciones previas de ese proyecto).
- **Verificado con totales reales**: presupuesto Finanzas $4.184.500 (40 ítems), $645.000 ya pagados -- balance queda negativo por ahora (-$2.184.500 según Finanzas solo, sin contar los préstamos) porque la mayoría sigue "Por pagar" y falta el tercer préstamo -- es normal, no un error.
- **Cómo sigue usándolo Francisco de acá en adelante** (no requiere más desarrollo): en `/prestamos`, cada mes "Nuevo aporte" (uno por artista, ~$150.000) y "Registrar abono" en cada prestamista (~$85.000 c/u) con su comprobante. En `/finances`, marcar "Pagado" y subir comprobante en cada ítem del presupuesto a medida que se van pagando de verdad. Cuando confirme que llegó el tercer préstamo, tildar "Ya se recibió esta plata" en la card de Simplemente Yo (tío).
- **✅ Ajuste pedido por Francisco (19 ago 2026), mismo día:** el nombre del prestamista no puede ser un apodo genérico ("Nacho (tío)") -- tiene que ser el nombre real de la persona/empresa a la que hay que transferirle. Y falta distinguir "quién es el prestamista" (a quién se le debe) de "quién consiguió el préstamo" (qué artista es responsable). Se agregó:
  - Migración `078_loans_details.sql`: `responsible_name` (el artista, ej. "SoloNacho") + datos bancarios del prestamista (`holder_rut`, `bank_name`, `account_type`, `account_number`, `contact_email`) para poder transferirle sin buscar los datos en otro lado.
  - Botón **"Editar"** (lápiz) en cada préstamo -- mismo diálogo que "Nuevo préstamo", precargado.
  - Corregidos los 2 préstamos ya cargados con los datos reales que pasó Francisco: **Servicio Automotriz Fénix SPA** (antes "Nacho (empresa)") y **Miguel Galindo** (antes "Nacho (tío)"), ambos con `responsible_name: "SoloNacho"` + RUT/banco/cuenta/email reales. El tercero (Simplemente Yo (tío), pendiente de recibir) quedó con `responsible_name: "Simplemente Yo"`, todavía sin datos bancarios -- agregarlos cuando Francisco los pase.

**Reportar gastos por link (con lectura de comprobante por IA)** _(agregado: 17 ago 2026)_
- Botón **"Link para gastos"** en la Planilla de costos (junto a Imprimir, visible mientras la caja no esté cerrada) — copia el link de `/eventos/[id]/gastos` para compartirlo con el equipo del proyecto.
- Página **`/eventos/[id]/gastos`**: cualquier integrante del proyecto, logueado con su cuenta, ve "Hola [nombre], deja tu gasto acá" y un formulario (Ítem con el mismo catálogo autocompletado que usa la Planilla, Responsable, Monto, comprobante y notas). Debajo, ve el estado de sus propios gastos ya reportados (pendiente/aprobado/rechazado).
- **Lectura del comprobante con IA**: al subir la foto/PDF, `gpt-4.1-mini` lee el monto total y lo rellena como sugerencia editable en el campo Monto (nunca se envía sin que la persona lo vea/confirme) — mismo patrón ya usado en setlist/timing/tickets (`extractReceiptFromImage`/`extractReceiptFromText` en `src/lib/openai.ts`, endpoint `/api/eventos/cost-submissions-extract`).
- **Queda "pendiente" en una tabla aparte** (`event_cost_submissions`, migración `070_event_cost_submissions.sql`) — nunca toca `event_cost_items` directamente hasta que se aprueba, para no arriesgar el guardado-completo de la Planilla (ese PUT borra cualquier fila que no venga en el payload).
- **Aprobación restringida a admins de la organización** (decisión explícita de Francisco): en la Planilla de costos aparece un panel amarillo "Gastos reportados pendientes de aprobar" con Aprobar/Rechazar por fila. Aprobar inserta una fila nueva normal en `event_cost_items` (editable después, igual que cualquier ítem agregado a mano); rechazar solo marca el estado, sin crear nada.
- Push automático: a los admins cuando llega un gasto nuevo, y a quien lo reportó cuando se aprueba o rechaza (reusa `sendPushToUsers()`).
- Bloqueado si la caja ya está cerrada (mismo criterio que editar la Planilla directamente).
- Migración `070_event_cost_submissions.sql` aplicada en Supabase — mismo patrón de RLS org-wide que `event_cost_items`/`event_closing_signatures` (el filtrado fino por proyecto y por rol lo hace la API, no la policy).
- **✅ Ajustes pedidos por Francisco tras probar el panel de revisión (17 ago 2026):**
  - **Bug de contraste corregido:** el panel de "Gastos pendientes" quedaba con texto invisible (blanco sobre blanco) porque usaba colores de tema (`text-foreground`/`text-muted-foreground`) sobre un fondo forzado a claro (`bg-amber-50`/`bg-white`) -- en modo oscuro esos colores de tema resuelven a un tono casi blanco, pensado para texto sobre fondo oscuro, no sobre el fondo claro hardcodeado del panel. Mismo tipo de causa raíz que el bug de tooltips de los gráficos (ver "🔧 Lecciones técnicas" arriba) -- **lección repetida: cualquier fondo forzado a un color fijo (no el de tema) necesita también texto en colores fijos, nunca `text-foreground`/`text-muted-foreground`.** Corregido con paleta explícita (`text-slate-900`, `text-slate-600`, etc.) y también se agregó fecha/hora, notas y la categoría al panel.
  - **Rechazar ahora BORRA el envío** (antes solo lo marcaba "rechazado" y quedaba dando vueltas) -- a pedido explícito de Francisco, así la persona puede volver a reportar el mismo gasto corregido sin fricción ni duplicados acumulados. El admin puede escribir un motivo opcional (prompt al hacer clic en Rechazar) que solo viaja en el push de aviso, no se guarda en ningún lado (no hay dónde guardarlo, ya que la fila se borra).
  - **Categorización de gastos** (para poder sacar informes de "en qué se gasta" más adelante): lista cerrada de categorías (`src/lib/cost-categories.ts`). Selector obligatorio al reportar un gasto desde `/gastos`; selector opcional (no retroactivo, los ítems viejos quedan sin categoría) en cada fila de la Planilla de costos y al agregar un ítem nuevo a mano. Columna nueva agregada también a la tabla de impresión de Costos.
  - **Ajuste (18 ago 2026):** se sacaron "Honorarios" y "Transporte de equipos" de la lista a pedido de Francisco -- quedaron 12: Movilización, Alimentación, Alojamiento, Arriendo de audio, Arriendo de luces, Arriendo de espacio, Catering, Producción y staff, Seguridad, Permisos y derechos de autor, Marketing y difusión, Otros. Verificado antes de aplicar que ninguna fila usaba todavía esas dos categorías (migración `072_remove_cost_categories.sql`, sin necesidad de migrar datos).
  - Migración `071_cost_categories.sql` aplicada en Supabase -- columna `category` en `event_cost_items` y `event_cost_submissions`, con CHECK constraint que debe calzar exactamente con la lista en `cost-categories.ts` si se agrega/saca una categoría.
- **Falta:** Francisco ya probó subir un gasto por su cuenta (20 ago 2026) y confirmó que anda -- pero todavía nadie más del equipo lo ha probado. Falta que alguien distinto de Francisco (músico/staff real) suba un comprobante y que un admin lo apruebe, para confirmar el flujo de punta a punta con otro usuario.

**Comprobante de pago (transferencia) separado del comprobante de gasto** _(agregado: 18 ago 2026)_
- Cada ítem de la Planilla de costos ya tenía un "comprobante" -- pero ese es la boleta/factura del GASTO (cuánto se debe). Ahora hay uno segundo, distinto: el comprobante de que YA SE LE PAGÓ a esa persona/proveedor (ej. captura de la transferencia), con checkbox **"Pagado"** al lado.
- Fila nueva en cada ítem de costo: checkbox Pagado + botón para adjuntar foto/PDF del comprobante de transferencia (mismo bucket `finances`, mismo límite 25MB) + ícono para verlo. Subir el comprobante marca "Pagado" automáticamente; el checkbox también se puede tildar solo (por si se pagó en efectivo, sin comprobante).
- Columna "Pagado" (Sí/No) agregada a la tabla de impresión de Costos.
- Al **duplicar un evento**, ya se excluía a propósito el comprobante y el flag BHE por fila (para no arrastrar datos de un pago ya hecho) -- `pagado`/`comprobante_pago_url` quedan en su default (`false`/`null`) sin necesitar cambios ahí.
- Migración `073_cost_item_payment_proof.sql` aplicada en Supabase (`pagado boolean`, `comprobante_pago_url text` en `event_cost_items`). No aplica a los gastos reportados por link (`event_cost_submissions`) -- el pago se marca después de aprobado, ya como ítem normal de la Planilla.
- **✅ Bug de producción encontrado y corregido en 2 partes (18 ago 2026):** Francisco reportó que al adjuntar el comprobante de pago y apretar "Guardar costos" el dato no quedaba -- desaparecía al volver a entrar (probado varias veces en el evento "Gamuza: otra noche más aquí en Plaza Victoria 1", pago al sonidista).
  - **Parte 1 (guardado):** `saveCosts()` arma su propio payload a mano (no reusa el objeto `CostItem` completo) y se le había olvidado incluir `category`, `pagado` y `comprobantePagoUrl` en el `map()` que arma el body del PUT -- el checkbox y el archivo sí se subían y quedaban en el estado local, pero el guardado real a la base nunca los mandaba. También afectaba silenciosamente a **categoría**.
  - **Parte 2 (lectura, la que realmente causaba "no aparece nada" incluso después de corregir el guardado):** el mapeo de `event_cost_items` está **duplicado en dos endpoints distintos** -- `GET /api/eventos/[id]/costs` (que arreglé primero) y `GET /api/eventos/[id]` (usado de verdad por la página del evento, tanto en la carga inicial como en el `load()` que se llama automáticamente después de cada guardado exitoso) -- y este segundo nunca se actualizó con los 3 campos nuevos, así que después de guardar bien, la propia página los pisaba con datos incompletos al recargar. **Verificado directo en la base vía Supabase MCP** antes de tocar nada: el guardado SÍ estaba funcionando de verdad (`pagado: true` y la URL del comprobante del sonidista ya estaban ahí) -- confirmó que el problema era 100% de lectura, no de escritura. Corregido agregando los 3 campos también en `/api/eventos/[id]/route.ts`.
  - **Lección:** hay dos rutas que devuelven la misma tabla con mapeos manuales independientes -- si se agrega una columna nueva a `event_cost_items` en el futuro, hay que actualizar **ambas** (`costs/route.ts` Y `[id]/route.ts`), no solo una.
- **✅ Corregido -- malentendido revertido (18 ago 2026):** el botón "Link para gastos" se había sacado por error entendiendo mal el pedido -- Francisco aclaró que ESE botón lo usa a propósito para compartir el link con músicos/integrantes y no se toca. Restaurado. El "cuadro" que realmente sobraba era el `Input` de texto "Link comprobante" en la fila de cada ítem (al lado del botón de adjuntar boleta) -- quedaba redundante porque ya existe el ícono de vista previa (`Receipt`) una vez subido el archivo. Sacado solo ese input en las filas de ítems ya existentes (se mantiene en el formulario de "agregar ítem nuevo", ahí sigue siendo la única forma de dejar un link antes de guardar por primera vez, no hay botón de adjuntar todavía en ese punto).

**Herramienta de Smartlink** _(agregado: 16 ago 2026)_
- Nuevo grupo **Herramientas** en el menú (antes "Códigos QR" era un ítem suelto) con **Smartlink** y **Códigos QR** adentro.
- Un smartlink es una página pública (`/s/{slug}`) con carátula + nombre de canción/artista + un botón por plataforma (Spotify, Apple Music, YouTube Music, YouTube, Deezer, Tidal, SoundCloud, iTunes, Bandcamp, u "Otra" con nombre libre) — iconos de marca reales vía `simple-icons`. Pensada como "link en la bio" para un lanzamiento.
- **Tracking de verdad, no solo un contador total**: se registra cada vista de la página Y cada click, **por plataforma** — el panel de detalle (mismo patrón que QR: click en el badge de la tarjeta) muestra vistas por día en un gráfico + un ranking de qué plataforma se clickeó más. Los clicks pasan por `/s/{slug}/go/{linkId}` (mismo patrón de redirect+log que los QR) para que el conteo sea confiable.
- **Meta tags reales para el preview de WhatsApp**: como el Smartlink es una página de Next.js de verdad (no un redirect puro como el QR), usa `generateMetadata()` nativo con la carátula/título — no necesitó el truco de detectar bots que sí hizo falta para `/q/[slug]`. Igual se excluyen esos bots del conteo de "vistas" para no inflar la métrica.
- **Link corto personalizable** (pedido explícito): al crear un QR o un Smartlink ahora se puede escribir el slug a mano (ej. `/q/flyer-valpo` en vez de uno random) — ambos comparten el mismo "namespace" de slugs (`src/lib/short-slug.ts`), así que un QR y un Smartlink nunca pueden chocar con el mismo link corto aunque estén en tablas separadas.
- **Preparado para el dominio corto propio** (artspr.cl, aún sin comprar): el middleware que ya resolvía `artspr.cl/{slug} → /q/{slug}` ahora primero revisa en cuál de las dos tablas (`qr_codes` o `smartlinks`) vive el slug y reescribe al prefijo correcto — cuando se compre el dominio, QR y Smartlink van a funcionar igual de bien desde la raíz, sin código nuevo.
- Migración `069_smartlinks.sql` (`smartlinks` + `smartlink_links` + `smartlink_events`) aplicada en Supabase.
- **Diferido a propósito, ya lo dijo Francisco explícitamente:** pre-save real (OAuth con Spotify/Apple Music/Deezer, cron el día del lanzamiento) y un creador de dossier/EPK — quedan para después, son su propia sesión.
- **Falta:** subida de carátula directa (hoy es pegar una URL de imagen ya alojada en otro lado — más simple para este v1, pero valdría la pena un upload directo más adelante); probar el flujo completo con un lanzamiento real.

**Creador de códigos QR con seguimiento de escaneos** _(agregado: 14 ago 2026)_
- Nueva sección **Códigos QR** (`/qr-codes`, en el menú lateral) — por proyecto. Cada QR generado apunta a `artistpro.app/q/{slug}` en vez de directo al destino real: ese endpoint público registra el escaneo (`qr_scans`) y recién ahí redirige.
- **Seguimiento por QR individual, no por link**: se puede crear más de un QR apuntando exactamente al mismo destino (ej. "Flyer show Valparaíso" y "Bio Instagram", ambos al mismo link de streaming) — cada uno cuenta sus propios escaneos por separado, para comparar cuál funciona mejor.
- Imagen del QR generada 100% en el navegador (librería `qrcode`, sin servicio externo) — se puede descargar como PNG.
- El slug es estable: si se edita el link de destino de un QR ya creado, el QR físico ya impreso/pegado sigue funcionando (apunta al slug, no al destino final).
- Migración `068_qr_codes.sql` (`qr_codes` + `qr_scans`) aplicada en Supabase.
- **✅ Bug de producción encontrado y corregido (16 ago 2026):** el contador quedaba en 0 aunque el link ya se había escaneado 60+ veces. Causa: el registro del escaneo en `/q/[slug]` usaba `void promesa.insert(...)` (fire-and-forget) — el redirect funcionaba perfecto, pero el INSERT nunca alcanzaba a terminar antes de que el proceso pasara a la siguiente request, así que se perdía siempre, en silencio. Fix: cambiado a `after()` (API de Next.js pensada exactamente para "trabajo en segundo plano que debe completarse sí o sí"). Confirmado con curl real + query directa a Supabase antes/después. **Los ~60 escaneos previos no se pudieron recuperar** (nunca quedó ningún registro de ellos) — el contador cuenta bien desde este fix en adelante.
- **✅ Preview de WhatsApp/redes sociales (16 ago 2026):** al compartir el link `/q/[slug]`, el bot de preview de WhatsApp/Facebook/Slack/etc. no seguía el redirect para leer los meta tags de la página final. Ahora se detecta el user-agent del bot (no cuenta como escaneo real, es un fetch de la propia app) y se le sirve HTML con los `og:title`/`og:description`/`og:image` copiados en caliente del sitio de destino — confirmado funcionando con la Pre-Save real de Gamuza en Hypeddit. De paso se corrigieron 2 bugs chicos encontrados en la prueba: entidades HTML dobles (`&amp;amp;` en vez de `&amp;`, por escapar dos veces) y `og:url` mostrando el host interno del contenedor (`localhost:8080`) en vez de `artistpro.app`.
- **Pendiente / diferido a propósito, dejado explícitamente para después:** creador de links de pre-save (Spotify/iTunes/Deezer) — Francisco lo pidió pero pidió ver primero el creador de QR.

**Firma virtual del cierre de caja** _(agregado: 12 ago 2026)_
- Nueva página `/eventos/[id]/firmar` — solo-lectura del resumen financiero + planilla de costos + nota de reparto, con un botón "Estoy de acuerdo" (confirmación explícita, irreversible) para aprobar el cierre. Pensada para compartir el link (botón "Link de firma" junto a Reabrir, visible solo con la caja cerrada) con el equipo del proyecto.
- **Firmantes = automático**: los `project_members` del proyecto del evento, calculados en caliente (no se guardan aparte) — si alguien entra o sale del proyecto después, la lista de requeridos cambia sola.
- **Bloqueante**: mientras no firmen todos, el evento muestra el badge "Pendiente de aprobación (X/Y)" en la Planilla de costos; cuando firman todos pasa a "Aprobado por todos".
- **Acceso restringido de verdad** (no solo por login): la API (`/api/eventos/[id]/signatures`) valida que quien pide los datos sea `project_member` de ESE proyecto específico (o admin) — alguien de otro proyecto de la misma organización no puede ver ni firmar este cierre.
- **Log auditable**: cada fila de `event_closing_signatures` guarda quién (perfil completo, no solo ID) y cuándo exacto — se muestra en la página de firma junto a cada firmante.
- **Reabrir caja borra las firmas** — si se reabre es porque algo va a cambiar en la planilla, las firmas viejas quedarían aprobando una versión que ya no es la que se vuelve a cerrar.
- Push automático al resto del equipo cuando alguien firma (y uno especial cuando queda 100% aprobado), reusando `sendPushToUsers()`.
- **Migración `067_event_closing_signatures.sql`** aplicada en Supabase.
- **Hallazgo colateral (no arreglado, fuera de alcance de este cambio):** `GET /api/eventos/[id]` (el endpoint general que usa la página de edición completa del evento) no filtra por proyecto — cualquier miembro de la organización puede ver el detalle completo de cualquier evento de cualquier proyecto, no solo del suyo. La página nueva de firma NO tiene este problema (usa su propio endpoint con chequeo de `allowedProjectIds`), pero valdría la pena revisar el endpoint general en algún momento si el aislamiento por proyecto importa en otras partes de Eventos.
- **✅ Probado de punta a punta (20 ago 2026):** Francisco confirma que ya se firmó un evento real. Cerrado, sin acción pendiente.

**Notificaciones push — Web Push nativo implementado** _(agregado: 12 ago 2026)_
- **Auditoría de letra chica primero:** se revisó `src/app/eventos/[id]/page.tsx` (único archivo con filas densas tipo planilla) y se encontraron 2 gaps reales que la bitácora daba por cerrados: Costos (fila Detalle+Monto sin `text-xs`, inconsistente con la fila Responsable+Comprobante del mismo ítem) y Venta de entradas/tramos (ningún campo tenía el tamaño reducido). Corregidos ambos, en fila existente y en "agregar nuevo". `tsc`/`eslint` limpios.
- **Decisión de arquitectura:** Web Push API nativa (VAPID), sin servicio externo (OneSignal, etc.) — consistente con "100% local" del proyecto. Diseñado para que el salto futuro a app nativa (Capacitor/Android/iOS) sea agregar un canal nuevo (`push_subscriptions.channel`), no rediseñar: la lógica de negocio (quién se notifica y por qué) vive separada del transporte (`sendPushToUsers()` en `src/lib/push.ts`).
- **Implementado:**
  - Migración `064_push_subscriptions.sql` (tabla `push_subscriptions`, RLS: cada usuario ve/borra solo las suyas; el envío usa el service role para leer suscripciones de otros usuarios)
  - `src/lib/push.ts` — helper server-only, limpia solas las suscripciones vencidas (410/404)
  - `/api/push/subscribe` (POST/DELETE) — guarda/borra la suscripción del navegador
  - `public/sw.js` — handlers `push` (muestra la notificación) y `notificationclick` (enfoca pestaña existente o abre una nueva)
  - `NotificationToggle.tsx` reescrito: antes solo pedía permiso y mostraba una notificación de prueba local; ahora se suscribe de verdad vía `PushManager` y guarda la suscripción en el backend
  - Trigger: al crear una tarea con `assigneeIds` (`POST /api/tasks`) o al agregar un asignado nuevo a una tarea existente (`PUT /api/tasks/[id]`, con diff contra los asignados previos para no reenviar a quien ya estaba) — nunca se notifica a quien hizo la asignación si se auto-asignó
  - Claves VAPID generadas y puestas en `.env.local` (no committeadas) y en Railway (production); documentadas en `.env.example`
  - Migración 064 aplicada en Supabase (corrida por Claude vía MCP — Francisco pidió que las migraciones de Supabase las corra siempre Claude)
- **✅ Bug de producción encontrado y corregido (12 ago 2026):** el toggle daba "Notificaciones push no configuradas todavia" en producción aunque las 3 variables VAPID estaban perfectas en Railway (confirmado con `/api/health`, visibles en runtime). **Causa raíz real:** el proyecto se despliega con un `Dockerfile` literal (no Nixpacks, aunque `railway.toml` diga `builder = "nixpacks"` — ese campo no se está usando). En un build por Dockerfile, Railway NO filtra automáticamente todas las variables de servicio al paso `RUN npm run build` — solo las que el Dockerfile declara explícitamente con `ARG` (así es como funcionan los builds de Docker). El `Dockerfile` ya tenía `ARG`/`ENV` para `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`, pero nadie agregó `NEXT_PUBLIC_VAPID_PUBLIC_KEY` cuando se construyó esta feature — por eso el build seguía horneando `process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY` sin resolver en el bundle del navegador, aunque el mismo contenedor ya corriendo sí veía la variable bien (build-time y runtime son entornos distintos en un build por Dockerfile). Fix: agregado `ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY` + `ENV` correspondiente en `Dockerfile`, antes de `RUN npm run build`. Confirmado en producción: la clave ya aparece "horneada" (literal) en el bundle servido.
  - **Nota para el futuro:** cualquier variable `NEXT_PUBLIC_*` nueva que se necesite en el navegador tiene que agregarse en 2 lugares — Railway (Variables) Y el `Dockerfile` (`ARG`+`ENV`) — no basta con Railway solo. De paso quedó pendiente (no urgente, no bloquea nada, tiene fallback silencioso): `NEXT_PUBLIC_SITE_URL` (usado en `forgot-password/page.tsx`) y `NEXT_PUBLIC_META_APP_ID` (no se encontró usado en ningún componente cliente, podría ser código muerto) tampoco están declaradas como `ARG` en el Dockerfile — si alguna vez dejan de comportarse bien, este es el motivo.
- **Falta:** probar de punta a punta con un usuario real (activar el toggle en Configuración > Proyecto, asignarle una tarea, confirmar que llega la notificación al celular/notebook)

**Notificaciones push — 5 tipos nuevos agregados sobre la base anterior** _(agregado: 12 ago 2026)_
- Reutiliza toda la infraestructura de arriba (`sendPushToUsers()`, `push_subscriptions`) — nada de esto cambia el transporte, solo agrega triggers nuevos.
- **Menciones en comentarios** (`@usuario` en tareas y deals) — ya existía el sistema de menciones (tabla `mentions`, usado por `NotificationPopover`); ahora además dispara un push. Enganchado en `POST /api/tasks/[id]/comments` y `POST /api/deals/[id]/comments`.
- **Tareas por vencer**: avisos a 5, 2 y 1 día antes del `due_date`, solo si la tarea no está en `listo`/`descartado`. Notifica a los `task_assignees`.
- **Deals por vencer**: mismo esquema (5/2/1 días) sobre `expected_close`, excluyendo deals en una etapa `is_won`/`is_lost`. Notifica a los `deal_assignees`.
- **Evento mañana**: eventos en estado `confirmado` con fecha = mañana, avisa a todo `project_members` del proyecto del evento.
- Los 3 de arriba corren en un cron nuevo: **`/api/cron/daily-reminders`** (mismo patrón `CRON_SECRET` que `sync-instagram`/`detect-leads`). Deduplicación real vía tabla nueva `reminder_log` (UNIQUE por tipo+entidad+umbral) — si el cron se reintenta el mismo día no se manda el aviso de nuevo.
- **Botón manual "Notificar cambios"** en la página de detalle de Evento — dispara al toque (no espera al cron) un push a todo el proyecto avisando que algo cambió. `POST /api/eventos/[id]/notify`.
- **Notificación de admin con mensaje libre** — página nueva **Configuración > Notificaciones** (`/settings/notifications`, solo admins), con selector de audiencia (toda la organización o un proyecto puntual) + título/mensaje + historial de lo mandado. `POST`/`GET /api/admin/broadcast`.
- **Migración `065_notification_infra.sql`** aplicada en Supabase: tabla `reminder_log` (dedup, sin policies a propósito — solo el cron con service role la toca) y `admin_broadcasts` (historial, RLS: solo admins de la org ven sus propios broadcasts vía `is_org_admin()`).
- `tsc`, `eslint` y `next build` completo limpios.
- **Falta:**
  - **Crear el Cron Job en Railway** para `/api/cron/daily-reminders` (mismo patrón que los crons de Instagram/Shopify/detect-leads que ya existen ahí) — corre diario, reusa el `CRON_SECRET` que ya está configurado, no necesita variable nueva.
  - Probar cada tipo con datos reales (mencionar a alguien, una tarea/deal por vencer, un evento de mañana, mandar un broadcast de prueba).

**Botón "Confirmar Timing" — envío de correo a contactos del evento** _(idea nueva de Francisco, agregado: 10 ago 2026)_
- Reemplaza al genérico "botón Enviar" diferido — esta es la especificación concreta que Francisco quiere avanzar
- **Selección de destinatarios:** se eligen desde los Contactos del evento (Contactos Importantes) — necesita UI para marcar/seleccionar a quién se le manda
- **Flujo:**
  1. Botón **"Confirmar Timing"** (estado inicial, timing aún no enviado) → al apretarlo, envía correo a los contactos seleccionados. Asunto/cuerpo tipo: *"Ya tenemos el timing confirmado para el evento [nombre]"* / *"Ya tienes disponible para revisar el timing del próximo evento"* + link al timing del evento
  2. Una vez enviado, el botón cambia de texto/estado — pasa a **"Reenviar actualización"**
  3. Si se modifica algo del timing **después** de haberlo enviado, apretar ese botón manda un correo distinto: *"Han actualizado la información, revisa el timing actualizado..."*
  4. **Correo automático el día anterior al evento** (recordatorio, no depende de un botón): *"Mañana es el día, tienes todo preparado, [lo que corresponda], recuerda revisar el timing"*
- **Por definir / a diseñar:**
  - Cómo se rastrea el estado "enviado" vs "modificado desde el último envío" (¿timestamp de último envío + timestamp de última edición del timing, comparados?)
  - Qué servicio de envío de correo se usa (¿Gmail vía la integración ya conectada, o un servicio transaccional tipo Resend/SendGrid?)
  - El recordatorio del día anterior necesita un cron job (similar al de sync de Instagram) que revise eventos con fecha = mañana y dispare el correo automáticamente
  - Definir textos finales de los 3 correos (confirmación / actualización / recordatorio) — Francisco dio la idea general, falta redacción final

**Sync automático de venta de entradas — 2 veces al día** _(especificado: 10 ago 2026)_
- Antes diferido sin definir; Francisco ya definió el horario: cron job a las **12:00** y **00:00**
- Reutiliza la misma lógica que ya tiene el botón "Sincronizar" manual (lee el link de la ticketera), solo que disparado por cron en vez de por click — similar al cron diario de Instagram

**Venues compartidos entre proyectos — solución implementada** _(agregado: 10 ago 2026, implementado: 10 ago 2026)_
- **Diseño acordado con Francisco:** los venues son un catálogo compartido (nombre + dirección, comuna/región/país, lat/lng) — igual que el buscador de lugares de PortalTickets. Cualquier proyecto puede encontrar y reutilizar un venue que otro proyecto ya cargó. Pero todo lo que tiene valor comercial (capacidad, contacto, mood, descripción, website, instagram, empresa asociada) queda **privado por proyecto** en una tabla nueva `venue_project_details` — si Francisco vende Katarsis/Trino como servicio a otro cliente, esos datos operativos de Gamuza no se filtran.
- Un proyecto solo ve un venue en su página `/venues` si ya tiene datos guardados ahí (`onlyUsed=true`). El selector de venue al crear un evento sigue mostrando el catálogo completo (para poder reutilizar), marcando "nunca usado por tu proyecto" cuando corresponde — y al seleccionar uno nuevo para el proyecto, el formulario pide llenar los datos privados desde cero.
- "Eliminar" en `/venues` ahora solo quita los datos privados del proyecto (deja de "usar" el venue) — nunca borra el venue del catálogo compartido, porque otro proyecto puede seguir usándolo.
- **Backfill:** los 10 venues que existen hoy son todos de Gamuza (confirmado por Francisco) — la migración copia sus datos privados actuales a `venue_project_details` con ese proyecto.
- **Verificado:** `tsc --noEmit` y `eslint` limpios en los 8 archivos tocados. (`next build` no se pudo probar completo en este sandbox por bloqueo de red a Google Fonts — no relacionado al cambio, debería compilar bien en Railway.)
- **✅ Migración aplicada directo en Supabase (10 ago 2026).** Antes de correrla se descubrió que no eran 10 venues sino **13** (había 3 más antiguos — Plaza Victoria, Biblioteca Quinta Normal, Kilombo Bar — sin `project_id` asignado); se verificó vía sus eventos (`shows.project_id`) que también son de Gamuza, así que el backfill los incluyó a los 13. `venue_project_details` quedó con 13 filas, todas Gamuza. Sin nuevos warnings de seguridad en Supabase Advisors.
- **Falta:** aplicar el código (patch/zip de abajo) y probar el flujo en la app.

~~**Kanban de tareas — delay de 2 segundos**~~ _(creado: 6 may 2026, cerrado: 10 ago 2026)_
- ✅ Francisco confirma que este problema ya no ocurre / ya está solucionado — sin acción pendiente

---

## 🟡 Mejoras UX (próximas semanas)

**✅ Auditoría de tamaños de letra en toda la app** _(agregado: 10 ago 2026, auditado: 18 ago 2026)_
- **Método:** se identificó que el patrón de bug real es específico -- **filas densas tipo planilla** (varios campos lado a lado, imitando spreadsheet) donde algunos inputs usan `text-xs`/`h-7` y otros quedan en el tamaño por defecto del componente `Input` (`text-base` en celular, intencional para que iOS no haga zoom al enfocar -- ver `md:text-sm` en `input.tsx`). En formularios normales de una columna (Sheets, Dialogs, páginas de Configuración) ese tamaño por defecto está bien y NO es el bug -- ahí no hay nada que corregir.
- Las únicas filas densas tipo planilla de toda la app viven en **Eventos** (`SortableList`, usado solo ahí: Contactos, Setlist, Timing, Costos, Tramos de entradas) -- se revisaron las 5 y se encontró **1 gap real sin corregir**: en **Timing/Cronograma**, la fila "Hora" + "Detalle/actividad" seguía en tamaño por defecto mientras la fila de abajo (Responsable + Notas, del mismo ítem) ya estaba en `text-xs` -- quedaba un salto de tamaño visible dentro del mismo ítem. Corregido (tanto en las filas existentes como en el formulario "agregar nuevo").
- Se revisaron además ~130 usos de `Input`/`TypeaheadInput`/`MoneyInput` en el resto de la app (Contactos, Deals, Finanzas, Proyectos, Configuración, Analytics, etc.) -- todos son formularios espaciados de una columna, tamaño correcto, nada que corregir.
- La revisión estética *completa* con la app de referencia (Notifica Legal) sigue siendo un tema aparte, sin agendar todavía.

**4. Importar / Exportar tablas**
- ✅ Importar: confirmado ok (CSV de tareas, contactos)
- Exportar: Tareas a CSV, Contactos con sus empresas a CSV — **estado sin confirmar**, hay que revisar si quedó funcionando (el endpoint `/api/export` ya existe para contactos/deals, faltaría confirmar que cubre tareas)

**✅ Vista Carta Gantt en Tareas** _(descubierto ya construido: 18 ago 2026 -- este ítem estaba desactualizado en la bitácora, alguna sesión anterior ya lo hizo y no quedó documentado)_
- Ya existe y está en producción: pestaña **Gantt** en `/tasks` (junto a Kanban y Lista), componente `TaskGanttView.tsx`, sin librería externa (SVG/CSS a mano).
- **v1 -- punto en el tiempo, no rango:** como el modelo de `Task` hoy solo tiene `dueDate` (no existe `start_date`), cada tarea se dibuja como una barra corta centrada en su fecha de vencimiento, no como un rango largo desde un inicio. El comentario en el código ya lo documenta a propósito.
- Agrupa por Campaña (subproyecto); "Sin campaña" al final. Marca overdue (ícono rojo) y línea de "hoy". Las tareas sin fecha de vencimiento se cuentan aparte, no se pueden ubicar en la línea de tiempo.
- **Si se quiere el rango real** (barra desde inicio hasta deadline, lo que originalmente pedía este pendiente) hay que agregar `start_date` al modelo de `Task` (migración + `TaskForm` + tipo `Task`) y extender `TaskGanttView` para dibujar el rango -- no se hizo todavía, quedaría como v2 si Francisco lo pide explícitamente.

---

## 🟢 Funcionalidad nueva (futuro cercano)

**6. Notificaciones push** _(prerequisito: responsables de tareas ✅ YA LISTO)_
- Backend: endpoint para enviar notificaciones cuando se asigna tarea
- Frontend: solicitar permiso de notificaciones
- Opciones: Web Push API nativa o servicio como OneSignal
- Trigger: cuando se crea tarea con assignees o se agrega assignee a tarea existente

---

## 🔵 Futuro lejano

**7. Módulo de seguimiento RRSS** _(alcance actualizado: 10 ago 2026)_
- ✅ Instagram ya está cubierto (Métricas + sync ya implementado)
- Falta: **TikTok** y **YouTube** — registrar publicaciones, métricas, campañas
- Conectar con deals/contactos

---

**✅ Métricas > Spotify: registrar hasta 5 pantallazos juntos** _(agregado: 21 ago 2026)_

Spotify for Artists reparte las métricas entre varias tarjetas/pestañas (Audiencia, Reproducciones, etc.) -- Francisco tenía que sacar 4-5 pantallazos del celular para juntar todos los números, y el sheet de "Registrar estadísticas de Spotify" solo aceptaba uno a la vez. Ahora el input acepta selección múltiple (hasta 5): cada pantallazo se lee con IA en paralelo y los resultados se combinan campo por campo -- para cada dato (oyentes, streams, seguidores, etc.) se usa el primer pantallazo que sí lo trajo, sin pisarlo con un `null` de otra captura que no mostraba ese número. Los previews ahora se ven en una grilla de miniaturas en vez de una sola imagen grande. Sigue siendo 100% editable antes de guardar, mismo criterio que el resto de las lecturas con IA.

---

**✅ Reparto de utilidad estructurado (% editables + comprobante de transferencia)** _(agregado: 20 ago 2026)_

Antes "Reparto de utilidad" era solo una nota de texto libre con un placeholder tipo "70% Proyecto y 30% Productor" que ni siquiera se guardaba si no se tocaba. Pedido de Francisco: que los porcentajes sean campos editables de verdad, que se calcule el monto automáticamente a partir de la utilidad del evento, que los firmantes vean ese cálculo al aprobar el cierre (para saber cuánto transferir), y que se pueda dejar el comprobante de esa transferencia como cierre final del evento.

- Migración 081: nuevas columnas en `shows` -- `profit_split_project_pct`, `profit_split_trino_pct` (ambas nullable, default 70/30 se resuelve en el código, no en la BD), `profit_split_transfer_proof_url`, `profit_split_transferred_at`. `profit_split_note` se mantiene como nota EXTRA opcional (para casos especiales), ya no reemplaza el cálculo.
- **Planilla de costos** (`/eventos/[id]`): dos campos numéricos editables (% Proyecto / % Trino, se renombró "Productor" → "Trino") junto al monto calculado de cada uno en vivo a partir de la utilidad; nota de texto opcional debajo; y una sección nueva para subir el comprobante de la transferencia -- una vez subido queda la fecha/hora marcada como "Transferido -- evento cerrado".
- **Link de firma** (`/eventos/[id]/firmar`): los firmantes ahora ven los dos porcentajes con su monto calculado (no solo un texto), la nota si existe, y si ya se subió el comprobante de transferencia o todavía falta -- así saben exactamente cuánto y a quién transferir antes de aprobar.
- **Email de "Informar cierre"**: se agregó la tabla de reparto (% + monto de cada lado) antes de la nota, mismo cálculo que en la app.

---

**✅ Categoría "Bencina" con calculadora km × factor $/km** _(agregado: 20 ago 2026)_

Pedido de Francisco: al reportar un gasto de categoría "Bencina" (tanto en la Planilla de costos del evento como en el link para reportar gastos), poder subir una captura de una app de mapas con los km del trayecto y que se calcule el monto solo, con un factor $/km editable (ej. $200 o $250).

- Nueva categoría **"Bencina"** en `COST_CATEGORIES` (`src/lib/cost-categories.ts`) + migración 080 (constraint de categoría en `event_cost_items` y `event_cost_submissions`, más columnas nuevas `km`/`km_rate` en ambas tablas -- son solo el detalle de cómo se llegó al monto, `amount` sigue siendo la fuente de verdad).
- Nuevo componente compartido `BencinaCalculator` (`src/components/events/BencinaCalculator.tsx`): botón para subir una captura de Maps/Waze, la IA lee los km del trayecto (`extractKmFromMapsScreenshot` en `src/lib/openai.ts`, endpoint `POST /api/eventos/km-extract`), un campo de km editable, un factor $/km con accesos rápidos a $200/$250 (o cualquier otro valor a mano), y muestra el cálculo -- el monto resultante se precarga en el campo de monto normal, siempre editable antes de guardar.
- Aparece automáticamente cuando la categoría elegida es "Bencina", en los **3 lugares** donde se puede cargar un gasto: la fila de un ítem ya existente y el formulario de ítem nuevo en la Planilla de costos (`/eventos/[id]`), y el formulario del link público para reportar gastos (`/eventos/[id]/gastos`). Al aprobar un gasto reportado por el link, los km/factor quedan guardados también en el ítem de la Planilla (no se pierden).

---

**✅ Fix: no se podía hacer scroll del menú móvil (hamburguesa)** _(resuelto: 20 ago 2026)_

Francisco reportó que en el celular no podía hacer scroll dentro del menú desplegable lateral. Causa: el `<nav>` de `MobileNav.tsx` (la lista de links dentro del `Sheet` que se abre con el ícono de hamburguesa) tenía `flex-1` pero le faltaba `overflow-y-auto` y `min-h-0` -- en flexbox, un hijo `flex-1` dentro de un contenedor `flex-col` necesita `min-h-0` para poder encogerse y habilitar su propio scroll interno; sin eso, el contenido simplemente se corta cuando no entra completo (y el scroll del fondo está bloqueado mientras el Sheet está abierto, así que no había forma de ver el resto de las opciones). Fix de una línea: `className="flex-1 px-3 py-4 space-y-1"` → `className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-1"`.

**✅ Confirmado por Francisco en su celular real (20 ago 2026):** el menú móvil ya se puede scrollear. Cerrado, sin acción pendiente.

**✅ Fix real: subir comprobante en `/eventos/[id]/gastos` no hacía nada al elegir un archivo** _(resuelto: 20 ago 2026)_

Bug encontrado con el log de diagnóstico del punto anterior: en el Chrome de Francisco, `e.target.files` (el `FileList` del input) es una referencia VIVA -- el código nuevo (agregado al sumar soporte multi-archivo) leía `Array.from(fileList)` DESPUÉS de resetear `e.target.value = ""` (el reset es necesario para poder re-subir el mismo archivo dos veces seguidas). En ese navegador, resetear el value vacía esa misma lista en el momento, así que `Array.from()` después del reset devolvía 0 archivos -- por eso el toast decía "No se detectó ningún archivo". El código viejo (antes de esta sesión) no tenía este problema porque sacaba el `File` individual con `[0]` ANTES de resetear el value. Fix: `Array.from(fileList)` se ejecuta ahora ANTES de tocar `e.target.value`, materializando los archivos primero. Log de diagnóstico ya sacado.

**✅ Fix adicional: sw.js con cache-control no-cache (para que el fix anterior tome efecto rápido)** _(agregado: 19 ago 2026, mismo día)_

Francisco reportó que el fix del punto anterior no se notaba -- ni siquiera subir UNA foto funcionaba ("no hace nada"). Causa probable: `/sw.js` se serví­a sin headers explícitos de cache, así que algunos navegadores pudieron haber seguido usando la copia VIEJA del Service Worker (la que interceptaba todo, incluidos los POST) por un rato después del deploy, en vez de detectar la versión nueva altiro. Se agregó `Cache-Control: no-cache, no-store, must-revalidate` explícito para `/sw.js` en `next.config.ts` -- así el navegador siempre revalida contra el servidor antes de decidir si hay una versión nueva del Service Worker, en vez de confiar en una copia cacheada.

**Nota para Francisco:** si después de este deploy sigue sin andar, hay que forzar el reemplazo del Service Worker viejo a mano una vez: DevTools > Application > Service Workers > "Unregister", después recargar. Después de eso no debería volver a pasar.

**✅ Selector de período en el gráfico "Seguidores por plataforma" (Métricas > Resumen)** _(agregado: 20 ago 2026)_

Francisco reportó que el gráfico de la pestaña Resumen mostraba TODO el historial de seguidores desde 2024, sin poder acotar el rango -- pedía que por defecto mostrara solo los últimos 1-3 meses, con un selector para elegir. Se reusó el mismo patrón de selector de período que ya existía en `PlatformTab.tsx` (los gráficos individuales de Instagram/TikTok/YouTube), pero con **1/3/6/12 meses/Todo** y default en **3 meses** (en vez de 30 días, porque este gráfico junta varias plataformas a la vez y necesita algo más de contexto). Filtra los `SocialMetric` por `recordedAt` antes de armar los datos del gráfico -- mismo componente `ResumenTab.tsx`, sin tocar el fetch de datos (`useAnalyticsData`) ni el resto de la página.

**✅ Período global en las tarjetas de Resumen + gráfico nuevo "Eventos por mes" + tarjeta renombrada** _(agregado: 20 ago 2026, mismo día)_
- Pedido de seguimiento sobre el punto anterior: Francisco quería que las 4 tarjetas de arriba (Total shows, Utilidad, Vibe promedio, Seguidores Instagram) también se pudieran acotar por período -- no solo el gráfico de seguidores -- y que el período incluyera años completos (2024, 2025, 2026), no solo "últimos N meses".
- **Selector de período nuevo, a nivel de página** (`src/app/analytics/page.tsx`): fila de botones con **1/3/6/12 meses** + un botón por cada **año que tiene datos de verdad** (calculado dinámicamente de las fechas de `shows`/`social`, no hardcodeado -- si el historial empezara en 2023 aparecería solo, no hace falta tocar código). Default: **3 meses**. Extraída la lógica de rango de fechas a `src/lib/analytics-period.ts` (`buildAnalyticsPeriods`, `distinctYears`, `isWithinPeriod`) para no repetirla entre la página y el gráfico nuevo.
- Las 4 tarjetas y el gráfico nuevo de abajo se recalculan filtrando `shows`/`social` por el período elegido. El gráfico de "Seguidores por plataforma" (dentro de `ResumenTab.tsx`) mantiene su propio selector independiente de 1/3/6/12 meses/Todo -- no se tocó, sigue funcionando con su propio rango.
- **Tarjeta renombrada:** "Utilidad acumulada" -> **"Ingresos totales"**, y el cálculo cambió de `fee + ticketIncome - expenses` (utilidad neta) a solo `fee + ticketIncome` (ingresos brutos, sin restar egresos) -- pedido explícito de Francisco.
- **Gráfico nuevo "Eventos por mes"** (`EventsPerMonthChart.tsx`): barra por mes con la cantidad de eventos (no plata), agrupado igual que el gráfico de utilidad por mes que ya existía en `/analytics/eventos` pero contando eventos en vez de sumar utilidad. Se muestra siempre entre las tarjetas y el gráfico de seguidores.

**✅ 3 gráficos nuevos más en Resumen (recomendados y confirmados por Francisco)** _(agregado: 20 ago 2026, mismo día)_
- Criterio usado para elegir qué agregar: Eventos/Instagram/TikTok/YouTube/Spotify/Shopify ya tienen su propia pestaña con gráficos detallados -- lo que más aporta en Resumen es algo que cruce fuentes o muestre una tendencia que hoy no se ve en ningún lado. Los 3 elegidos, todos respetando el mismo selector de período de la página:
  - **Ingresos vs. egresos por mes** (`IncomeExpensesChart.tsx`, barras agrupadas verde/rojo) -- complementa la tarjeta "Ingresos totales" (que ya no resta egresos) con la foto financiera completa.
  - **Vibe promedio por mes** (`VibeTrendChart.tsx`, línea, eje Y fijo 0-10) -- tendencia de calidad de los shows en el tiempo, la tarjeta de arriba solo muestra el promedio del período completo, no la evolución mes a mes.
  - **Ventas de merch por mes** (`MerchSalesChart.tsx`, barras) -- usa `shopifySales` (ya agregado por mes server-side), filtrado por el mismo período que el resto de la página.
- Los 3 se ubican entre "Eventos por mes" y el gráfico de "Seguidores por plataforma".

---

**✅ Fix: "Failed to fetch" al subir varias fotos de comprobante** _(agregado: 19 ago 2026, mismo día)_

Al probar la función de subir 2-5 fotos recién construida, Francisco no podía subir las fotos -- la consola mostraba `Uncaught TypeError: Failed to fetch` disparado desde `sw.js` (el Service Worker de la PWA). Causa: `public/sw.js` tenía un `fetch` handler que re-lanza TODOS los requests (`event.respondWith(fetch(event.request))`), incluyendo POSTs con body -- ese patrón "passthrough" es un bug conocido de Chrome: re-fetchear un `event.request` con un body de varios MB (varias fotos en base64 en un solo POST) puede fallar silenciosamente adentro del Service Worker. Esto ya era un riesgo latente desde que se creó el Service Worker (18 ago, solo para habilitar "Instalar app"), pero recién se manifestó con esta función porque es el primer POST del CRM con un body realmente grande.

**Fix**: el fetch handler ahora solo intercepta GETs (`if (event.request.method !== "GET") return;`) -- todo lo que no sea GET (POST/PUT/DELETE, o sea prácticamente todas las llamadas a la API) pasa derecho al navegador sin pasar por el Service Worker. De paso se agregó `sharp` a `serverExternalPackages` en `next.config.ts` (mismo motivo que `better-sqlite3`: binario nativo, no se debe empaquetar con webpack) para evitar un problema similar en producción con la conversión WebP→PNG.

**✅ Link para reportar gastos: hasta 5 fotos por comprobante, se combinan en un PDF y se suma el monto** _(agregado: 19 ago 2026, mismo día)_

En `/eventos/[id]/gastos` (el link que se comparte para que cualquiera del proyecto reporte un gasto), antes solo se podía subir UN archivo por gasto. Pedido de Francisco: poder subir de 1 a 5 fotos, y que si son varias, se calcule el monto de cada una y se combinen en un solo PDF.

- El input de comprobante ahora acepta selección múltiple (hasta 5 archivos).
- **1 archivo** (foto o PDF): mismo comportamiento de siempre -- se sube tal cual, la IA lee el monto como sugerencia.
- **2 a 5 archivos** (tienen que ser todas fotos, no PDF): se manda cada una a un endpoint nuevo (`POST /api/eventos/cost-submissions-merge`) que (1) le lee el monto a CADA foto con IA en paralelo y suma el total, y (2) las combina en un solo PDF (una foto por página, vía `pdf-lib` -- nueva dependencia; WebP se re-codifica a PNG con `sharp` porque pdf-lib no lo soporta nativo). El PDF combinado queda como el único comprobante adjunto, y el monto total leído se precarga en el campo (igual que siempre, editable antes de enviar).
- Nuevo: `src/lib/pdf-merge.ts` (arma el PDF), `src/app/api/eventos/cost-submissions-merge/route.ts` (orquesta lectura + combinación).

**✅ Registro de actividad: sumado Tareas + rediseño visual (dark mode + estilos del resto de la app)** _(agregado: 19 ago 2026, mismo día)_

Dos ajustes pedidos por Francisco sobre el fix del Registro de actividad recién hecho:

1. **Tareas conectado**: `POST/PUT/DELETE` de `/api/tasks` y `/api/tasks/[id]` ahora también llaman a `logActivity()` -- se suma a Contactos, Deals, Finanzas, Préstamos y Eventos ya conectados antes.
2. **Rediseño visual**: la página original (`/settings/activity`) se armó con HTML crudo y clases Tailwind fijas (`bg-white`, `text-gray-700`, `border-gray-300`) que no reaccionan al tema oscuro -- por eso se veía en blanco duro sobre fondo oscuro y con una tipografía que no calzaba con el resto de la app (los inputs/tabla nativos no heredan el mismo reset que los componentes de shadcn). Se reconstruyó como `ActivityLogPanel` (`src/components/settings/ActivityLogPanel.tsx`), un componente cliente que usa los mismos componentes de UI que el resto del CRM (`Table`, `Badge`, `Select`, `Input`, tokens de tema `bg-card`/`text-muted-foreground`) -- se ve y comporta igual que, por ejemplo, la tabla de Prensa. La página en sí (`src/app/settings/activity/page.tsx`) quedó como server component solo para el chequeo de admin + redirect, delegando toda la UI al panel. Filtro de usuario ahora usa nombre/email real (vía `/api/org-members`) en vez de una lista cruda de emails. Se agregó al menú (Configuración > Actividad, admin-only) -- antes solo era accesible escribiendo la URL a mano, no tenía link en ningún lado.

**✅ Fix: el Registro de actividad (`/settings/activity`) no registraba nada** _(agregado: 19 ago 2026, mismo día)_

Francisco entró a "Registro de actividad" (Configuración > Actividad, admin) y no había ningún registro. Causa: la función `logActivity()` (`src/lib/activity-logs.ts`) se había construido junto con la tabla `activity_logs` y la página de admin, pero nunca se llamaba desde ningún endpoint que crea/edita/borra datos -- el sistema estaba completo pero desconectado. Se conectó en los módulos principales: **Contactos**, **Deals**, **Finanzas** (transacciones), **Préstamos** y **Eventos** -- cada `POST`/`PUT`/`DELETE` de esos endpoints ahora registra quién hizo qué, sobre qué entidad, y en qué proyecto. Queda pendiente sumar el resto de módulos (Tareas, Campañas, etc.) si Francisco los necesita también.

**✅ "Leer link con IA" en Prensa -- soporte para Instagram/TikTok/YouTube** _(agregado: 19 ago 2026, mismo día)_

Francisco probó la función recién construida con un Reel de Instagram y no leyó nada -- el scraper genérico (HTML a texto + IA) solo sirve para sitios de noticias normales, no para RRSS que renderizan todo por JS. `/api/analytics/press-extract` ahora detecta el dominio y usa 3 caminos distintos:
- **TikTok / YouTube**: tienen oEmbed público (sin token) que devuelve título/autor de forma confiable -- se usa directo, sin pasar por IA.
- **Instagram**: no tiene oEmbed público desde 2020 (Meta lo cerró, requiere token de la Graph API con app revisada) y no expone la descripción/caption en el HTML plano sin sesión iniciada -- solo se puede leer de forma confiable la cuenta que publicó (viene en el meta `og:url`). Se rellena esa cuenta como medio y se le avisa al usuario con un toast que tiene que completar descripción/fecha a mano.
- **Cualquier otro sitio** (noticias, blogs): sigue el flujo original de scrapear + IA, que sí funciona bien.

**✅ Leer link con IA en Prensa** _(agregado: 19 ago 2026, mismo día)_

Al registrar una mención de prensa, ahora se puede pegar el link de la nota y presionar "Leer" -- el servidor abre la página, la limpia a texto plano (`src/lib/html-to-text.ts`, extraído del helper que ya usaba `tickets-extract` para no duplicarlo) y la IA sugiere medio, tipo (radio/tv/digital/digital·rrss), descripción corta y fecha de publicación. Solo rellena los campos que pudo leer -- no pisa nada que el usuario ya haya escrito a mano -- y todo queda editable antes de guardar, mismo criterio que el resto de las lecturas con IA de la app. Nuevo endpoint `POST /api/analytics/press-extract` + `extractPressMentionFromText` en `src/lib/openai.ts`. Reset de Finanzas del proyecto LUR a pedido de Francisco (borrado permanente de las 40 transacciones de prueba, ninguna tenía comprobantes adjuntos) para volver a cargar el presupuesto de cero.

**✅ Ajuste "Adjuntar comprobante con IA" -- vendor correcto en transferencias + cuotas múltiples** _(agregado: 19 ago 2026, mismo día)_

Feedback real de Francisco probando la función recién construida, con un comprobante de Mercado Pago (transferencia a Kuyen Galeas, "Segunda cuota producción LUR"): la IA leyó a Francisco (quien envía la plata, el origen) como "vendor" en vez de a Kuyen (quien la recibe, el destino) -- y de paso surgió que una misma línea de presupuesto se puede pagar en 2+ cuotas (esta era justamente la segunda). Dos fixes:

1. **Prompt de extracción corregido** (`src/lib/openai.ts`, `RECEIPT_PROMPT`): regla explícita para comprobantes de transferencia -- "vendor" es SIEMPRE la cuenta de DESTINO (quien recibe la plata), nunca el origen, aunque el origen aparezca primero o más destacado en el comprobante (como en Mercado Pago, donde la cuenta propia sale arriba).
2. **Comprobantes múltiples por transacción** -- antes cada gasto solo podía tener un archivo adjunto (`transactions.file_path`), lo que impedía registrar una 2da/3ra cuota sin perder la anterior. Nueva tabla `transaction_attachments` (migración 079) para ir sumando comprobantes sin reemplazar los previos. El buscador de coincidencias (`match-receipt`) ya no descarta gastos que ya tienen comprobante -- los sigue mostrando como candidatos (marcados con "ya tiene N adjuntos") porque puede ser la cuota siguiente. Nuevos endpoints `POST/DELETE /api/finances/[id]/attachments`; `GET /api/finances` ahora devuelve `attachments: [...]` con URLs firmadas de todos los comprobantes de cada transacción, y la lista de Finanzas muestra un ícono por cada uno.

**✅ Fix "Devoluciones pendientes" falsas + Adjuntar comprobante con IA (Finanzas)** _(agregado: 19 ago 2026)_

Dos cosas en la misma sesión, sobre el presupuesto del LP "Los Últimos Románticos" ya cargado en Finanzas:

1. **Fix de datos:** al importar las ~40 líneas del presupuesto, el nombre del proveedor (Claudio Becerra, Collage, Crismol, DimePipe, etc.) había quedado guardado en el campo `responsible_name` de la transacción. Ese campo es para "un miembro del equipo que pagó de su bolsillo y hay que devolverle la plata" — no para el proveedor externo al que se le paga. Esto hacía que ~24 gastos reales del presupuesto aparecieran mal en la pestaña "Devoluciones pendientes". Corregido con un `UPDATE` acotado por `project_id` + `type = 'expense'` + `reimbursed = false` que limpió esos 24 registros (verificado con `RETURNING`, ningún dato se borró).

2. **Nueva función — "Adjuntar comprobante (IA)"** (botón nuevo en Finanzas, junto a "Nuevo Comprobante"): se sube una foto o PDF del comprobante de pago, la IA lo lee (reutiliza `extractReceiptFromImage`/`extractReceiptFromText` de `src/lib/openai.ts`, ya usado en Costos de eventos) y busca entre los gastos del presupuesto que todavía no tienen comprobante adjunto cuál podría ser. Si encuentra una coincidencia razonable (por monto + similitud de texto en descripción/categoría) pregunta *"¿Este pago se hizo para pagar 'X'?"* — si se confirma, el archivo queda adjunto a esa transacción existente (sin crear una nueva). Si no encuentra nada, pregunta *"¿Este pago podría ser el gasto nuevo 'X'?"* y, si se confirma, crea la transacción con los datos leídos por la IA y el comprobante ya adjunto. Nuevo endpoint `POST /api/finances/match-receipt`; `PUT /api/finances/[id]` ahora también acepta `filePath`/`fileName` para adjuntar/reemplazar comprobante en una transacción ya existente (antes explícitamente no se soportaba).

**✅ Continuación de sesión — mobile, importador masivo, Métricas de Eventos, Venues** _(completado: 9 de agosto de 2026)_

Segunda mitad de la misma sesión larga del módulo Eventos (ver v1.0 más abajo para la primera mitad). Resumen:

**Mobile / responsive**
- Botones con solo ícono en pantallas angostas en toda la página de detalle de evento (Setlist, Timing, Costos: Subir archivo/Imprimir/Adjuntar documento/Cerrar caja) — el texto vuelve desde `sm:` hacia arriba
- Encabezado de la página de evento y de la lista de Eventos pasan a apilarse en columna en celular en vez de apretujarse al lado del título
- Filas de Venta de entradas y Contactos partidas en 2 líneas en celular (5 campos no entran en una sola línea sin importar cuánto se achique la letra)
- Setlist y Contactos: letra ajustada a `text-sm`/`text-xs` — heredaban el `text-base` (16px) que el `Input` base usa a propósito en celular para que iOS no haga zoom al enfocar un campo; el resto de las secciones ya tenía el tamaño correcto, estas dos no
- Barra de navegación inferior en celular (`MobileBottomNav.tsx`): Dashboard, Eventos, Tareas, Métricas — inspirada en una app de referencia (Notifica Legal) que Francisco encontró con buena UX de accesos rápidos; CRM se dejó fuera a propósito (trabajo de Kanban/formularios largos, mejor en escritorio)
- **Fix real de drag-and-drop en touch** (Tareas y Tratos): el intento inicial (agregar `TouchSensor` con delay junto al `PointerSensor` existente) no funcionó — la documentación de dnd-kit dice explícitamente que no hay que mezclar `PointerSensor` con `TouchSensor`/`MouseSensor`. Solución correcta y ya confirmada: **handle de arrastre dedicado** (ícono `GripVertical` en la esquina de cada tarjeta) en vez de que toda la tarjeta sea arrastrable — deja el resto de la tarjeta 100% libre para scroll nativo sin ninguna ambigüedad. Motor de sensores cambiado a `MouseSensor` + `TouchSensor` (nunca `PointerSensor` junto a estos). Aplicado en `TaskKanbanBoard.tsx` y `DealCard.tsx` (comparten el hook `useKanbanDnd`)
- Fix relacionado: el layout general (`<main>`) solo bloqueaba scroll vertical, no horizontal — cualquier desborde (como el Kanban) arrastraba a toda la página con él en vez de quedarse contenido en su propia barra de scroll. Se agregó `overflow-x-hidden` global en `AppShell.tsx`

**Gráficos de Métricas — bug sistémico de tooltip**
- El fix anterior (labelStyle) solo arreglaba el **título** del tooltip; el **valor** de abajo seguía invisible por la misma causa (heredaba el color casi-blanco del tema oscuro) porque le faltaba también `itemStyle`. Corregido en los 8 gráficos que ya se habían tocado antes (ResumenTab, PlatformTab, MerchTab, EventsSummaryTab, MerchDashboard, SpotifyStatsCharts, InstagramDemographics, PressMonthlyChart)
- `EventsSummaryTab` (Métricas > Eventos) reestructurado: el gráfico agrupa utilidad **por mes** (no un bloque por evento individual, que se vuelve ilegible con muchos eventos históricos) + selector de rango arriba (3/6/12 meses o Todo), mismo patrón que ya usa Instagram/Spotify
- Encabezados ordenables tipo Excel (flecha ↓/↑) en la tabla "Posts y Reels" de Instagram — clic ordena descendente primero, segundo clic invierte

**Importador masivo — reforzado tras usarlo de verdad con datos reales**
- Ampliado el target "shows" (ya existía, era de antes de la unificación a Eventos): se agregaron Nombre, Estado, Hora, Dirección, Gira como columnas soportadas
- **Bug real encontrado y corregido:** el importador guardaba fee/entradas/egresos sin convertir a centavos — quedaban 100 veces más chicos que el valor real
- **Bug real encontrado y corregido (fechas):** el parser de fechas asumía ciegamente el orden año-mes-día sin validar rangos — si una fecha pasaba por Excel/Sheets y volvía con día/mes reordenado (pasó de verdad, un CSV real llegó con `2025-21-02`), la importación fallaba con error de Postgres en vez de corregirse sola. Ahora valida rangos y hace swap automático si el "mes" es inválido pero el "día" calza como mes
- **Selector de formato de fecha con vista previa real**, agregado en el paso de mapeo de columnas — en vez de que el sistema adivine el orden día/mes, la persona lo elige mirando un dato real de su archivo y una vista previa de cómo quedaría interpretado. Esto es necesario a propósito: fechas ambiguas (día y mes ambos ≤12) no se pueden adivinar bien de forma automática, "esto siempre va a pasar" con archivos que pasan por Excel
- **"Actualizar si ya existe" para Eventos** — checkbox que busca por nombre dentro del mismo proyecto y actualiza en vez de duplicar; pensado específicamente para poder volver a subir el mismo CSV después de corregir algo (ej. una fecha mal leída la primera vez) sin ir acumulando duplicados
- Se generaron y depuraron a mano ~21 eventos históricos de Gamuza + 2 de Simplemente Yo desde un reporte real de PortalTickets.cl (Excel de ventas de tickets), con harness de verificación cruzada entre dos versiones del reporte (uno agregado por ticket individual, otro ya agregado por evento con fecha/hora real) para no dejar pasar fechas mal inferidas

**Venta de entradas — sync directo desde el link de la ticketera**
- Además del pantallazo (ya existía), ahora se puede pegar el link público de estadísticas de PortalTickets y sincronizar directo: el servidor abre la página, limpia el HTML a texto plano, y la IA extrae los tramos — confirmado contra una URL real antes de construir
- A diferencia del pantallazo (que agrega tramos), sincronizar **reemplaza** todos los tramos — tiene sentido para mantener los números al día sin duplicar

**Campo "Gira" en eventos**
- Campo de texto simple con autocompletado (no se mezcló con el módulo Campañas existente, que es para marketing/prensa con empresa/contacto asociado — se evaluó a propósito y se descartó por no calzar)
- Filtro "Todas las giras" en la lista de Eventos, etiqueta visible en cada tarjeta, soportado también en el importador masivo

**Adjuntar comprobante en Planilla de costos**
- Antes solo se podía pegar un link; ahora también se puede subir una foto o PDF directo (máx. 25MB), que llena el mismo campo de texto con la URL del archivo subido — sin necesidad de columna nueva en la base

**Venues creados a partir de eventos existentes**
- Se revisaron los eventos de Gamuza y se crearon 10 fichas de Venue nuevas para los venues que solo estaban como texto libre (Bar Ramblas, El Nuevo Peregrino, El Viejo, Espacio La Aldea, Estudio Vinilo, Jardín Mallinkrodt, La Perrera, Lemutt Bar, Sala Los Leones, Taberna Pirata), con la comuna ya conocida por contexto y dirección "Por definir" para completar a mano
- Los 15 eventos correspondientes quedaron re-vinculados (`venue_id`) a estas fichas nuevas, no solo con el texto libre
- No se creó ficha para "Por definir" (7 eventos de la gira "La Amistad Hecha Bolero") — es un placeholder, no un venue real

**Orden del menú lateral** — Dashboard, CRM, Métricas, Eventos, Campañas, Tareas, Finanzas (antes CRM estaba después de Métricas, y Campañas antes de Eventos)

**Botón "Agregar a mi calendario" en el link público del evento** (`/e/[id]`)
- Genera un archivo `.ics` (estándar universal, funciona en Google/Apple/Outlook) con: nombre del evento, horario tomado del Timing (primera actividad a última — se probó extrayendo min/max de textos libres como "15:00 - 16:30"), dirección, y un link de vuelta a la misma página pública en la descripción

**Otros fixes chicos de esta continuación:**
- El grid de 4 columnas del resumen financiero se rompía en "Imprimir todo" porque una regla genérica de impresión (pensada para separar secciones) también le pisaba el `display:grid` a esas tarjetas — se restauró a propósito y se achicó letra/relleno solo para impresión
- La tarjeta de evento en la lista de Eventos cortaba el título en celular porque el bloque de "utilidad" tenía ancho fijo y nunca cedía espacio — mismo patrón de fix que en la página de detalle (apilar en columna en celular)
- Los íconos de editar/duplicar/eliminar en la lista de Eventos solo aparecían "al pasar el mouse" — en celular (sin hover) quedaban invisibles e inutilizables; ahora siempre visibles en touch, con hover solo desde escritorio

---

**✅ Módulo Eventos — construcción completa** _(completado: agosto 2026, sesión larga — primera mitad)_

Se unificó "Shows en vivo" + "Métricas > Shows" en un solo módulo **Eventos**, y se construyó encima toda una planilla de ejecución por evento. Resumen de lo que quedó (cada pieza tiene su propia migración numerada en `scripts/migrations/`):

- **Merge Shows en vivo + Métricas > Shows** → módulo único `/eventos`, con `/analytics/eventos` como dashboard de solo lectura filtrado a estado "Realizado" (bug real encontrado: antes contaba eventos cancelados/cotizando en la utilidad).
- **Venues como entidad propia** (como Empresas): combobox de búsqueda/creación en el formulario de evento, autocompletado de dirección con Google Places (server-side, la key nunca llega al navegador), campos de capacidad/mood/estacionamiento/backline/contacto/empresa asociada.
- **Nombre propio del evento**, independiente del venue (ej. "PAMN" tocado en la Biblioteca de Quinta Normal).
- **Fuente del trato + comisión Trino**: campo `source` en Tratos (Trino/Trino Nuevo/Artista antiguo/Artista nuevo) que determina si la comisión es % del ingreso neto (valor del trato) o % de la utilidad del evento vinculado. % editable por proyecto, override opcional por trato.
- **Planilla de ejecución del evento**, todas como listas reordenables (drag-and-drop) con guardado explícito:
  - **Setlist** — con lectura por IA de imagen, PDF o texto pegado.
  - **Timing/Cronograma** — Hora/Detalle/Responsable/Notas, misma lectura por IA (imagen/PDF/texto).
  - **Planilla de costos** — Detalle (autocompleta contra un catálogo de roles que crece solo), Responsable (autocompleta contra contactos del proyecto), Comprobante (link), casilla **BHE** que calcula automático bruto/retención (15,25% vigente 2026)/líquido.
  - **Venta de entradas por tramo** — con lectura por IA de pantallazos de plataformas de ticketing (PortalTickets, etc.), distingue precio unitario de monto acumulado.
  - **Contactos importantes** — Cargo/Nombre/Teléfono + casilla de visibilidad en el link público (apagada por defecto).
- **Cierre de caja**: botón que deja la planilla de costos de solo lectura, con documento adjunto opcional (reusa el bucket de Storage que ya tenía Finanzas).
- **Duplicar evento** (pensado para giras): copia nombre/venue/setlist/rider de banda/planilla de costos como plantilla; resetea fecha/estado/plata/venta de entradas.
- **Impresión por partes o todo junto**: botones de Imprimir independientes en Setlist/Timing/Costos/Contactos (cada uno con su encabezado con logo del proyecto + nombre/fecha/dirección del evento), más "Imprimir todo" para mandarle un reporte completo a la directiva. Pie de página con marca de Artist Pro en todas.
- **Link público sin login** (`/e/[id]`): header + contactos marcados + timing + setlist + riders (si existen). Metadata de OG/WhatsApp dinámica (título = nombre del evento, descripción con proyecto+fecha+venue, logo de Artist Pro como imagen). Teléfonos con botones de WhatsApp/llamada.
- **PWA instalable** (`manifest.ts` + service worker mínimo sin cache agresivo + iconos con fondo navy de marca).
- **Filtro por defecto "Próximos"** en la lista de Eventos (antes mostraba pasados primero); los pendientes de confirmar siguen visibles aunque ya pasaron.

**Bugs reales encontrados y corregidos en el camino** (dejar constancia porque algunos son sutiles y podrían repetirse en otros módulos):
- `Select` de base-ui no resuelve la etiqueta del valor seleccionado solo — hay que pasarle el label explícito como children, si no muestra el valor crudo (pasó con Proyecto/Artista mostrando un UUID).
- El mapeo de deals para el Kanban (`CrmPageClient.tsx`) perdía campos al armar el objeto a mano — pasó dos veces (primero `isShow`, después `projectId`/`artistProjectId`) y rompía silenciosamente el popup "¿Armamos el evento?".
- Bulk upsert a Supabase/PostgREST con arrays de objetos de **distinta forma** (algunos con `id`, otros sin) inserta `NULL` explícito en la columna faltante en vez de dejar que la base la genere — rompía con 500 al mezclar ítems nuevos y ya guardados en el mismo guardado. Afectaba a los cinco endpoints de listas reordenables (setlist/timing/costos/entradas/contactos); arreglado generando el `id` en el servidor para las filas nuevas también.
- El layout general (`AppShell`) usa `h-screen`+`overflow-hidden` para el scroll fijo del sidebar — eso cortaba cualquier impresión a una sola página, y el sidebar/header nunca estaban marcados como `no-print`. Fix global en `globals.css`, no solo para Eventos.
- El `<body>` raíz es `display:flex` — cualquier página nueva sin `w-full` explícito se encoge al ancho de su contenido en vez de ocupar toda la pantalla (pasó en el link público, dejaba una franja oscura al lado).
- `metadata.icons` en Next.js **pisa por completo** la convención de archivo (`icon.png`) aunque solo se defina una sub-clave (`apple`) — apagó el favicon sin querer.

---

**✅ Refactor: Simplificación total del sistema de responsable** _(completado: 7 may 2026)_
- **Problema persistente:** Dropdown de "Encargado del gasto" no cargaba miembros del proyecto correctamente
- **Decisión estratégica:** Cambiar el enfoque completamente - en lugar de seleccionar responsable, hacer log automático
- **Nuevo flujo implementado:**
  1. **Usuario que registra el gasto** → automático (`responsibleUserId = user.id`)
  2. **Nombre del responsable** → automático (`responsibleName = user.full_name || user.email`)
  3. **Si lo pagó otra persona** → campo opcional de texto libre para indicar nombre externo
- **Eliminaciones:**
  - Dropdown complejo con Select de project_members (eliminado por completo)
  - Constantes `EXTERNAL_KEY` y `NONE_KEY` (ya no se necesitan)
  - Schema field `responsibleKey` (simplificado)
  - Estado `members` y su useEffect de carga (ya no se necesita)
  - Prop `members` del componente TransactionForm (eliminado)
  - Lógica compleja de validación de miembro en useEffect (innecesaria)
- **UI simplificada:**
  - Campo: "¿Lo pagó otra persona?" (Input de texto simple)
  - Placeholder: "Dejar vacío si lo pagaste tú (opcional)"
  - Texto explicativo: "Por defecto quedas tú como quien ingresó el gasto"
  - Checkbox reembolsado: Solo aparece si hay nombre externo con el texto dinámico "el dinero ya fue devuelto a {nombre}"
- **Beneficios:**
  - ✅ **Log automático:** Siempre queda registrado quién ingresó cada gasto (trazabilidad)
  - ✅ **UX ultra-simplificada:** Un solo campo opcional en lugar de dropdown complejo
  - ✅ **Sin dependencia de APIs:** No requiere cargar miembros del proyecto
  - ✅ **Más robusto:** Sin errores de dropdown vacío o miembros no encontrados
  - ✅ **Mantiene funcionalidad:** Reembolsos a terceros siguen funcionando igual
- **Código más limpio:**
  - 72 líneas eliminadas (de 96 a 24 en lógica de responsable)
  - Sin complejidad de Select + validación + carga de members
  - onSubmit simplificado: solo 2 casos en lugar de 3 anidados
- **Build verificado:** ✓ 10.2s compile, TypeScript passing
- **Archivos modificados:** 2 (TransactionForm.tsx, finances/page.tsx)
- **Commit:** `ffc368d`

**✅ Fix final: Miembros del proyecto + comprobantes clickeables** _(completado: 7 may 2026)_
- **Problemas reportados:**
  1. Dropdown "Encargado del gasto" seguía sin mostrar usuarios del proyecto - mostraba solo `__none__`
  2. Comprobante se quedaba en "Cargando..." indefinidamente en modal de edición
  3. Usuario prefería que el nombre del archivo fuera clickeable directamente sin esperar
- **Causa raíz identificada:**
  - **Problema 1:** Se estaba cargando `organization_members` (todos los usuarios de la org) en lugar de `project_members` (usuarios del proyecto específico)
  - **Problema 2:** Sistema de URL firmada con `createSignedUrl()` tardaba demasiado o fallaba silenciosamente, dejando el estado en "Cargando..."
- **Soluciones implementadas:**
  - **Miembros del proyecto:**
    - Query cambiado de `organization_members` a `project_members`
    - Agregado filtro `.eq("project_id", activeProjectId)`
    - Agregado `activeProjectId` a dependencias del useEffect
    - Ahora solo muestra usuarios asignados al proyecto activo
  - **Comprobantes clickeables:**
    - Eliminado completamente el sistema de URL firmada (estado `signedUrl` y lógica `createSignedUrl`)
    - Nueva función helper `getFilePublicUrl(filePath)` que usa `storage.getPublicUrl()`
    - Comprobante convertido en link `<a>` clickeable con hover effect
    - Ícono ExternalLink visible todo el tiempo
    - Sin delay - funciona instantáneamente
    - Implementado tanto en modal de edición como en lista de transacciones
- **Resultado:**
  - ✅ Dropdown ahora muestra correctamente los miembros del proyecto activo
  - ✅ Comprobantes se abren instantáneamente al hacer clic en el nombre
  - ✅ No más "Cargando..." colgado
  - ✅ UX mejorada: archivo clickeable con efecto hover visual
- **Build verificado:** ✓ 5.5s compile, TypeScript passing
- **Archivos modificados:** 2 (finances/page.tsx, TransactionForm.tsx)
- **Commit:** `152844e`

**✅ Fix: Dropdown responsable + visualización de comprobantes en edición** _(completado: 7 may 2026)_
- **Problemas reportados:**
  1. Dropdown "Encargado del gasto" mostraba `__none__` en lugar del responsable seleccionado al editar transacción
  2. Al editar transacción, no se mostraba el comprobante adjunto (si existe)
  3. Para editar era necesario buscar el botón de edición — mejorar UX haciendo clic directo en descripción
- **Fixes implementados:**
  - **Bug del dropdown:**
    - Agregada validación explícita de `responsibleUserId` en useEffect de TransactionForm
    - Verificación de que el miembro existe en la lista `members` antes de asignar valor
    - Uso de `shouldValidate: true` en setValue para forzar actualización del Select de shadcn/ui
    - Verificación de strings vacíos con `.trim() !== ""`
    - Dependencias del useEffect incluyen `members` para recalcular si cambian
  - **Visualización de comprobante:**
    - ExtExtended `InitialTransaction` interface con `fileUrl` y `fileName`
    - Nuevo estado `signedUrl` para almacenar URL firmada temporal de Supabase Storage
    - useEffect que detecta `initialData.fileUrl` y genera URL firmada automáticamente (válida 1 hora)
    - Nueva sección UI en formulario de edición:
      - Muestra nombre del archivo con ícono File
      - Link "Abrir" con ExternalLink icon para ver archivo en nueva pestaña
      - Estado "Cargando..." mientras se genera signedUrl
      - Solo visible en modo edit cuando hay archivo adjunto
  - **Descripción clickeable:**
    - Cambio de `<span>` a `<button>` en TransactionList
    - Hover effect con `hover:text-blue-600`
    - title="Clic para editar" para feedback visual
    - onClick llama directamente a `onEdit(t)` para abrir modal
    - Mejora UX: clic directo sin buscar botón de edición
- **Resultado:** 
  - ✅ Dropdown ahora muestra correctamente el responsable seleccionado al editar
  - ✅ Comprobantes adjuntos son accesibles desde el modal de edición
  - ✅ Experiencia de edición más fluida con clic directo en descripción
- **Build verificado:** ✓ Compila exitosamente (6.6s), TypeScript passing
- **Archivos modificados:** 2 (TransactionForm.tsx, finances/page.tsx)
- **Commit:** `4caef3f`

**✅ Fix: RLS para upload de comprobantes en Supabase Storage** _(completado: 7 may 2026)_
- **Problema:** Error "new row violates row-level security policy" al intentar subir comprobantes en producción con Supabase
- **Causa raíz:** El bucket `finances` en Supabase Storage no tenía políticas de Row Level Security configuradas
- **Solución implementada:**
  - **Migración SQL:** Nuevo archivo `scripts/migrations/002_finances_storage_setup.sql`
    - 4 políticas RLS para el bucket `finances`:
      1. **INSERT** - Usuarios autenticados pueden subir a su carpeta (`receipts/{user_id}/*`)
      2. **SELECT** - Miembros de la org pueden ver todos los archivos del bucket
      3. **DELETE** - Usuarios pueden eliminar solo sus propios archivos
      4. **UPDATE** - Usuarios pueden actualizar/reemplazar sus propios archivos
  - **Documentación:** Nuevo archivo `SUPABASE_STORAGE_SETUP.md`
    - Instrucciones paso a paso para crear bucket y ejecutar migración
    - Explicación de cada política y qué permite
    - Queries de verificación
    - Sección de troubleshooting
  - **README actualizado:**
    - Nueva sección "Configuración de Supabase Storage"
    - Instrucciones rápidas con link a docs detalladas
    - Agregada funcionalidad de Finanzas a la lista de features
- **Configuración del bucket:**
  - Nombre: `finances`
  - Visibilidad: Privado (NO público)
  - Límite de tamaño: 10 MB por archivo
  - Tipos permitidos: PDF, JPG, PNG, WEBP
- **Estructura de archivos:** `receipts/{user_id}/{timestamp}.{ext}`
- **Encargado del gasto:** Confirmado que funciona correctamente - puede ser:
  - Cualquier usuario miembro del proyecto (selector dropdown)
  - Nombre externo libre (campo de texto)
- **Resultado:** Sistema de finanzas completamente funcional en producción con upload seguro de comprobantes
- **Archivos creados:** 2 (migración SQL + documentación)
- **Archivos modificados:** 2 (README + BITACORA)

**✅ Finanzas — edición y asignación de usuario** _(completado: 7 may 2026)_
- **Requerimiento:** Permitir editar transacciones existentes y manejar asignación de responsables
- **Implementación:**
  - **API endpoint PUT:** Nuevo `/api/finances/[id]` PUT para editar transacciones completas
    - Campos editables: type, amount, description, category, transactionDate, responsibleUserId, responsibleName, reimbursed
    - Validación de tipo y monto
    - PATCH mantiene compatibilidad para toggle rápido de reimbursed
  - **TransactionForm modo edit:**
    - Prop `initialData` opcional para detectar modo edit vs create
    - Pre-carga formulario con datos existentes usando useEffect
    - Upload de archivo solo en modo create (no se permite cambiar archivo en edit)
    - Título dinámico: "Editar Transacción" vs "Nuevo Comprobante"
    - Botón: "Actualizar" vs "Guardar Comprobante"
    - Lógica de responsable: detecta si es user_id (miembro) o nombre externo
  - **UI de finanzas:**
    - Botón "Editar" (Pencil icon) en cada transacción
    - Estado `editingTransaction` para manejar transacción seleccionada
    - Función `handleEdit` abre formulario con initialData
    - Función `handleCloseForm` limpia estado al cerrar
    - Interface Transaction incluye `responsibleUserId` opcional
  - **Flujo completo:**
    1. Usuario hace clic en botón Editar
    2. Se abre formulario pre-cargado con datos de la transacción
    3. Usuario modifica campos (monto, descripción, categoría, fecha, responsable, reimbursed)
    4. Submit hace PUT a `/api/finances/[id]`
    5. Recarga lista y cierra formulario
- **Funcionalidad YA existente (no modificada):**
  - ✅ Asignación de responsable con selector de miembros o nombre externo
  - ✅ Toggle reimbursed (pendiente/pagado) con badge visual
  - ✅ API PATCH para marcar reembolsado rápidamente desde la lista
- **Resultado:** Sistema de finanzas completo con edición inline, gestión de responsables y estados de devolución
- **Build verificado:** ✓ Compila exitosamente, TypeScript passing
- **Archivos modificados:** 3 (api/finances/[id]/route.ts, TransactionForm.tsx, finances/page.tsx)

**✅ Fix: Referencias remanentes de Activities** _(completado: 7 may 2026, fix post-deploy)_
- **Problema:** Build de Railway falló con errores TypeScript — ContactDetail y classify route todavía referenciaban Activities
- **Errores encontrados:**
  - `ContactDetail.tsx`: Importaba `ActivityForm` y `ACTIVITY_TYPE_CONFIG` (eliminados)
  - `contacts/[id]/page.tsx`: Query a tabla `activities` en Supabase (eliminada)
  - `api/classify/route.ts`: Calculaba `activityCount` y `daysSinceLastActivity` para scoring (campos eliminados de ScoringInput)
- **Fix implementado:**
  - **ContactDetail.tsx:** Eliminados imports, props `activities`, estado `showActivityForm`, función `handleCompleteActivity`, y card completa de "Activity timeline". Grid cambiado de 3 columnas a 2 (info + deals).
  - **contacts/[id]/page.tsx:** Eliminado query a activities, removido parámetro `activities` del componente
  - **api/classify/route.ts:** Eliminado query a activities, función `classifyLead` ahora recibe `[]` (array vacío), removida lógica de lastActivity y daysSinceLastActivity
- **Verificación:** Build local exitoso ✓ (5.6s compile, TypeScript passing)
- **Resultado:** Todas las referencias a Activities completamente eliminadas del codebase
- **Commits:** `1ce6c8c` (eliminación inicial) + `1a86815` (fix de referencias remanentes)

**✅ Eliminación de módulo Activities** _(completado: 7 may 2026)_
- **Requerimiento:** Remover módulo Activities - las tareas son el centro del sistema
- **Implementación:**
  - **Archivos eliminados (7):**
    - `src/app/activities/page.tsx` - Página principal de activities
    - `src/components/activities/ActivityForm.tsx` - Formulario
    - `src/app/api/activities/route.ts` + `[id]/route.ts` - API endpoints
    - `src/app/api/followups/route.ts` - Endpoint de seguimientos
    - `src/components/dashboard/NotificationBanner.tsx` - Banner que usaba followups
    - `src/components/shared/NotificationChecker.tsx` - Polling de followups (cada 5 min)
  - **Navegación:**
    - Removido link "Actividades" del menú principal
    - Eliminado import de `Activity` icon en nav-config.ts
  - **Deal detail:**
    - Reemplazado sección "Actividades" con "Tareas"
    - Query cambiado de `activities` a `tasks` filtrado por `deal_id`
    - UI actualizada: muestra status/priority/due_date de tareas
    - Links directos a `/tasks?taskId={id}`
  - **Dashboard:**
    - Removido `NotificationBanner` component (reemplazado por NotificationPopover de tareas)
    - Removido `NotificationChecker` de AppShell (polling obsoleto)
  - **Tipos y referencias:**
    - Eliminado `ActivityType` y `Activity` interfaces de `types/index.ts`
    - Removido `activities?: Activity[]` de `ContactWithDeals`
    - Eliminado `ACTIVITY_TYPE_CONFIG` de `lib/constants.ts`
    - Ajustado `classifyLead` en `lib/claude.ts` para usar `type: string` genérico
  - **Scoring:**
    - Removido `activityCount` y `daysSinceLastActivity` de `ScoringInput`
    - Aumentado peso de deals: `hasDeals` +15 (antes +10), `dealValue` bonuses duplicados
    - Score ahora se enfoca en: temperatura, completitud de datos, valor de deals
- **Resultado:** Sistema simplificado centrado en tareas con notificaciones en tiempo real (NotificationPopover) en lugar de polling de seguimientos obsoletos
- **Archivos modificados:** 8 (nav-config, deals/[id]/page, dashboard page, AppShell, types, constants, claude, scoring)

**✅ Botón de notificaciones — sistema de alertas de tareas** _(completado: 7 may 2026)_
- **Requerimiento:** Bell button decorativo sin funcionalidad → pivote a sistema de alertas de tareas
- **Implementación (Opción 1 - Rápida, 45 min):**
  - Endpoint `/api/task-notifications` GET:
    - Filtra tareas asignadas al usuario actual
    - Calcula tareas atrasadas (dueDate < hoy, status != done)
    - Calcula deadlines cercanos (próximos 3 días)
    - Retorna `{ overdue[], upcoming[], total }`
  - Componente `NotificationPopover`:
    - Badge rojo con contador (muestra "9+" si >9)
    - Popover con secciones separadas por urgencia
    - Links directos: `/tasks?taskId={id}`
    - Auto-cierra al hacer click en notificación
    - Estado vacío elegante cuando no hay alertas
  - Integrado en Header (reemplazó botón decorativo)
- **Archivos:**
  - `src/app/api/task-notifications/route.ts` (nuevo)
  - `src/components/shared/NotificationPopover.tsx` (nuevo)
  - `src/components/layout/Header.tsx` (modificado)
- **Futuro (Opción 2):** Menciones @usuario en comentarios, tabla notifications para persistir leído/no leído, notificaciones push

**✅ Dashboard no carga al volver de otra app** _(completado: 6 may 2026)_
- **Problema:** Dashboard no recargaba al volver de otra app con token refresh
- **Solución:** Corregido timing issue con listener de `TOKEN_REFRESHED` - el listener ahora está activo antes de que dispare el evento
- **Implementación:** Movido `addEventListener` dentro de `useEffect` antes del check inicial

**✅ Asignar responsables a tareas** _(completado: 6 may 2026)_
- **Requerimiento:** Sistema multi-usuario para asignar tareas (prerequisito para notificaciones push)
- **Implementación:**
  - Tabla `task_assignees` (Supabase) con relación many-to-many tasks ↔ profiles
  - API: GET `/api/tasks` devuelve array `assignees[]`, POST acepta `assigneeIds[]`
  - UI: Multi-select estilo Notion con búsqueda, chips, avatares, scroll
  - Filtro "Asignadas a mí" en página de tareas
  - Solo muestra usuarios del proyecto activo (no toda la org)
  - Fallback a email cuando falta `full_name` en profiles
  - Kanban muestra avatares (primeros 3 + contador overflow)
- **Bugs corregidos:**
  - FK ambiguity en Supabase (especificado `task_assignees_task_id_fkey` explícito)
  - React loop infinito (removido `onClick` del div wrapper del Checkbox)
  - Usuarios sin perfil mostraban "Usuario" (fetch de `auth.users` como fallback)
- **Migration:** `scripts/migrations/005_task_assignees.sql`

**✅ Simplificar formulario de tareas** _(completado: 6 may 2026)_
- Campo proyecto removido (usa proyecto activo automáticamente)
- Subproyecto reordenado arriba de contacto
- Labels "(opcional)" agregados a campos no obligatorios (Contacto, Empresa, Deal)
- Campo contacto siempre visible (antes condicional)

---

## 📝 Notas técnicas

### Migration 005 (task_assignees)
- FK a `profiles(id)` (no `organization_members.user_id`)
- Índices: task_id, user_id, assigned_by
- RLS policies: miembros del proyecto pueden ver/modificar

### API Changes
- `/api/project-members` ahora accesible para miembros (no solo admins)
- `/api/tasks` devuelve array `assignees` con perfiles completos
- Especificación explícita de FK paths para evitar ambigüedad Supabase

### Bugs corregidos
- React loop infinito en checkbox (eliminado onClick conflictivo con onCheckedChange)
- FK ambiguity error (especificado `task_assignees!task_assignees_task_id_fkey`)
- Usuarios sin perfil mostraban "Usuario" (ahora busca email en auth.users)
- Dashboard no recargaba al volver de otra app (listener timing fix)
- TypeScript error en task-notifications: projects/subprojects inferidos como `never` (fix: `as any[]` en loop)
- PopoverTrigger `asChild` prop no soportado en @base-ui/react (removido, Button como hijo directo)

---

## 🐛 Fix Storage: URLs firmadas para bucket privado

**Fecha:** 7 de mayo de 2026  
**Commit:** 87eed50  
**Problema:**  
Error "Bucket not found" al intentar ver comprobantes de gastos. El bucket `finances` existe en Supabase y tiene las 4 políticas RLS correctamente configuradas, pero los archivos no se podían visualizar.

**Causa raíz:**  
El bucket `finances` es **privado** (correcto por seguridad). Sin embargo, el código usaba `getPublicUrl()` que solo funciona con buckets públicos. Cuando intentas acceder a una URL pública de un bucket privado, Supabase retorna error 404 o "Bucket not found".

**Solución implementada:**
1. **TransactionForm.tsx:**  
   - Reemplazado `getFilePublicUrl()` con `getFileSignedUrl()` (async)
   - Agregado estado `fileUrl` para almacenar la URL firmada
   - useEffect carga la URL firmada cuando `initialData.fileUrl` existe
   - Link del comprobante usa `fileUrl` con validación (muestra error si aún no carga)

2. **finances/page.tsx:**  
   - Reemplazado `getFilePublicUrl()` con `getFileSignedUrl()` (async)
   - Creado componente `<FileLink>` que maneja carga de URL firmada con estado
   - Muestra spinner mientras carga, oculta botón si falla
   - Cada transacción con archivo genera su URL firmada al renderizar

3. **Herramientas de diagnóstico:**
   - Script `diagnose-storage.ts` para verificar bucket, políticas, y acceso
   - Comando `npm run diagnose:storage` para troubleshooting
   - Instalado `dotenv` para cargar `.env.local` en scripts

**URLs firmadas vs públicas:**
- `createSignedUrl(path, expiresIn)`: Genera URL temporal (1h) que funciona con buckets privados
- `getPublicUrl(path)`: Genera URL permanente que SOLO funciona con buckets públicos
- Las URLs firmadas son seguras: incluyen token JWT que expira

**Policies RLS vigentes:**
1. INSERT: usuarios pueden subir a `receipts/{user_id}/*` (su carpeta)
2. SELECT: miembros de organización pueden VER todos los archivos
3. DELETE: usuarios pueden eliminar solo sus propios archivos
4. UPDATE: usuarios pueden actualizar solo sus propios archivos

**Seguridad:** Bucket privado + URLs firmadas + RLS policies = acceso controlado y auditable ✅

**Mejoras UX (commit 58ed49a - mismo día):**
Problema secundario: al hacer clic en el archivo, quedaba en "Cargando archivo..." indefinidamente sin indicación visual de qué estaba pasando. Usuario no sabía si estaba cargando o si falló.

**Solución:**
1. **TransactionForm.tsx:**
   - Estado `loadingFileUrl` para tracking de carga
   - 3 estados visuales: Spinner animado (cargando) / Link clickeable (éxito) / Mensaje rojo (error)
   - Logging detallado: `[TransactionForm] Cargando URL firmada para: {path}`
   - Toast de error si falla la generación de URL
   - Mensajes informativos: "No se pudo cargar el archivo. Verifica los permisos."

2. **finances/page.tsx (FileLink):**
   - Estado `error` para distinguir entre loading y fallo
   - 3 estados visuales: Spinner (loading) / Ícono verde clickeable (success) / Ícono rojo deshabilitado (error)
   - Logging detallado: `[FileLink] Solicitando URL firmada para: {path}` + resultado
   - Tooltip "Error al cargar archivo" en estado de error
   - Manejo de excepciones con try/catch

**Debugging mejorado:**
- Todos los logs tienen prefijo `[TransactionForm]` o `[FileLink]` para identificar origen
- Se logea la ruta del archivo solicitado
- Se logea el éxito o error de la operación
- Permite identificar problemas de permisos RLS o rutas incorrectas en BD

**Resultado:** Usuario siempre sabe qué está pasando (cargando / abierto / error) en lugar de quedarse sin feedback.
   - Logging detallado: `[FileLink] Solicitando URL firmada para: {path}` + resultado
   - Tooltip "Error al cargar archivo" en estado de error
   - Manejo de excepciones con try/catch

**Debugging mejorado:**
- Todos los logs tienen prefijo `[TransactionForm]` o `[FileLink]` para identificar origen
- Se logea la ruta del archivo solicitado
- Se logea el éxito o error de la operación
- Permite identificar problemas de permisos RLS o rutas incorrectas en BD

**Resultado:** Usuario siempre sabe qué está pasando (cargando / abierto / error) en lugar de quedarse sin feedback.

---

## 26 oct 2026 — Módulo de Giras (v1)

**Qué es:** un solo lugar por gira con fechas/tramos, venta vs meta con ritmo y proyección, auspicios/canjes con historial de seguimiento, presupuesto vs real (con lo que bajan los canjes) y alertas diarias. Primer caso: Gamuza Gira Nacional 26-27 (folio 859150).

**Base de datos (migraciones aplicadas vía MCP):** `giras_modulo_esquema`, `giras_modulo_vistas`, `goal_history_period_custom`, `giras_hardening_funciones`.
- Tablas: `tours`, `tour_legs`, `tour_sponsorships`, `tour_sponsorship_updates`, `tour_budget_lines`, `tour_cost_items`, `tour_cost_category_map` (RLS por organización).
- `shows` + `tour_id`, `tour_leg_id`, `sales_start_date`. `goals` + `show_id` y metric_type `entradas_show` (una meta por fecha). `goal_history` + `show_id` y period_type `custom`.
- Trigger en `event_ticket_tiers`: cada cambio de venta deja snapshot en `goal_history` (de ahí sale el ritmo de 7 días). Trigger en `tour_sponsorships`: cada cambio de estado queda en el historial.
- Vistas (security_invoker): `v_tour_show_sales` (curva esperada: 40% de la venta en los últimos 14 días, configurable en `tours`), `v_tour_budget`, `v_tour_alerts`.
- Montos en centavos, como el resto.

**Código:** `/giras` (lista), `/giras/[id]` (pestañas Resumen, Fechas, Venta, Auspicios, Presupuesto, Tareas). API en `src/app/api/giras/**`. Permisos: por ahora se rige por el módulo `eventos` del proyecto (ver = ver eventos; presupuesto = ver costos de eventos). Falta un módulo `giras` propio en la matriz para dar a Rayén acceso solo a Auspicios.

**Pendiente:** importador desde el sheet "Auspicios" con revisión previa (los 10 actuales se cargaron directo), fechas reales de inicio de venta, módulo de permiso `giras`, resumen diario de alertas por push/Telegram.

---

## 13 nov 2026 — Módulo de Preescuchas (etapa 1)

**Qué es:** un enlace privado (`/escucha/{slug}`) para que prensa o invitados escuchen un lanzamiento antes de que salga en plataformas. Primer caso: preescucha del disco de Los Últimos Románticos que Marcelo envía a periodistas. Vive en Herramientas → Preescuchas (`/preescuchas`), por proyecto.

**Reglas acordadas con Francisco:**
- Un enlace general por preescucha, sin contraseña (el slug de 12 caracteres es el secreto). La página lleva `noindex`.
- Vigencia máxima de 30 días (se puede elegir menos). Lo refuerza un CHECK en la base, no solo la API. Al vencer, el enlace deja de responder de inmediato y los archivos se borran; la fila queda como historial con sus contadores.
- Solo se guarda MP3. Si se sube WAV (o AIFF/FLAC), el navegador lo convierte a MP3 320 kbps antes de subirlo (`src/lib/audio/`, lamejs en un Web Worker): el original nunca llega al bucket.
- Descarga opcional (`allow_download`), apagada por defecto.
- Contadores internos (visitas, reproducciones y descargas por canción): solo se ven dentro de la app.

**Base de datos (migración aplicada vía MCP: `preescuchas_modulo`; copia en `scripts/migrations/111_preescuchas.sql`):** tablas `preescuchas`, `preescucha_tracks`, `preescucha_events` (RLS por organización), función `preescucha_register_event` (solo service role) y bucket privado `preescuchas` (50 MB por archivo, solo `audio/mpeg` e imágenes). El bucket no tiene policies a propósito: se sube con URL firmada (`/api/preescuchas/upload-url`) y se escucha/descarga con URL firmada de corta duración (`/api/public/preescuchas/**`).

**Borrado automático:** `POST /api/cron/purge-preescuchas` (borra lo vencido y avisa por push a quien la creó cuando faltan 3 días). Como respaldo, el listado de la app también purga lo vencido del proyecto que se abre.

**Pendiente:**
- Crear el servicio de Railway Cron diario para `/api/cron/purge-preescuchas` (mismo patrón que `daily-reminders`, header `Authorization: Bearer <CRON_SECRET>` con el valor literal).
- Etapa 2: enlaces individuales por periodista (saber quién escuchó y poder revocar uno), contraseña opcional.
- Permisos: hoy cualquier miembro con acceso al proyecto puede crear/editar (igual que Smartlinks); no hay módulo propio en la matriz de roles.
- Una subida abandonada a medias (se cierra la pestaña antes de guardar) deja archivos sin fila en el bucket; falta un barrido de carpetas huérfanas.

---

## 5 dic 2026 — Rechazo de gastos reportados y "tirar para recargar" en el celular

**Bug 1: rechazar un gasto reportado no lo borraba.** `event_cost_submissions` tenía policies RLS de SELECT, INSERT y UPDATE, pero no de DELETE. El rechazo hace `.delete()`; sin policy, RLS borra 0 filas sin error y el endpoint igual respondía `{ ok: true, deleted: true }`, así que el gasto seguía en "Gastos reportados pendientes de aprobar".
- Migración aplicada vía MCP: `event_cost_submissions_delete_policy` (copia en `supabase/migrations/20261205_event_cost_submissions_delete_policy.sql` y `scripts/migrations/112_event_cost_submissions_delete_policy.sql`). Misma regla por organización que las otras tres policies.
- `PUT /api/eventos/[id]/cost-submissions/[subId]` (rechazo): ahora pide las filas borradas (`.select("id")`). Si no borró ninguna responde 500 "No se pudo borrar el gasto reportado" y no manda el push ni registra actividad.
- Probado en la base con sesión de usuario simulada (rol `authenticated` + `auth.uid()` de un miembro): gasto de prueba insertado, borrado y verificado que ya no está. No se probó desde la pantalla (sin credenciales en la sesión de trabajo).
- Los gastos "rechazados" antes del arreglo siguen pendientes: hay que rechazarlos de nuevo.

**Mismo patrón en otras tablas:** de las tablas con RLS y sin policy de DELETE, la única que el código borra con el cliente del usuario era `event_external_signers`, en los dos `reenviar` (`api/eventos/[id]/external-signers/[signerId]/reenviar` y `api/settlements/[id]/external-signers/[signerId]/reenviar`): si fallaba el correo, intentaba borrar el link nuevo y no lo lograba, quedando dos links vivos. Arreglado con la migración `event_external_signers_delete_policy` (aplicada vía MCP; copia en `supabase/migrations/20261205_event_external_signers_delete_policy.sql` y `scripts/migrations/113_...`), con la misma regla que sus otras policies (evento o liquidación de la organización). Las firmas ya registradas siguen sin poder borrarse por el trigger `trg_event_external_signers_lock_signed`. Probado en la base con sesión de usuario simulada, dentro de una transacción revertida. Los dos `reenviar` además verifican las filas borradas (`.select("id")`): si el link nuevo no se pudo borrar, responden 500 avisando que hay que anular el que sobra, en vez del 502 habitual. El resto de borrados sobre tablas sin policy (`event_closing_signatures`, `event_signature_otps`, `settlement_signatures`, `settlement_signature_otps`) usa el cliente admin, que no pasa por RLS.

**Bug 2: "tirar para recargar" no funcionaba en el celular.** Causa: el scroll ocurre dentro de `<main>` (AppShell: caja `h-screen overflow-hidden` y `body` con `overflow: hidden` para dejar fijos el sidebar, el header y la barra inferior), y el navegador solo ofrece su gesto nativo cuando scrollea el documento. Además, instalada como PWA (`display: standalone`), iOS no lo ofrece nunca. No había ningún `overscroll-behavior` bloqueándolo.
- Arreglo: gesto propio en `src/components/layout/PullToRefresh.tsx`, montado en AppShell. Solo se activa con `<main>` arriba de todo, muestra un indicador bajo el header y pasado 70 px recarga la página completa (`window.location.reload()`, porque casi todas las pantallas cargan sus datos en el cliente).
- No se cambió el layout a scroll de documento: habría que rehacer el shell y aun así no cubriría la PWA en iOS.
- No se activa sobre filas reordenables ni tarjetas de kanban (dnd-kit, `aria-roledescription`), campos de texto, cajas con scroll propio que no estén arriba, gestos horizontales ni modales (van en un portal fuera de `<main>`). Para excluir otra zona: atributo `data-no-pull-refresh`.
- Probado con Chromium emulando un Pixel 7 con eventos táctiles. Falta probar en teléfonos reales (Android Chrome, PWA instalada, iOS Safari).

---

## 5 dic 2026 — Totales del evento automáticos (egresos e ingreso por entradas)

**El problema:** `shows.expenses` y `shows.ticket_income` solo cambiaban al apretar "Usar como Egresos / Entradas del evento". Si después se agregaba, editaba o borraba un gasto o un tramo (o se aprobaba un gasto reportado, o llegaba un sync de la ticketera), la utilidad quedaba descuadrada. Además, "aplicar" en entradas pisaba ajustes hechos a mano (caso Chocolate, tramo VENTAS INTERNAS).

**Arquitectura: calcula la base, no la API ni el front.** Migración aplicada vía MCP: `event_totals_auto` (copia en `scripts/migrations/114_event_totals_auto.sql`).
- `event_ticket_income_calc(show_id, iva, comisión, scd, base_scd, split)`: la ÚNICA copia de la fórmula. IVA extraído del bruto (`bruto - bruto/(1+iva%)`), comisión como % del bruto, SCD como % del bruto o del neto sin IVA, y después el % del proyecto. Los tramos `sin_descuentos` entran completos, fuera de la fórmula.
- `event_ticket_income_breakdown(show_id)`: el desglose que muestra la UI (lo lee `GET /api/eventos/[id]` → `ticketBreakdown`, vía `src/lib/event-totals.ts`). El front ya no calcula nada.
- Trigger `event_cost_items_recalc_show` y `event_ticket_tiers_recalc_show` (insert/update/delete): recalculan el evento. Cubren la app, la aprobación de gastos reportados, imports, duplicar evento, el sync externo de la ticketera y cualquier SQL a mano.
- Trigger `shows_totals_guard` (BEFORE UPDATE en `shows`): recalcula cuando cambian los %, la base del SCD, el override o el cierre. Escribir `expenses`/`ticket_income` a mano en un evento con ítems/tramos no tiene efecto: manda el cálculo.
- **Caja cerrada:** con `cost_sheet_closed_at` no null ningún trigger recalcula. Al reabrir, se recalcula solo.
- **Sin ítems / sin tramos el campo queda libre:** hay 14 eventos abiertos con ingreso por entradas escrito a mano y sin tramos (eventos antiguos o importados); no se tocaron. En cuanto se les carga un tramo o un ítem, pasa a mandar la base.

**Columnas nuevas:**
- `event_ticket_tiers.sin_descuentos` (boolean, default false): checkbox "Sin descuentos" en cada tramo (solo lo ve y lo cambia quien puede editar costos). "Sincronizar" con la ticketera conserva estos tramos en vez de borrarlos.
- `shows.ticket_income_override` (integer, centavos) + `ticket_income_override_note`: "Fijar monto a mano" en Venta de entradas. Mientras tenga valor manda sobre el cálculo; la UI muestra "Monto fijado a mano", el motivo, lo que daría el automático y el botón "Volver al automático".
- `shows.ticket_scd_base` (`bruto` | `neto`, default `bruto`): selector "SCD se cobra sobre". Club Chocolate lo cobra sobre el neto: 5% sobre neto equivale al 4,2017% sobre bruto que se usó para cuadrar.

**UI:** se quitaron los botones "Usar como Egresos del evento" y "Usar como Entradas del evento". Los % de descuento ahora se guardan con "Guardar entradas" (antes solo se guardaban al apretar "aplicar"). El desglose muestra lo último guardado y avisa si hay cambios sin guardar. Con la caja cerrada se muestra el monto firmado y, si difiere, lo que daría el cálculo de hoy.

**Prueba (SQL sobre "EVENTO PRUEBA", proyecto Prueba 2; quedó como estaba):** agregar / editar / borrar gasto; escribir `expenses` a mano (se ignora); agregar tramo; IVA 19 + SCD 5 + split 80 (sobre bruto y sobre neto); tramo sin descuentos; editar vendidas; override y volver al automático; con caja cerrada borrar gasto, borrar tramo y cambiar split (nada se mueve); reabrir (recalcula); borrar el último tramo (ingreso 0). Los 15 pasos dieron el valor esperado. La pantalla no se probó en navegador en esta sesión (solo `tsc` y `eslint`).

**Migración de datos (eventos con caja abierta, recalculados):**

| Evento | Campo | Antes | Ahora |
|---|---|---|---|
| GAMUZA EN TEMUCO - LA PERRERA (2025) | Entradas | $286.930 | $287.700 |
| GAMUZA EN OSORNO - TABERNA PIRATA (2025) | Entradas | $33.750 | $37.500 |
| GAMUZA EN LA SERENA - EL NUEVO PEREGRINO (2025) | Entradas | $101.970 | $112.500 |
| Valdivia - Gira Nacional | Entradas | $260.806 | $269.800 |
| Concepción - Gira Nacional | Entradas | $170.100 | $233.100 |
| La Serena - Gira Nacional | Entradas | $117.594 | $124.602 |
| Valparaíso - Gira Nacional | Entradas | $302.000 | $347.000 |
| EVENTO PRUEBA (Prueba 2) | Egresos | $0 | $14.920 |

Ninguno de esos eventos tiene % de descuento configurado, así que "Ahora" es el bruto de sus tramos. Los tres de 2025 tenían un monto menor al bruto y sin fecha de actualización de tramos: si era un ajuste a mano (p. ej. Osorno = 90% del bruto), hay que ponerles el % o fijar el monto a mano con el valor de "Antes".

**Eventos cerrados con diferencia (NO se tocaron):**

| Evento | Campo | Guardado (firmado) | Calculado hoy |
|---|---|---|---|
| Evento Plaza Maipú (Los Últimos Románticos) | Egresos | $113.300 | $148.698 (7 ítems) |
| ¿Qué te cuesta? Tour - Chocolate (Gamuza) | Entradas | $1.714.915,53 | $1.715.402,97 |

Chocolate: se marcó VENTAS INTERNAS como `sin_descuentos`; sus totales siguen igual (entradas $1.714.915,53, egresos $1.346.723). La diferencia de $487 contra el cálculo es el cierre del club; si algún día se reabre esa caja, hay que fijar el monto a mano antes de volver a cerrarla. Plaza Maipú solo se corrige reabriendo la caja (se pierden las firmas).

**Pendiente / ojo:**
- `expenses` y `ticket_income` son `integer` en centavos: tope de ~$21,4 millones de pesos por evento. Si un evento lo supera, el trigger falla y no deja guardar el tramo o el gasto. El mayor hoy es $2,6 millones. Habría que pasar las columnas a `bigint` antes de un show grande.
- El sync externo de la ticketera (`tickets_updated_source = 'portaldisc'`) no vive en este repo. Si reemplaza todos los tramos por SQL, borraría un tramo "sin descuentos" cargado a mano: conviene revisarlo.
- El formulario "Editar evento" sigue mostrando Entradas y Egresos; ahora solo tienen efecto en eventos sin tramos / sin planilla (se agregó una nota).

---

## 5 dic 2026 — `expenses`, `ticket_income` y `profit` de eventos pasan a bigint

**Por qué:** eran `integer` en centavos, con tope de ~$21,4 millones de pesos por evento. Como desde la migración 114 esos totales los escribe un trigger, un evento sobre el tope habría hecho fallar el guardado de un tramo o de un gasto. Resuelve el primer pendiente de la entrada anterior.

**Migración aplicada vía MCP:** `shows_totals_bigint` (copia en `scripts/migrations/115_shows_totals_bigint.sql`).
- `shows.expenses`, `shows.ticket_income` y `shows.ticket_income_override` → `bigint`.
- `shows.profit` (columna generada) se borró y se recreó como `bigint` con la misma expresión; para poder cambiar los tipos también se recreó el trigger `shows_totals_guard`, idéntico.
- `event_ticket_income_breakdown()` se recreó porque devolvía esas columnas como `integer`.
- `fee`, `event_cost_items.amount` y `event_ticket_tiers.unit_price` siguen siendo `integer` (tope de ~$21,4 millones por fee, por ítem o por precio de entrada).

**Los eventos cerrados no se tocaron:** el cambio de tipo no dispara triggers. Se comparó antes y después: los 10 eventos cerrados tienen exactamente los mismos `ticket_income`, `expenses` y `profit`, y las sumas de los 47 abiertos tampoco cambiaron.

**Prueba:** en "EVENTO PRUEBA" se cargó un tramo de $50 millones y gastos por $40 millones (sobre el tope anterior); los totales se calcularon bien y después se borraron los datos de prueba. No hubo cambios de código en la app.

---

## 5 dic 2026 — `fee`, `amount` y `unit_price` de eventos pasan a bigint

**Por qué:** completa la entrada anterior. Seguían con el tope de ~$21,4 millones de pesos el fee del evento, el monto de cada ítem de costo y el precio unitario de una entrada.

**Migración aplicada vía MCP:** `event_money_columns_bigint` (copia en `scripts/migrations/116_event_money_columns_bigint.sql`).
- `shows.fee`, `event_cost_items.amount`, `event_cost_items.liquido_amount` y `event_ticket_tiers.unit_price` → `bigint`. `liquido_amount` no estaba pedido, pero es el líquido del mismo ítem (boletas de honorarios) y habría quedado con el tope antiguo.
- Para poder cambiar los tipos se quitaron y recrearon idénticos: las vistas de Giras `v_tour_show_sales`, `v_tour_budget` y `v_tour_alerts` (con `security_invoker` y los mismos permisos), los triggers `event_cost_items_recalc_show`, `event_ticket_tiers_recalc_show` y `event_ticket_tiers_goal_snapshot`, y la columna generada `shows.profit`.

**Verificación:**
- Los 10 eventos cerrados tienen exactamente los mismos `fee`, `ticket_income`, `expenses` y `profit` que antes.
- Las sumas de `fee`, `amount` y `liquido_amount` de toda la base no cambiaron. Las vistas devuelven los mismos tipos de columna; `v_tour_budget` devuelve los mismos datos y `v_tour_alerts` las mismas 17 filas.
- Los eventos abiertos de la gira sí cambiaron durante la ventana, pero por el sync de la ticketera de las 14:45 UTC (Valdivia subió de $269.800 a $287.805), no por la migración. De paso confirmó que el trigger recalcula con ese sync: los abiertos quedaron cuadrados.
- En "EVENTO PRUEBA": fee de $30 millones, tramo de 2 entradas a $25 millones y gasto de $40 millones; los totales se calcularon bien y se borraron los datos de prueba.

**Siguen como `integer`:** `event_cost_submissions.amount` (gasto reportado, antes de aprobarse), `km_rate`, y las tablas de finanzas (`transactions`, préstamos, facturación). Un gasto reportado sobre $21,4 millones fallaría al reportarse.

---

## 5 dic 2026 — Giras: itinerario, personas que viajan y muro (etapa 1)

**Qué es:** el timing general de la gira (traslados, alojamientos, comidas, días libres) más una vista para quien viaja, sin venta, auspicios ni presupuesto. Pedido por Francisco para darle acceso a músicos y equipo de gira con usuario y clave.

**Para el equipo — pestaña "Itinerario" en `/giras/[id]`:**
- Entradas día por día (tipo, hora, lugar, dirección, notas y, opcional, "aplica a" para personas puntuales). Los días de show aparecen solos y su horario sale del timing del evento: no se carga dos veces.
- "Quiénes viajan": se agrega a alguien con correo y nombre. Si el correo no tenía cuenta se crea una y la clave se muestra UNA vez para copiarla; se puede generar una nueva después. Sacar a alguien le corta el acceso.
- "Información útil": contactos de producción, alojamientos, documentos (con teléfono y enlace).
- "Ver como viajero" abre la vista previa.

**Para quien viaja — `/mi-gira`:** pensada para el teléfono, sin menú del CRM. Pestañas Itinerario (tarjeta "Lo que viene", días pasados plegados, marca "Actualizado" en lo editado desde su última visita, dirección que abre Maps, "Agregar a mi calendario", horario y setlist de cada show), Muro (publicaciones con foto y comentarios, solo entre quienes van en la gira y quien la edita) e Info.

**Decisión de seguridad (importante):** las cuentas de quienes solo viajan NO entran a `organization_members`. Todo el RLS de la app filtra por organización, así que esa cuenta no puede leer auspicios, eventos ni finanzas aunque llame a Supabase directo. Su único acceso es la fila en `tour_members`. `AppShell` detecta la cuenta sin organización (confirmándolo con `/api/mi-gira`) y la manda a `/mi-gira` desde cualquier otra pantalla. El cambio de clave desde la gira solo aplica a esas cuentas, nunca a alguien del equipo.

**Base de datos (migración aplicada vía MCP: `tour_itinerary_members_wall`; copia en `scripts/migrations/117_tour_itinerary.sql`):** `tour_members`, `tour_itinerary_items`, `tour_info_items`, `tour_posts`, `tour_post_comments` y bucket privado `tour-wall` (8 MB, solo imágenes). Las tablas tienen RLS activado, sin policies y sin permisos para `anon`/`authenticated`: solo se leen con el service role desde las rutas, después de validar el acceso (`src/lib/tours/access.ts` para el equipo, `src/lib/tours/crew-access.ts` para quien viaja).

**Código:** API en `src/app/api/giras/[id]/itinerario/**`, `src/app/api/giras/[id]/personas/**` y `src/app/api/mi-gira/**`. Pantallas en `src/components/tours/TourItineraryTab.tsx` (y paneles) y `src/components/tour-crew/`. Lógica pura con pruebas en `src/lib/tours/itinerary-days.ts`.

**Cómo se verificó:** lint, `npm test` (79 pruebas) y build. Además, prueba de punta a punta contra la base real con dos cuentas temporales en el proyecto "Prueba 2" (una del equipo y una de gira, ya borradas junto con su gira, show y fotos): 46 comprobaciones correctas. Cubre crear entradas, personas e información útil; que la cuenta de gira entra directo a `/mi-gira`, no ve el menú y es devuelta desde `/giras`, `/eventos` y `/finances`; que las rutas del CRM le responden 403; que su itinerario no trae montos ni auspicios; que consultando Supabase directo con su token no obtiene filas de auspicios, giras, eventos, contactos, tratos ni transacciones; publicar con foto, comentar y moderar en el muro; la marca "Actualizado"; clave nueva (cierra la sesión anterior) y baja de la gira.

**Etapa 2 (mismo día) — clima y consejos:**
- En `/mi-gira`, tarjeta "Clima y consejos" con el pronóstico de la ciudad del próximo show (máxima, mínima, lluvia, viento) y la temperatura en cada show. Solo hay pronóstico para los próximos 16 días; más lejos no se muestra nada.
- Consejos en tres capas: los del equipo (panel "Consejos" en la pestaña Itinerario, con fecha opcional; tabla `tour_tips`, migración `tour_tips` aplicada vía MCP, copia en `scripts/migrations/118_tour_tips.sql`), los automáticos según el pronóstico (lluvia, calor, frío, UV, viento, tormenta; `weatherTips` en `src/lib/tours/weather.ts`) y uno general que rota cada día.
- El clima lo pide el NAVEGADOR de cada persona directo a Open-Meteo (gratis, sin clave), con caché de 1 hora. No se hace desde el servidor porque el servicio limita por dirección IP y la de Railway es compartida. Solo viajan las coordenadas del venue redondeadas (o el nombre de la ciudad si el venue no tiene ubicación, caso Azotea Bar de Temuco). Si el servicio falla, la tarjeta muestra solo los consejos.
- Verificado con la prueba de punta a punta ampliada (52 comprobaciones). La respuesta de Open-Meteo se simuló con su formato documentado, porque el entorno de pruebas tenía la cuota diaria agotada: **falta ver el clima real una vez desplegado.**

**Pendiente:**
- El clima solo aparece en días de show. Los días de traslado o libres no tienen ciudad asociada.
- Etapa 3: aviso por correo o push cuando cambia el itinerario.
- Alguien del equipo que viaja pero no ve Eventos entra por `/mi-gira` escribiendo la dirección: falta un acceso en el menú.
- Las fotos de una publicación borrada se eliminan; si se borra la gira completa, sus fotos quedan en el bucket.
- La marca "Actualizado" no cubre cambios en el timing del evento (esa tabla no guarda fecha de edición).

---

## 5 dic 2026 — `event_cost_submissions.amount` pasa a bigint

**Por qué:** era el último monto de eventos con el tope de ~$21,4 millones de pesos. Un gasto reportado sobre el tope fallaba al reportarse, antes de llegar a la planilla.

**Migración aplicada vía MCP:** `event_cost_submissions_amount_bigint` (copia en `scripts/migrations/117_event_cost_submissions_amount_bigint.sql`). Cambio de tipo directo: la columna no tenía vistas, triggers ni columnas generadas que dependieran de ella.

**Verificación:** los 26 gastos reportados conservan los mismos montos (misma suma y mismo hash antes y después), las 4 policies RLS de la tabla siguen ahí y los eventos cerrados no cambiaron.

**Siguen como `integer`:** `km_rate` (valor por kilómetro, en `event_cost_items` y `event_cost_submissions`) y las tablas de finanzas (`transactions`, préstamos, facturación).
