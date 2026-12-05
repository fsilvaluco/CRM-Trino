import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireTourViewer } from "@/lib/tours/crew-access";
import { TOUR_WALL_BUCKET, WALL_IMAGE_EXT_BY_MIME } from "@/lib/tours/itinerary";
import { dbErrorResponse } from "@/lib/api-errors";

type Ctx = { params: Promise<{ id: string }> };

// POST { contentType } -- URL firmada para subir UNA foto al muro. El
// navegador sube directo a Supabase Storage; el nombre se genera aca y
// queda dentro de la carpeta de la gira.
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { viewer, error } = await requireTourViewer(id);
  if (error) return error;
  if (!viewer.canUseWall) return NextResponse.json({ error: "El muro es solo para quienes van en la gira" }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const ext = WALL_IMAGE_EXT_BY_MIME[String(body?.contentType ?? "")];
  if (!ext) return NextResponse.json({ error: "La foto debe ser JPG, PNG o WebP" }, { status: 400 });

  const path = `${id}/${randomUUID()}.${ext}`;
  const { data, error: signError } = await viewer.admin.storage.from(TOUR_WALL_BUCKET).createSignedUploadUrl(path);
  if (signError || !data) return dbErrorResponse("mi-gira/muro/upload-url", signError);
  return NextResponse.json({ path, token: data.token });
}
