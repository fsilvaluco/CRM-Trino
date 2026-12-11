# CLAUDE.md — Artist Pro

> Este es un CRM completo y local que se personaliza a cada negocio.
> Cuando un usuario abre este proyecto con Claude Code, tu trabajo es ayudarle a configurarlo,
> usarlo, y expandirlo segun sus necesidades. Todo corre en su maquina — sin servicios externos.

## Inicio rapido para el usuario

Si es la primera vez que el usuario abre el proyecto, guialo con estos pasos:

1. `npm install` — Instalar dependencias
2. `npm run init:seed` — Inicializar base de datos con datos demo
3. `npm run dev` — Iniciar servidor en http://localhost:3000
4. Ejecutar `/setup` para personalizar el CRM a su negocio

## Comandos

```bash
npm run dev          # Servidor de desarrollo (http://localhost:3000)
npm run build        # Build de produccion
npm start            # Servidor de produccion
npm run local        # Build + init + start (despliegue local en un comando)
npm run init         # Inicializar base de datos
npm run init:seed    # Inicializar + datos demo
npm run seed         # Solo datos demo
npm run lint         # ESLint
npm run mcp          # Iniciar servidor MCP (para Claude Desktop/Web)
```

## Comandos interactivos disponibles

| Comando | Que hace |
|---------|----------|
| `/setup` | Personalizar CRM: pipeline, fuentes de leads, industria, idioma, tema |
| `/add-lead` | Agregar un lead conversacionalmente — describe al prospecto y se crea automaticamente |
| `/analyze-pipeline` | Analisis completo del pipeline con recomendaciones accionables |
| `/daily-briefing` | Resumen ejecutivo del dia: follow-ups, deals calientes, prioridades |
| `/import-contacts` | Importar contactos desde un archivo CSV |
| `/customize` | Cambiar configuracion sin reiniciar todo |
| `/connect` | Conectar CRM con Gmail, Calendar, Sheets, WhatsApp via MCP |
| `/digest` | Enviar resumen diario por email (requiere Resend) |

## Arquitectura

**Stack**: Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS v4 · shadcn/ui · Supabase (Postgres + Auth) · @dnd-kit (kanban)

**Desplegado en Railway, con Supabase como base de datos (Postgres) y autenticacion.** El proyecto se origino desde un template que corria SQLite local (`src/db/schema.ts` con Drizzle todavia existe para ese modo), pero esta instancia (CRM-Trino) ya no es 100% local: usa Supabase para datos multi-tenant (organizaciones, proyectos, RLS) y esta publicada en `https://crm-trino-production.up.railway.app`.

**Alias**: `@/*` → `./src/*`

### Directorios clave

- `src/app/` — Paginas y API routes (App Router)
- `src/components/` — Componentes React organizados por feature
- `src/db/` — Schema Drizzle, cliente DB, seeder
- `src/lib/` — Utilidades: claude.ts (AI), scoring.ts, constants.ts
- `src/types/` — TypeScript types para entidades CRM
- `.claude/commands/` — Comandos interactivos (los de la tabla arriba)
- `mcp/` — Servidor MCP para integracion con Claude Desktop/Web
- `scripts/` — Scripts de inicializacion y utilidades

### Modelo de datos

- **Contacts**: Leads con temperatura (frio/tibio/caliente), score, fuente, historial
- **Deals**: Oportunidades de venta con valor (en centavos), etapa, probabilidad
- **Activities**: Interacciones (llamada/email/reunion/nota/follow-up) con fechas
- **Pipeline Stages**: Etapas configurables del pipeline de ventas
- **CRM Settings**: Configuracion key-value

### API Routes

