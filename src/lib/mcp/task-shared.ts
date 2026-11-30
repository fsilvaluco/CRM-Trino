import type { McpContext } from "@/lib/mcp/auth";

// Piezas que comparten las herramientas del servidor MCP: el error que se le
// devuelve a Claude, la consulta base de una tarea y su resumen.

export const OPEN_STATUSES = ["sin_empezar", "en_curso", "revisar"];

const STATUS_LABELS: Record<string, string> = {
  sin_empezar: "Sin empezar",
  en_curso: "En curso",
  revisar: "Revisar",
  listo: "Listo",
  descartado: "Descartado",
};
const PRIORITY_LABELS: Record<string, string> = { low: "Baja", medium: "Media", high: "Alta" };

/** Error esperable de una herramienta: su mensaje se le muestra a Claude. */
export class ToolError extends Error {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;

export function taskUrl(ctx: McpContext, taskId: string): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL || ctx.origin;
  return `${base.replace(/\/+$/, "")}/tasks?taskId=${taskId}`;
}

function assigneeNames(row: Row): string[] {
  return (row.task_assignees ?? [])
    .map((a: Row) => a.profiles?.full_name || a.profiles?.email)
    .filter(Boolean);
}

export function summarizeTask(ctx: McpContext, row: Row, descriptionLimit: number | null) {
  const open = OPEN_STATUSES.includes(row.status);
  const description: string | null = row.description ?? null;
  return {
    id: row.id,
    titulo: row.title,
    estado: row.status,
    estado_etiqueta: STATUS_LABELS[row.status] ?? row.status,
    prioridad: PRIORITY_LABELS[row.priority] ?? row.priority,
    vence: row.due_date ?? null,
    atrasada: Boolean(open && row.due_date && new Date(row.due_date).getTime() < Date.now()),
    proyecto: row.artist_project?.name ?? row.projects?.name ?? null,
    subproyecto: row.subprojects?.name ?? null,
    descripcion:
      description && descriptionLimit !== null && description.length > descriptionLimit
        ? `${description.slice(0, descriptionLimit)}…`
        : description,
    responsables: assigneeNames(row),
    link_referencia: row.reference_url ?? null,
    url: taskUrl(ctx, row.id),
  };
}

export const TASK_SELECT = `
  id, title, description, status, priority, due_date, completed_at, project_id,
  artist_project_id, reference_url, updated_at,
  projects!tasks_project_id_fkey ( name ),
  artist_project:projects!tasks_artist_project_id_fkey ( name ),
  subprojects ( name ),
  task_assignees!task_assignees_task_id_fkey (
    user_id,
    profiles!task_assignees_user_id_fkey ( full_name, email )
  )
`;
