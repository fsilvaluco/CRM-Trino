import type { SupabaseClient } from "@supabase/supabase-js";
import { namesByUserId } from "@/lib/tours/crew-access";
import { mentionedIds, type WallPerson } from "@/lib/tours/mentions";
import { escapeHtml, isResendEnabled, sendEmail } from "@/lib/resend";
import { sendPushToUsers } from "@/lib/push";

/** Quienes van en la gira, con el nombre que se muestra en el muro. */
export async function wallPeople(admin: SupabaseClient, tourId: string): Promise<WallPerson[]> {
  const { data } = await admin.from("tour_members").select("user_id").eq("tour_id", tourId);
  const ids = (data ?? []).map((m) => m.user_id as string);
  const names = await namesByUserId(admin, ids);
  return ids.filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id) as string }));
}

function mentionEmailHtml(p: { name: string; authorName: string; tourName: string; text: string; url: string }): string {
  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      <p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola ${escapeHtml(p.name.trim().split(" ")[0])},</p>
      <p style="font-size: 15px; color: #14162B; line-height: 1.5;">
        <strong>${escapeHtml(p.authorName)}</strong> te mencionó en el muro de <strong>${escapeHtml(p.tourName)}</strong>:
      </p>
      <p style="font-size: 15px; color: #14162B; line-height: 1.5; background: #F4F4F8; border-radius: 12px; padding: 14px 16px; white-space: pre-line;">${escapeHtml(p.text)}</p>
      <p style="margin: 24px 0;">
        <a href="${p.url}" style="background: #4338CA; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 600; padding: 12px 22px; border-radius: 10px; display: inline-block;">Ver el muro</a>
      </p>
      <p style="font-size: 12px; color: #14162B66; margin-top: 28px;">Recibes este correo porque viajas en esta gira.</p>
    </div>
  `;
}

// Avisa a quienes fueron mencionados con "@Nombre" en una publicacion o
// comentario del muro: notificacion al telefono (si la activaron) y correo.
// Las menciones se leen del texto en el servidor, asi nadie puede avisar a
// alguien que no va en la gira. Nunca falla hacia afuera: publicar no debe
// depender de que el aviso salga.
export async function notifyMentions(params: {
  admin: SupabaseClient;
  tourId: string;
  tourName: string;
  authorId: string;
  authorName: string;
  text: string;
  origin: string;
}): Promise<void> {
  try {
    if (!params.text.includes("@")) return;
    const people = await wallPeople(params.admin, params.tourId);
    const ids = mentionedIds(params.text, people).filter((id) => id !== params.authorId);
    if (ids.length === 0) return;

    const path = `/mi-gira/${params.tourId}?vista=muro`;
    const base = (process.env.NEXT_PUBLIC_SITE_URL || params.origin).replace(/\/$/, "");
    const jobs: Promise<unknown>[] = [
      // El texto no va en la notificacion: se ve en la pantalla bloqueada.
      sendPushToUsers(ids, { title: `${params.authorName} te mencionó`, body: `En el muro de ${params.tourName}. Toca para verlo.`, url: path }),
    ];
    if (isResendEnabled()) {
      const { data: profiles } = await params.admin.from("profiles").select("id, email").in("id", ids);
      for (const p of profiles ?? []) {
        if (!p.email) continue;
        jobs.push(
          sendEmail({
            to: p.email as string,
            subject: `${params.authorName} te mencionó en ${params.tourName}`,
            html: mentionEmailHtml({
              name: people.find((x) => x.id === p.id)?.name ?? "",
              authorName: params.authorName,
              tourName: params.tourName,
              text: params.text,
              url: `${base}${path}`,
            }),
          })
        );
      }
    }
    const results = await Promise.allSettled(jobs);
    results.forEach((r) => r.status === "rejected" && console.error("[mi-gira/muro] aviso de mencion", r.reason));
  } catch (err) {
    console.error("[mi-gira/muro] aviso de mencion", err);
  }
}
