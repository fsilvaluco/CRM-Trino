"use client";

import { useState } from "react";
import { Frown, Heart, Laugh, Sparkles, ThumbsUp, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { apiJson } from "@/components/tours/itinerary-labels";
import { REACTION_KINDS, REACTION_LABEL, type PostReactions, type ReactionKind } from "@/lib/tours/reactions";

const ICON: Record<ReactionKind, LucideIcon> = {
  me_gusta: ThumbsUp,
  me_encanta: Heart,
  me_divierte: Laugh,
  me_asombra: Sparkles,
  me_entristece: Frown,
};

// Color de la reaccion elegida por la persona; las demas quedan en gris.
const ACTIVE: Record<ReactionKind, string> = {
  me_gusta: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  me_encanta: "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400",
  me_divierte: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  me_asombra: "border-violet-500/40 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  me_entristece: "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400",
};

/** Fila de reacciones de una publicacion: tocar una la deja, tocar la propia la quita. */
export function CrewReactions({ url, reactions, onChanged }: { url: string; reactions: PostReactions; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);

  async function react(kind: ReactionKind) {
    if (busy) return;
    setBusy(true);
    try {
      await apiJson(url, "PUT", { kind: reactions.mine === kind ? null : kind });
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reacciones">
      {REACTION_KINDS.map((kind) => {
        const Icon = ICON[kind];
        const info = reactions.summary.find((s) => s.kind === kind);
        const mine = reactions.mine === kind;
        return (
          <button
            key={kind}
            type="button"
            onClick={() => react(kind)}
            disabled={busy}
            aria-pressed={mine}
            aria-label={info ? `${REACTION_LABEL[kind]}: ${info.count}` : REACTION_LABEL[kind]}
            title={info ? `${REACTION_LABEL[kind]}: ${info.names.join(", ")}` : REACTION_LABEL[kind]}
            className={`inline-flex h-8 min-w-8 cursor-pointer items-center justify-center gap-1 rounded-full border px-2 text-xs font-medium transition-colors disabled:opacity-60 ${
              mine ? ACTIVE[kind] : "text-muted-foreground hover:bg-muted"
            }`}
          >
            <Icon className="h-4 w-4" />
            {info && <span className="tabular-nums">{info.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
