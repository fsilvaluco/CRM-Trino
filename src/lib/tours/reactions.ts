// Reacciones del muro de la gira. Una por persona y publicacion.
export const REACTION_KINDS = ["me_gusta", "me_encanta", "me_divierte", "me_asombra", "me_entristece"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const REACTION_LABEL: Record<ReactionKind, string> = {
  me_gusta: "Me gusta",
  me_encanta: "Me encanta",
  me_divierte: "Me divierte",
  me_asombra: "Me asombra",
  me_entristece: "Me entristece",
};

export function isReactionKind(value: unknown): value is ReactionKind {
  return typeof value === "string" && (REACTION_KINDS as readonly string[]).includes(value);
}

export interface ReactionSummary {
  kind: ReactionKind;
  count: number;
  /** Quienes reaccionaron asi, para mostrarlos al pasar por encima. */
  names: string[];
}

export interface PostReactions {
  mine: ReactionKind | null;
  summary: ReactionSummary[];
}

/** Agrupa las filas de una publicacion, en el orden fijo de REACTION_KINDS y sin tipos en cero. */
export function summarizeReactions(
  rows: { user_id: string; kind: string }[],
  viewerId: string,
  nameOf: (userId: string) => string
): PostReactions {
  const valid = rows.filter((r): r is { user_id: string; kind: ReactionKind } => isReactionKind(r.kind));
  return {
    mine: valid.find((r) => r.user_id === viewerId)?.kind ?? null,
    summary: REACTION_KINDS.map((kind) => {
      const of = valid.filter((r) => r.kind === kind);
      return { kind, count: of.length, names: of.map((r) => nameOf(r.user_id)) };
    }).filter((s) => s.count > 0),
  };
}
