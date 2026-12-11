import { NextRequest, NextResponse } from "next/server";
import { namesByUserId, requireTourViewer } from "@/lib/tours/crew-access";
import { TOUR_WALL_BUCKET, isWallImagePath } from "@/lib/tours/itinerary";
import { notifyMentions, wallPeople } from "@/lib/tours/mention-notify";
import { summarizeReactions } from "@/lib/tours/reactions";
import { dbErrorResponse } from "@/lib/api-errors";
import type { WallPost } from "@/types/tour-itinerary";

type Ctx = { params: Promise<{ id: string }> };

const PAGE_SIZE = 30;

// GET /api/mi-gira/[id]/muro?before=<iso> -- publicaciones del muro, de la
// mas nueva a la mas antigua, con sus comentarios y reacciones. Las fotos viajan como
// URL firmada de 1 hora (el bucket es privado).
export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { viewer, error } = await requireTourViewer(id);
  if (error) return error;
  if (!viewer.canUseWall) return NextResponse.json({ error: "El muro es solo para quienes van en la gira" }, { status: 403 });
  const { admin, userId, canEdit } = viewer;

  const before = request.nextUrl.searchParams.get("before");
  let query = admin.from("tour_posts").select("*").eq("tour_id", id).order("created_at", { ascending: false }).limit(PAGE_SIZE);
  if (before && !Number.isNaN(Date.parse(before))) query = query.lt("created_at", before);
  const { data: posts, error: dbError } = await query;
  if (dbError) return dbErrorResponse("mi-gira/muro:GET", dbError);

  const postIds = (posts ?? []).map((p) => p.id as string);
  const { data: comments } = postIds.length
    ? await admin.from("tour_post_comments").select("*").in("post_id", postIds).order("created_at")
    : { data: [] };
  const { data: reactions } = postIds.length
    ? await admin.from("tour_post_reactions").select("post_id, user_id, kind").in("post_id", postIds).order("created_at")
    : { data: [] };

  const paths = (posts ?? []).map((p) => p.image_path as string | null).filter((p): p is string => Boolean(p));
  const [people, names, signed] = await Promise.all([
    before ? Promise.resolve([]) : wallPeople(admin, id),
    namesByUserId(admin, [...(posts ?? []).map((p) => p.author_id), ...(comments ?? []).map((c) => c.author_id), ...(reactions ?? []).map((r) => r.user_id)]),
    paths.length ? admin.storage.from(TOUR_WALL_BUCKET).createSignedUrls(paths, 3600) : Promise.resolve({ data: [] }),
  ]);
  const urlByPath = new Map((signed.data ?? []).map((s) => [s.path as string, s.signedUrl as string]));
  const nameOf = (uid: string | null) => (uid ? names.get(uid) ?? "Sin nombre" : "Cuenta eliminada");

  const payload: WallPost[] = (posts ?? []).map((p) => ({
    id: p.id,
    authorId: p.author_id ?? null,
    authorName: nameOf(p.author_id),
    body: p.body ?? null,
    imageUrl: p.image_path ? urlByPath.get(p.image_path) ?? null : null,
    createdAt: p.created_at,
    canDelete: canEdit || p.author_id === userId,
    reactions: summarizeReactions((reactions ?? []).filter((r) => r.post_id === p.id), userId, nameOf),
    comments: (comments ?? [])
      .filter((c) => c.post_id === p.id)
      .map((c) => ({
        id: c.id,
        authorId: c.author_id ?? null,
        authorName: nameOf(c.author_id),
        body: c.body,
        createdAt: c.created_at,
        canDelete: canEdit || c.author_id === userId,
      })),
  }));
  // `people` son quienes van en la gira: a ellos se les puede mencionar con "@".
  return NextResponse.json({ posts: payload, hasMore: (posts ?? []).length === PAGE_SIZE, people, viewerId: userId });
}

// POST { body?, imagePath? } -- nueva publicacion. A quien se menciona con
// "@Nombre" le llega un aviso. La foto ya se subio con
// la URL firmada de /muro/upload-url; aca solo se valida que la ruta sea de
// esta gira.
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { viewer, error } = await requireTourViewer(id);
  if (error) return error;
  if (!viewer.canUseWall) return NextResponse.json({ error: "El muro es solo para quienes van en la gira" }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const text = typeof body.body === "string" ? body.body.trim().slice(0, 2000) : "";
  const imagePath = body.imagePath ?? null;
  if (imagePath !== null && !isWallImagePath(id, imagePath)) {
    return NextResponse.json({ error: "La foto no es válida" }, { status: 400 });
  }
  if (!text && !imagePath) return NextResponse.json({ error: "Escribe algo o sube una foto" }, { status: 400 });

  const { error: dbError } = await viewer.admin
    .from("tour_posts")
    .insert({ tour_id: id, author_id: viewer.userId, body: text || null, image_path: imagePath });
  if (dbError) return dbErrorResponse("mi-gira/muro:POST", dbError);
  if (text) {
    await notifyMentions({ admin: viewer.admin, tourId: id, tourName: viewer.tour.name, authorId: viewer.userId, authorName: viewer.userName, text, origin: request.nextUrl.origin });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