| Endpoint | Metodos | Descripcion |
|----------|---------|-------------|
| `/api/contacts` | GET, POST | Listar (con busqueda/filtro) y crear contactos |
| `/api/contacts/[id]` | GET, PUT, DELETE | CRUD individual de contacto |
| `/api/deals` | GET, POST | Listar y crear deals |
| `/api/deals/[id]` | GET, PUT, DELETE | CRUD individual de deal |
| `/api/activities` | GET, POST | Listar y registrar actividades |
| `/api/activities/[id]` | PUT, DELETE | Completar o eliminar actividad |
| `/api/pipeline` | GET, PUT | Pipeline completo; mover deals entre etapas |
| `/api/classify` | POST | Clasificar lead (IA o reglas) |
| `/api/followups` | GET | Follow-ups pendientes (vencidos, hoy, proximos) |
| `/api/import` | POST | Importacion masiva de contactos |
| `/api/webhook` | POST | Recibir leads de formularios externos (Typeform, Tally, etc.) |
| `/api/export` | GET | Exportar contactos o deals como CSV (?type=contacts o deals) |
| `/api/digest` | POST | Enviar resumen diario por email (requiere RESEND_API_KEY) |
| `/api/preescuchas` | GET, POST | Preescuchas del proyecto: enlace privado para oir un lanzamiento antes de que salga (max. 30 dias, solo MP3) |
| `/api/preescuchas/[id]` | PUT, DELETE | Editar o eliminar una preescucha (borra sus archivos) |
| `/api/cron/purge-preescuchas` | POST | Cron diario: borra los archivos de las preescuchas vencidas |
| `/api/giras/[id]/itinerario` | GET, POST | Itinerario de la gira para el equipo: entradas, personas que viajan e informacion util (`[itemId]` e `info/[infoId]`: PATCH, DELETE) |
| `/api/giras/[id]/personas` | POST | Sumar una persona a la gira; crea su cuenta de solo gira y devuelve la clave una vez (`[memberId]`: PATCH, DELETE; `[memberId]/clave`: POST) |
| `/api/giras/[id]/itinerario/avisar` | POST | Avisa a quienes viajan que cambio el itinerario: correo y notificacion al telefono, con mensaje opcional. Lo dispara el equipo, no cada guardado |
| `/api/giras/[id]/itinerario/consejos` | POST | Consejo del equipo para quienes viajan, con dia opcional (`[tipId]`: DELETE) |
| `/api/mi-gira` | GET | Giras en las que viaja la persona conectada (vista del viajero, `/mi-gira`) |
| `/api/mi-gira/[id]` | GET | Itinerario, shows con timing y setlist, informacion util y personas. Sin montos, venta ni auspicios |
| `/api/mi-gira/[id]/muro` | GET, POST | Muro interno de la gira: publicaciones con foto y comentarios (`upload-url`, `[postId]`, `[postId]/comentarios`) y reacciones (`[postId]/reaccion`: PUT, una por persona entre cinco tipos). Mencionar con `@Nombre` avisa por correo y al telefono |
| `/api/acceso-gira/codigo` | POST | Publica. Manda un codigo de ingreso de 6 digitos al correo, solo si esta invitado a una gira (la respuesta no lo revela) |
| `/api/acceso-gira/verificar` | POST | Publica. Valida el codigo (10 min, 5 intentos, un solo uso) y devuelve el token con que el navegador abre la sesion |

## Configuracion del negocio

El archivo `crm-config.json` (raiz del proyecto) tiene la configuracion personalizada.
Se genera con `/setup` y se modifica con `/customize`.

El archivo en `public/crm-config.json` es la copia por defecto (template).

## Reglas de codigo

- **Idioma UI**: Espanol por defecto. Soporte bilingue con `const t = { en: {...}, es: {...} }`
- **Idioma de conversacion**: Responder siempre en espanol neutro (sin regionalismos), tanto en chat como en comentarios de codigo y mensajes de commit
- **Max ~300 lineas por componente**. Dividir si crece mas
- **No emojis como iconos** — usar Lucide React (SVG)
- **Valores monetarios**: Centavos (integer). Usar `formatCurrency()` para mostrar
- **Fechas**: `date-fns` para formateo. SQLite almacena como integer timestamps
- **Forms**: react-hook-form + zod
- **Drag & drop**: @dnd-kit (NO react-beautiful-dnd)
- **Estilos**: Tailwind CSS v4 (config via CSS, no tailwind.config.ts)
- **Cuentas de gira**: quien solo viaja en una gira tiene cuenta SIN organizacion (solo fila en `tour_members`) y solo ve `/mi-gira`. Nunca agregarla a `organization_members` ni devolverle datos fuera de `/api/mi-gira/**`. Las tablas `tour_members`, `tour_itinerary_items`, `tour_info_items`, `tour_posts`, `tour_post_comments` y `tour_post_reactions` no tienen policies: se leen con el service role despues de validar con `requireTourAccess` o `requireTourViewer`. Entran por `/acceso-gira` con un codigo que se manda a su correo (`src/lib/tours/login-code.ts`, tabla `tour_login_codes`); ese ingreso es solo para cuentas sin organizacion

## Modos de IA

