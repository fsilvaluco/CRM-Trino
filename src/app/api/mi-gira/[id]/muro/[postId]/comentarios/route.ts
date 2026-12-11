import { NextRequest, NextResponse } from "next/server";
import { requireTourViewer } from "@/lib/tours/crew-access";
import { isUuid } from "@/lib/tours/itinerary";
import { notifyMentions } from "@/lib/tours/mention-notify";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string; postId: string }> };

// POST { body } -- comentar una publicacion del muro. A quien se menciona
// con "@Nombre" le llega un aviso.
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id, postId } = await params;
  const { viewer, error } = await requireTourViewer(id);
  if (error) return error;
  if (!viewer.canUseWall) return NextResponse.json({ error: "El muro es solo para quienes van en la gira" }, { status: 403 });
  if (!isUuid(postId)) return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const text = typeof body.body === "string" ? body.body.trim().slice(0, 1000) : "";
  if (!text) return NextResponse.json({ error: "El comentario está vacío" }, { status: 400 });

  const { data: post } = await viewer.admin.from("tour_posts").select("id").eq("id", postId).eq("tour_id", id).maybeSingle();
  if (!post) return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });

  const { error: dbError } = await viewer.admin
    .from("tour_post_comments")
    .insert({ post_id: postId, author_id: viewer.userId, body: text });
  if (dbError) return dbErrorResponse("mi-gira/muro/comentarios:POST", dbError);
  await notifyMentions({ admin: viewer.admin, tourId: id, tourName: viewer.tour.name, authorId: viewer.userId, authorName: viewer.userName, text, origin: request.nextUrl.origin });
  return NextResponse.json({ ok: true }, { status: 201 });
}

// DELETE ?commentId= -- borra un comentario. Solo quien lo escribio o quien edita la gira.
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id, postId } = await params;
  const { viewer, error } = await requireTourViewer(id);
  if (error) return error;
  const commentId = request.nextUrl.searchParams.get("commentId");
  if (!isUuid(postId) || !isUuid(commentId)) return NextResponse.json({ error: "Comentario no encontrado" }, { status: 404 });

  const { data: comment } = await viewer.admin
    .from("tour_post_comments")
    .select("id, author_id, tour_posts!inner(tour_id)")
    .eq("id", commentId)
    .eq("post_id", postId)
    .eq("tour_posts.tour_id", id)
    .maybeSingle();
  if (!comment) return NextResponse.json({ error: "Comentario no encontrado" }, { status: 404 });
  if (!viewer.canEdit && comment.author_id !== viewer.userId) {
    return NextResponse.json({ error: "Solo puedes borrar tus comentarios" }, { status: 403 });
  }

  const { error: dbError } = await viewer.admin.from("tour_post_comments").delete().eq("id", commentId);
  if (dbError) return dbErrorResponse("mi-gira/muro/comentarios:DELETE", dbError);
  return NextResponse.json({ ok: true });
}
