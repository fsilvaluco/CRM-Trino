import { z } from "zod";
import type { McpContext } from "@/lib/mcp/auth";
import { getProjectPermissionsForMany, canEditModule } from "@/lib/project-roles";
import { logActivity } from "@/lib/activity-logs";
import { sendPushToUsers } from "@/lib/push";
import { TASK_SELECT, ToolError, summarizeTask, taskUrl, type Row } from "@/lib/mcp/task-shared";

// Herramienta crear_tarea. Al crear SI se puede elegir a quien queda
// asignada la tarea (entre los integrantes del proyecto); cambiar los
// responsables despues (reasignar) no existe en el MCP, se hace en la web.

const PRIORITY_VALUES = { baja: "low", media: "medium", alta: "high" } as const;

/** Palabras con las que quien crea la tarea se nombra a si mismo. */
const SELF_WORDS = ["yo", "mi", "a mi", "me"];

export const crearTareaInput = z.object({
  titulo: z.string().trim().min(1).max(300).describe("Titulo de la tarea"),
  proyecto: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Nombre del proyecto o artista donde va la tarea. Se puede omitir solo si la persona tiene un unico proyecto."),
  responsables: z
    .array(z.string().trim().min(1))
    .max(10)
    .optional()
    .describe(
      "Nombres de las personas del proyecto a quienes se asigna la tarea. Usa \"yo\" para la persona conectada. Si se omite, la tarea queda asignada solo a la persona conectada."
    ),
  descripcion: z.string().trim().max(5000).optional().describe("Detalle de la tarea"),
  prioridad: z.enum(["baja", "media", "alta"]).default("media").describe("Prioridad (por defecto media)"),
  vence: z.iso.date().optional().describe("Fecha de vencimiento en formato AAAA-MM-DD"),
});

/** Minusculas y sin tildes, para comparar nombres como los escribe la gente. */
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Resuelve el proyecto de una tarea nueva entre los proyectos donde la
 * persona puede crear tareas (misma regla que POST /api/tasks: proyecto
 * accesible + `puede_editar` en Tareas). La tarea siempre lleva proyecto:
 * sin el no se le puede asignar responsable.
 */
async function resolveProject(ctx: McpContext, name: string | undefined): Promise<Row> {
  if (ctx.allowedProjectIds.length === 0) {
    throw new ToolError("No tienes proyectos asignados en Artist Pro.");
  }
  const { data, error } = await ctx.supabase
    .from("projects")
    .select("id, name, parent_project_id")
    .in("id", ctx.allowedProjectIds)
    .order("name");
  if (error) throw new ToolError(`No se pudieron leer los proyectos: ${error.message}`);

  const projects: Row[] = data ?? [];
  const perms = await getProjectPermissionsForMany(ctx.supabase, ctx.user.id, projects.map((p) => p.id));
  const editable = projects.filter((p) => canEditModule(perms.get(p.id) ?? null, "tareas"));
  if (editable.length === 0) {
    throw new ToolError("Tu rol no puede crear tareas en ninguno de tus proyectos.");
  }
  const options = `Proyectos disponibles: ${editable.map((p) => p.name).join(", ")}.`;

  if (!name) {
    if (editable.length === 1) return editable[0];
    throw new ToolError(`Indica en que proyecto va la tarea. ${options}`);
  }
  const needle = normalize(name);
  const exact = editable.filter((p) => normalize(String(p.name)) === needle);
  const matches = exact.length > 0 ? exact : editable.filter((p) => normalize(String(p.name)).includes(needle));
  if (matches.length === 1) return matches[0];
  throw new ToolError(
    matches.length === 0
      ? `No hay un proyecto llamado "${name}" donde puedas crear tareas. ${options}`
      : `"${name}" coincide con varios proyectos (${matches.map((p) => p.name).join(", ")}). Indica cual.`
  );
}

interface Person {
  id: string;
  name: string;
}

/**
 * Convierte los nombres pedidos en usuarios. Solo se puede asignar a
 * integrantes del proyecto (o de su proyecto madre, que tambien lo ven), el
 * mismo universo que ofrece el selector de responsables de la web.
 */
