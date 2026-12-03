// ─── Estado del cierre de caja para el listado de Eventos ───────────────────
// Calcula en lote, para muchos eventos a la vez, lo mismo que la pantalla de
// firma calcula de a uno: si la caja se cerró y si ya firmaron todos (los
// requeridos del equipo y los firmantes externos vigentes). Misma regla que
// `completo` en closing-acta.ts.

import { getEligibleSigners } from "@/lib/event-signatures";
import type { ClosingStatus } from "@/types/shows";

interface ShowRow {
  id: string;
  project_id: string | null;
  status: string | null;
  financials_untracked: boolean | null;
  cost_sheet_closed_at: string | null;
  required_signer_ids: string[] | null;
}

/** Devuelve el estado de cierre por id de evento. Los eventos que no
 * aparecen en el mapa no llevan etiqueta: no realizados, o marcados "Sin
 * información" de finanzas (no hay caja que cerrar). */
export async function getClosingStatusForShows(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  rows: ShowRow[]
): Promise<Map<string, ClosingStatus>> {
  const result = new Map<string, ClosingStatus>();

  const aplica = rows.filter((r) => r.status === "realizado" && !r.financials_untracked);
  const cerrados: ShowRow[] = [];
  for (const r of aplica) {
    if (r.cost_sheet_closed_at && r.project_id) cerrados.push(r);
    else result.set(r.id, { state: "pendiente", signed: 0, total: 0 });
  }
  if (cerrados.length === 0) return result;

  const showIds = cerrados.map((r) => r.id);
  const projectIds = Array.from(new Set(cerrados.map((r) => r.project_id as string)));

  // Los firmantes que califican dependen del proyecto, no del evento: se
  // calculan una vez por proyecto.
  const [eligibleEntries, sigRes, extRes] = await Promise.all([
    Promise.all(
      projectIds.map(async (pid) => {
        const eligible = await getEligibleSigners(supabase, pid);
        return [pid, eligible.map((e) => e.userId)] as const;
      })
    ),
    supabase.from("event_closing_signatures").select("show_id, user_id").in("show_id", showIds),
    supabase
      .from("event_external_signers")
      .select("show_id, signed_at, revoked_at, invalidated_at, expires_at")
      .in("show_id", showIds),
  ]);

  const eligibleByProject = new Map<string, string[]>(eligibleEntries);

  const signedByShow = new Map<string, Set<string>>();
  for (const s of (sigRes.data ?? []) as { show_id: string; user_id: string }[]) {
    if (!signedByShow.has(s.show_id)) signedByShow.set(s.show_id, new Set());
    signedByShow.get(s.show_id)!.add(s.user_id);
  }

  // Un link anulado, vencido o invalidado por reapertura no cuenta como
  // firma pendiente -- no hay a quien esperar.
  const now = Date.now();
  const externosByShow = new Map<string, { total: number; signed: number }>();
  for (const e of (extRes.data ?? []) as {
    show_id: string;
    signed_at: string | null;
    revoked_at: string | null;
    invalidated_at: string | null;
    expires_at: string;
  }[]) {
    if (e.revoked_at || e.invalidated_at) continue;
    if (!e.signed_at && new Date(e.expires_at).getTime() < now) continue;
    const acc = externosByShow.get(e.show_id) ?? { total: 0, signed: 0 };
    acc.total += 1;
    if (e.signed_at) acc.signed += 1;
    externosByShow.set(e.show_id, acc);
  }

  for (const r of cerrados) {
    const eligible = eligibleByProject.get(r.project_id as string) ?? [];
    const chosen = r.required_signer_ids ?? [];
    const required = chosen.length === 0 ? eligible : eligible.filter((id) => chosen.includes(id));
    const signedIds = signedByShow.get(r.id) ?? new Set<string>();
    const requiredSigned = required.filter((id) => signedIds.has(id)).length;
    const ext = externosByShow.get(r.id) ?? { total: 0, signed: 0 };

    const total = required.length + ext.total;
    const signed = requiredSigned + ext.signed;
    const completo = required.length > 0 && signed === total;
    result.set(r.id, { state: completo ? "firmado" : "firmas", signed, total });
  }

  return result;
}
