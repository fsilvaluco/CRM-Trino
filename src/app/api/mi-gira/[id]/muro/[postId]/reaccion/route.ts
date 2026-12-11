import { NextRequest, NextResponse } from "next/server";
import { requireTourViewer } from "@/lib/tours/crew-access";
import { isUuid } from "@/lib/tours/itinerary";
import { isReactionKind } from "@/lib/tours/reactions";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string; postId: string }> };

// PUT { kind } -- deja la reaccion de la persona en una publicacion del muro.
// Cada persona tiene una sola por publicacion: un tipo nuevo reemplaza al
// anterior y `kind: null` la quita.
export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id, postId } = await params;
  const { viewer, error } = await requireTourViewer(id);
  if (error) return error;
  if (!viewer.canUseWall) return NextResponse.json({ error: "El muro es solo para quienes van en la gira" }, { status: 403 });
  if (!isUuid(postId)) return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const kind = body.kind ?? null;
  if (kind !== null && !isReactionKind(kind)) return NextResponse.json({ error: "La reacción no es válida" }, { status: 400 });

  const { data: post } = await viewer.admin.from("tour_posts").select("id").eq("id", postId).eq("tour_id", id).maybeSingle();
  if (!post) return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });

  const table = viewer.admin.from("tour_post_reactions");
  const { error: dbError } = kind
    ? await table.upsert({ post_id: postId, user_id: viewer.userId, kind }, { onConflict: "post_id,user_id" })
    : await table.delete().eq("post_id", postId).eq("user_id", viewer.userId);
  if (dbError) return dbErrorResponse("mi-gira/muro/reaccion:PUT", dbError);
  return NextResponse.json({ ok: true });
}