async function resolveAssignees(ctx: McpContext, project: Row, names: string[] | undefined): Promise<Person[]> {
  const self: Person = { id: ctx.user.id, name: "tu" };
  if (!names || names.length === 0) return [self];

  const projectIds = [project.id, project.parent_project_id].filter(Boolean);
  const { data: members, error } = await ctx.supabase
    .from("project_members")
    .select("user_id")
    .in("project_id", projectIds);
  if (error) throw new ToolError(`No se pudo leer el equipo del proyecto: ${error.message}`);

  const memberIds = [...new Set((members ?? []).map((m: Row) => m.user_id as string))];
  const { data: profiles } = memberIds.length
    ? await ctx.supabase.from("profiles").select("id, full_name, email").in("id", memberIds)
    : { data: [] };
  const team: Person[] = (profiles ?? []).map((p: Row) => ({ id: p.id, name: p.full_name || p.email || "Sin nombre" }));
  const teamList = `Integrantes de ${project.name}: ${team.map((p) => p.name).join(", ") || "ninguno"}.`;

  const chosen = new Map<string, Person>();
  for (const raw of names) {
    const needle = normalize(raw);
    if (SELF_WORDS.includes(needle)) {
      chosen.set(self.id, self);
      continue;
    }
    const exact = team.filter((p) => normalize(p.name) === needle);
    const matches = exact.length > 0 ? exact : team.filter((p) => normalize(p.name).includes(needle));
    if (matches.length === 0) {
      throw new ToolError(`"${raw}" no es integrante del proyecto ${project.name}. ${teamList}`);
    }
    if (matches.length > 1) {
      throw new ToolError(`"${raw}" coincide con varias personas (${matches.map((p) => p.name).join(", ")}). Indica cual.`);
    }
    chosen.set(matches[0].id, matches[0]);
  }
  return [...chosen.values()];
}

export async function crearTarea(ctx: McpContext, input: z.infer<typeof crearTareaInput>) {
  const project = await resolveProject(ctx, input.proyecto);
  // Se resuelve ANTES de crear: si un nombre no calza, no queda una tarea a medias.
  const assignees = await resolveAssignees(ctx, project, input.responsables);

  const { data: created, error } = await ctx.supabase
    .from("tasks")
    .insert({
      title: input.titulo,
      description: input.descripcion || null,
      status: "sin_empezar",
      priority: PRIORITY_VALUES[input.prioridad],
      due_date: input.vence ? new Date(`${input.vence}T00:00:00Z`).toISOString() : null,
      project_id: project.id,
      completed_at: null,
      organization_id: ctx.orgId,
      created_by: ctx.user.id,
    })
    .select("id, title")
    .single();
  if (error) throw new ToolError(`No se pudo crear la tarea: ${error.message}`);

  await logActivity({
    supabase: ctx.supabase,
    userId: ctx.user.id,
    userEmail: ctx.user.email,
    action: "create",
    entityType: "task",
    entityId: created.id,
    entityName: created.title,
    projectId: project.id,
  });

  const { error: assignError } = await ctx.supabase
    .from("task_assignees")
    .insert(assignees.map((p) => ({ task_id: created.id, user_id: p.id, assigned_by: ctx.user.id })));
  if (assignError) {
    throw new ToolError(
      `La tarea se creo, pero no se pudieron guardar sus responsables (${assignError.message}). Revisala en ${taskUrl(ctx, created.id)}`
    );
  }

  // Igual que la web: aviso a los responsables, salvo a quien creo la tarea.
  const notifyIds = assignees.map((p) => p.id).filter((id) => id !== ctx.user.id);
  if (notifyIds.length > 0) {
    void sendPushToUsers(notifyIds, {
      title: "Nueva tarea asignada",
      body: created.title,
      url: taskUrl(ctx, created.id),
    });
  }

  const { data: task } = await ctx.supabase.from("tasks").select(TASK_SELECT).eq("id", created.id).maybeSingle();
  return task
    ? summarizeTask(ctx, task, 300)
    : { id: created.id, titulo: created.title, proyecto: project.name, url: taskUrl(ctx, created.id) };
}
