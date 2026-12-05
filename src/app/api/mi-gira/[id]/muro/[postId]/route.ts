import { NextRequest, NextResponse } from "next/server";
import { requireTourViewer } from "@/lib/tours/crew-access";
import { TOUR_WALL_BUCKET, isUuid } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string; postId: string }> };

// DELETE -- borra una publicacion (y su foto). Solo quien la escribio o
// quien edita la gira.
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { id, postId } = await params;
  const { viewer, error } = await requireTourViewer(id);
  if (error) return error;
  if (!isUuid(postId)) return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });

  const { data: post } = await viewer.admin
    .from("tour_posts")
    .select("id, author_id, image_path")
    .eq("id", postId)
    .eq("tour_id", id)
    .maybeSingle();
  if (!post) return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });
  if (!viewer.canEdit && post.author_id !== viewer.userId) {
    return NextResponse.json({ error: "Solo puedes borrar tus publicaciones" }, { status: 403 });
  }

  const { error: dbError } = await viewer.admin.from("tour_posts").delete().eq("id", postId);
  if (dbError) return dbErrorResponse("mi-gira/muro:DELETE", dbError);
  if (post.image_path) await viewer.admin.storage.from(TOUR_WALL_BUCKET).remove([post.image_path]);
  return NextResponse.json({ ok: true });
}