1. **Terminal Mode** (default, sin API key): Toda la IA via tus comandos de Claude Code.
   El usuario describe lo que necesita, tu lees/escribes datos via `curl` a los API routes.

2. **API Mode** (opcional): Si el usuario pone `ANTHROPIC_API_KEY` en `.env.local`,
   la web tiene clasificacion automatica de leads inline.

3. **MCP Mode**: El equipo conecta Claude a Artist Pro con el servidor MCP remoto (`/api/mcp`),
   cada persona con su propia cuenta via OAuth. Ver "MCP remoto para el equipo" mas abajo.
   (`npm run mcp` / `mcp/crm-server.ts` es el servidor del template original: solo SQLite local,
   no toca Supabase.)

**Sin API key, el CRM funciona 100%.** La IA es un extra, no un requisito.

## Despliegue

### Local (desarrollo)
```bash
npm run dev
```

### Local (produccion)
```bash
npm run local  # build + init + start en puerto 3000
```

### Docker
```bash
docker compose up -d  # Corre en puerto 3000, datos persisten en ./data/
```

### MCP remoto para el equipo (Claude web, escritorio y celular)

Servidor MCP dentro de la misma app: `https://<dominio>/api/mcp`. Cada persona lo agrega en Claude
como conector personalizado y entra con SU cuenta de Artist Pro (OAuth 2.1 de Supabase Auth). Las
consultas corren con el token de esa persona, asi que aplican RLS y la matriz de permisos igual que
en la web.

- **Herramientas** (lista corta a proposito, `src/lib/mcp/tools.ts`, `create-task.ts`, `events.ts` y `event-closing.ts`): `mis_tareas`, `ver_tarea`,
  `crear_tarea` (en un proyecto donde la persona pueda editar Tareas; se asigna a quien la crea o a
  integrantes del proyecto, y los responsables no se cambian despues desde el MCP),
  `actualizar_estado` (solo tareas donde la persona es responsable), `comentar_tarea`, y tres de
  solo lectura para eventos (`src/lib/mcp/events.ts` y `event-closing.ts`): `eventos` (lista
  proximos/pasados, con filtros, incluido el estado del cierre de caja), `ver_evento` (timing, setlist,
  contactos, riders y venta de entradas; sin fee, costos ni reparto) y `cierre_caja` (fee, entradas,
  gastos, utilidad, reparto y firmas del cierre). Las dos primeras piden `puede_ver` en el modulo
  Eventos del proyecto; `cierre_caja` pide ademas `ve_ingresos` o `ve_costos` en Eventos, igual que
  la Planilla en la web. No hay herramientas para borrar, reasignar, cerrar/firmar cajas, el modulo
  Finanzas ni configuracion.
- **Codigo**: `src/app/api/mcp/route.ts` (endpoint), `src/lib/mcp/` (auth, protocolo, herramientas),
  `src/app/.well-known/` (descubrimiento OAuth), `src/app/oauth/consent/` (pantalla de autorizacion).
- **Config en Supabase** (Authentication > OAuth Server): activar el servidor OAuth 2.1, Authorization
  Path = `/oauth/consent`, permitir registro dinamico de clientes. El Site URL (Authentication > URL
  Configuration) debe ser el dominio de produccion, porque Supabase arma la pantalla de autorizacion
  como Site URL + Authorization Path.
- **Clientes permitidos**: la pantalla de autorizacion solo aprueba aplicaciones cuyo retorno sea
  `claude.ai`, `claude.com` o `localhost`. Para sumar otros: `MCP_OAUTH_ALLOWED_REDIRECT_HOSTS`.

### MCP local del template (SQLite, no usa Supabase)
Agregar a `~/.claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "artist-pro": {
      "command": "npx",
      "args": ["tsx", "/ruta/al/proyecto/mcp/crm-server.ts"]
    }
  }
}
```

## Variables de entorno

- `ANTHROPIC_API_KEY` — Opcional. Para IA en la interfaz web (clasificacion de leads)
- `RESEND_API_KEY` — Opcional. Para enviar digest diario por email (resend.com, gratis)
- `DIGEST_EMAIL` — Opcional. Email donde recibir el digest
- `DIGEST_FROM` — Opcional. Email remitente del digest (default: onboarding@resend.dev)
- `MCP_OAUTH_ALLOWED_REDIRECT_HOSTS` — Opcional. Dominios extra (separados por coma) que pueden pedir acceso OAuth al MCP remoto, ademas de claude.ai/claude.com/localhost
