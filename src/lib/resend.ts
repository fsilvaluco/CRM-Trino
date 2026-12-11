import { formatSettlementAmount, type SettlementCurrency } from "@/lib/settlement-money";

const RESEND_API_KEY = process.env.RESEND_API_KEY;
// onboarding@resend.dev funciona sin verificar ningun dominio -- sirve para
// probar de inmediato. Una vez que artistpro.app este verificado en Resend,
// cambiar RESEND_FROM_ADDRESS a algo como "Artist Pro <notificaciones@artistpro.app>".
const FROM_ADDRESS = process.env.RESEND_FROM_ADDRESS || "Artist Pro <onboarding@resend.dev>";

export function isResendEnabled(): boolean {
  return !!RESEND_API_KEY;
}

export interface EmailAttachment {
  filename: string;
  /** Contenido del archivo en base64, sin el prefijo `data:...;base64,`. */
  content: string;
}

/** Envia un correo via Resend. Si no hay API key configurada, no hace
 * nada -- el invite en si (via Supabase) ya funciona igual, solo que sin
 * el correo lindo hasta que se configure Resend. */
export async function sendEmail(params: {
  to: string | string[];
  cc?: string[];
  subject: string;
  html: string;
  attachments?: EmailAttachment[];
}): Promise<void> {
  if (!RESEND_API_KEY) {
    console.warn("[resend] RESEND_API_KEY no configurado -- correo no enviado", { to: params.to, subject: params.subject });
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: params.to,
      ...(params.cc?.length ? { cc: params.cc } : {}),
      subject: params.subject,
      html: params.html,
      ...(params.attachments?.length ? { attachments: params.attachments } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error("[resend] fallo al enviar correo", { status: res.status, body });
    throw new Error(`No se pudo enviar el correo (status ${res.status})`);
  }
}

const ROLE_DESCRIPTIONS: Record<string, string> = {
  admin: "Vas a poder gestionar el equipo y tener acceso total a tratos y tareas de este proyecto.",
  member: "Vas a poder crear y gestionar tratos, contactos, empresas y tareas de este proyecto.",
  artist: "Vas a poder ver tus tratos y gestionar tus propias tareas dentro de este proyecto.",
  staff: "Vas a poder ver tus tareas y los eventos de este proyecto.",
};

export function buildInviteEmailHtml(params: {
  inviterName: string;
  inviteeName?: string | null;
  projectName: string | null;
  role: string;
  actionLink: string;
}): string {
  const { inviterName, inviteeName, projectName, role, actionLink } = params;
  const projectLine = projectName
    ? `<strong>${inviterName}</strong> te invitó a unirte al proyecto <strong>${projectName}</strong> en Artist Pro.`
    : `<strong>${inviterName}</strong> te invitó a unirte a Artist Pro.`;
  const roleLine = ROLE_DESCRIPTIONS[role] ?? "";
  const greeting = inviteeName
    ? `<p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola ${inviteeName},</p>`
    : "";

  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      ${greeting}
      <p style="font-size: 16px; color: #14162B; line-height: 1.5;">${projectLine}</p>
      ${roleLine ? `<p style="font-size: 14px; color: #14162B99; line-height: 1.5;">${roleLine}</p>` : ""}
      <a href="${actionLink}" target="_blank" rel="noopener noreferrer"
        style="display: inline-block; margin-top: 20px; padding: 12px 24px; background: #4338CA; color: white; text-decoration: none; border-radius: 100px; font-size: 14px; font-weight: 600;">
        Aceptar invitación
      </a>
      <p style="font-size: 12px; color: #14162B66; margin-top: 32px;">
        Si no esperabas esta invitación, puedes ignorar este correo.
      </p>
    </div>
  `;
}

const CLP_FMT = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

function formatCentsForEmail(cents: number | null | undefined): string {
  if (cents == null) return "—";
  return CLP_FMT.format(cents / 100);
}

function formatDateForEmail(iso: string): string {
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  } catch {
    return iso;
  }
}

function formatDateTimeForEmail(iso: string): string {
  try {
    return new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

/**
 * Correo de "Informar cierre" -- se manda a todos los que firmaron (ver
 * costs/inform/route.ts) una vez que el cierre de caja de un evento quedó
 * aprobado por todos los firmantes requeridos. Resumen completo: venta de
 * entradas, costos, utilidad y quién aprobó.
 */
export function buildCostSheetSummaryEmailHtml(params: {
  eventName: string;
  eventDate: string;
  venue: string;
  projectName: string | null;
  fee: number | null;
  ticketIncome: number | null;
  expenses: number | null;
  ticketTiers: { label: string; unitPrice: number; quantitySold: number }[];
  costItems: { label: string; responsable: string | null; amount: number }[];
  profitSplitNote: string | null;
  profitSplitProjectPct: number | null;
  profitSplitTrinoPct: number | null;
  /** Nombres de cada lado del reparto, ya resueltos (migración 100). */
  profitSplitProjectLabel: string;
  profitSplitTrinoLabel: string;
  signers: { name: string; signedAt: string }[];
  /** Cuando el correo lleva adjunta el acta en PDF (ver closing-acta.ts). */
  conActaAdjunta?: boolean;
  detailUrl: string;
}): string {
  const {
    eventName, eventDate, venue, projectName, fee, ticketIncome, expenses, ticketTiers, costItems,
    profitSplitNote, profitSplitProjectPct, profitSplitTrinoPct,
    profitSplitProjectLabel, profitSplitTrinoLabel, signers, conActaAdjunta, detailUrl,
  } = params;
  const ingresos = (fee ?? 0) + (ticketIncome ?? 0);
  const utilidad = ingresos - (expenses ?? 0);
  const projectPct = profitSplitProjectPct ?? 70;
  const trinoPct = profitSplitTrinoPct ?? 30;
  const projectSplit = Math.round((utilidad * projectPct) / 100);
  const trinoSplit = Math.round((utilidad * trinoPct) / 100);
  const ticketTotal = ticketTiers.reduce((sum, t) => sum + t.unitPrice * t.quantitySold, 0);

  const row = (label: string, right: string) =>
    `<tr><td style="padding:4px 0;color:#14162B;">${label}</td><td style="padding:4px 0;text-align:right;font-weight:600;color:#14162B;white-space:nowrap;">${right}</td></tr>`;

  const ticketRows = ticketTiers
    .map((t) => row(`${t.label} (${t.quantitySold})`, formatCentsForEmail(t.unitPrice * t.quantitySold)))
    .join("");

  const costRows = costItems
    .map((c) => row(c.responsable ? `${c.label} -- ${c.responsable}` : c.label, formatCentsForEmail(c.amount)))
    .join("");

  const signerRows = signers
    .map((s) => `<li style="margin-bottom:4px;">${s.name} -- <span style="color:#14162B99;">${formatDateTimeForEmail(s.signedAt)}</span></li>`)
    .join("");

  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      <p style="font-size: 18px; font-weight: 700; color: #14162B; margin-bottom: 4px;">Cierre de caja aprobado</p>
      <p style="font-size: 15px; color: #14162B; margin-bottom: 2px;"><strong>${eventName}</strong>${projectName ? ` -- ${projectName}` : ""}</p>
      <p style="font-size: 13px; color: #14162B99; margin-bottom: 20px; text-transform: capitalize;">${formatDateForEmail(eventDate)} · ${venue}</p>

      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:8px;">
        ${row("Ingresos", formatCentsForEmail(ingresos))}
        ${row("Egresos", formatCentsForEmail(expenses))}
      </table>
      <p style="font-size:16px;font-weight:700;color:${utilidad >= 0 ? "#15803d" : "#b91c1c"};margin:8px 0 20px;">
        Utilidad: ${formatCentsForEmail(utilidad)}
      </p>

      ${ticketTiers.length > 0 ? `
      <p style="font-size:13px;font-weight:600;color:#14162B;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;border-top:1px solid #E5E7EB;padding-top:16px;">Venta de entradas</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px;">
        ${ticketRows}
      </table>
      <p style="font-size:14px;font-weight:700;color:#14162B;margin-bottom:20px;">Total ingresos entradas: ${formatCentsForEmail(ticketTotal)}</p>
      ` : ""}

      ${costItems.length > 0 ? `
      <p style="font-size:13px;font-weight:600;color:#14162B;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;border-top:1px solid #E5E7EB;padding-top:16px;">Costos</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
        ${costRows}
      </table>
      ` : ""}

      <p style="font-size:13px;font-weight:600;color:#14162B;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;border-top:1px solid #E5E7EB;padding-top:16px;">Reparto de utilidad</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:${profitSplitNote ? "8px" : "20px"};">
        ${row(`${projectPct}% ${profitSplitProjectLabel}`, formatCentsForEmail(projectSplit))}
        ${row(`${trinoPct}% ${profitSplitTrinoLabel}`, formatCentsForEmail(trinoSplit))}
      </table>
      ${profitSplitNote ? `
      <p style="font-size:13px;color:#14162B;line-height:1.5;margin-bottom:20px;">
        <strong>Nota:</strong> ${profitSplitNote.replace(/\n/g, "<br/>")}
      </p>
      ` : ""}

      <p style="font-size:13px;font-weight:600;color:#14162B;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;border-top:1px solid #E5E7EB;padding-top:16px;">Aprobado por</p>
      <ul style="font-size:13px;color:#14162B;padding-left:18px;margin-bottom:${conActaAdjunta ? "12px" : "24px"};">
        ${signerRows}
      </ul>
      ${conActaAdjunta ? `
      <p style="font-size:12px;color:#14162B99;line-height:1.6;margin-bottom:24px;">
        Adjuntamos el <strong>acta del cierre en PDF</strong>: el detalle completo y la evidencia de cada firma
        (datos del firmante, hora, IP y la huella del documento que firmó). Guárdala como respaldo.
      </p>
      ` : ""}

      <a href="${detailUrl}" target="_blank" rel="noopener noreferrer"
        style="display: inline-block; padding: 12px 24px; background: #4338CA; color: white; text-decoration: none; border-radius: 100px; font-size: 14px; font-weight: 600;">
        Ver detalle completo
      </a>
    </div>
  `;
}

function settlementTypeLabelForEmail(type: string): string {
  if (type === "regalias") return "Regalías";
  if (type === "merch") return "Merchandising";
  return "Liquidación";
}

/**
 * Correo de "Pendiente de firma" -- se manda a cada firmante elegido a
 * mano al crear una liquidación (regalías/merch, ver
 * scripts/migrations/088_settlement_required_signers.sql), con un botón
 * directo a la pantalla donde puede firmarla.
 */
export function buildSettlementPendingSignatureEmailHtml(params: {
  signerName: string | null;
  type: string;
  payerName: string;
  payeeName: string;
  sourceAmount: number;
  payoutAmount: number;
  percentage: number;
  signUrl: string;
  /** Moneda de la liquidación (migración 109). Montos en su unidad mínima. */
  currency?: SettlementCurrency;
}): string {
  const { signerName, type, payerName, payeeName, sourceAmount, payoutAmount, percentage, signUrl } = params;
  const currency = params.currency ?? "CLP";
  const greeting = signerName ? `<p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola ${signerName},</p>` : "";

  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      ${greeting}
      <p style="font-size: 16px; color: #14162B; line-height: 1.5;">
        Hay una nueva liquidación de <strong>${settlementTypeLabelForEmail(type)}</strong> pendiente de tu firma:
      </p>
      <p style="font-size: 14px; color: #14162B; line-height: 1.6; background:#F4F4F8; border-radius:12px; padding:14px 16px; margin: 16px 0;">
        <strong>${payerName} → ${payeeName}</strong><br/>
        Origen: ${formatSettlementAmount(sourceAmount, currency)}<br/>
        A pagar (${percentage}%): ${formatSettlementAmount(payoutAmount, currency)}
      </p>
      <a href="${signUrl}" target="_blank" rel="noopener noreferrer"
        style="display: inline-block; margin-top: 4px; padding: 12px 24px; background: #4338CA; color: white; text-decoration: none; border-radius: 100px; font-size: 14px; font-weight: 600;">
        Revisar y firmar
      </a>
    </div>
  `;
}

// ─── Firma externa del cierre de caja (cliente sin cuenta en la app) ───────

/**
 * Codigo de verificacion para firmar el cierre de caja desde un link
 * publico (ver src/lib/external-signature.ts). El correo es la prueba de
 * identidad: quien firma tiene que demostrar que controla esta casilla.
 */
export function buildExternalSignatureOtpEmailHtml(params: {
  code: string;
  eventName: string;
  signerName: string;
  minutes: number;
  /** Qué se firma, para la frase del correo. Por defecto el cierre de caja
   * de un evento; las liquidaciones (migración 109) pasan "la liquidación". */
  documentLabel?: string;
}): string {
  const { code, eventName, signerName, minutes } = params;
  const documentLabel = params.documentLabel ?? "la conformidad del cierre de caja de";
  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      <p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola ${signerName},</p>
      <p style="font-size: 15px; color: #14162B; line-height: 1.5;">
        Tu código para firmar ${documentLabel} <strong>${eventName}</strong> es:
      </p>
      <p style="font-size: 34px; font-weight: 700; letter-spacing: 10px; color: #14162B; background: #F4F4F8; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0;">
        ${code}
      </p>
      <p style="font-size: 13px; color: #14162B99; line-height: 1.5;">
        Vence en ${minutes} minutos y sirve una sola vez. Nadie del equipo te lo va a pedir por teléfono o WhatsApp.
      </p>
      <p style="font-size: 12px; color: #14162B66; margin-top: 28px;">
        Si no estabas firmando nada, ignora este correo — sin el código no se puede firmar.
      </p>
    </div>
  `;
}

/**
 * Comprobante de la firma externa -- se manda al firmante y al equipo con
 * el PDF adjunto, apenas queda registrada la firma.
 */
export function buildExternalSignatureReceiptEmailHtml(params: {
  eventName: string;
  eventDate: string;
  venue: string;
  signerName: string;
  signerRut: string;
  signerEmail: string;
  signerPhone: string;
  roleLabel: string | null;
  signedAt: string;
  ipAddress: string | null;
  documentHash: string;
  utilidad: number;
}): string {
  const {
    eventName, eventDate, venue, signerName, signerRut, signerEmail, signerPhone,
    roleLabel, signedAt, ipAddress, documentHash, utilidad,
  } = params;

  const line = (label: string, value: string) =>
    `<tr><td style="padding:3px 0;color:#14162B99;font-size:13px;">${label}</td><td style="padding:3px 0;text-align:right;font-size:13px;color:#14162B;font-weight:600;">${value}</td></tr>`;

  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      <p style="font-size: 18px; font-weight: 700; color: #14162B; margin-bottom: 4px;">Cierre de caja firmado</p>
      <p style="font-size: 15px; color: #14162B; margin-bottom: 2px;"><strong>${eventName}</strong></p>
      <p style="font-size: 13px; color: #14162B99; margin-bottom: 20px;">${formatDateForEmail(eventDate)} · ${venue}</p>

      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
        ${line("Firmante", signerName)}
        ${roleLabel ? line("Calidad en que firma", roleLabel) : ""}
        ${line("RUT / identificación", signerRut)}
        ${line("Correo", signerEmail)}
        ${line("Teléfono", signerPhone)}
        ${line("Fecha y hora", formatDateTimeForEmail(signedAt))}
        ${ipAddress ? line("IP", ipAddress) : ""}
        ${line("Utilidad del cierre", CLP_FMT.format(utilidad / 100))}
      </table>

      <p style="font-size:12px;color:#14162B99;line-height:1.6;border-top:1px solid #E5E7EB;padding-top:14px;">
        Huella SHA-256 del documento firmado:<br/>
        <span style="font-family:ui-monospace,Menlo,monospace;font-size:11px;color:#14162B;word-break:break-all;">${documentHash}</span>
      </p>
      <p style="font-size:12px;color:#14162B99;line-height:1.6;">
        Adjuntamos el comprobante en PDF con el detalle completo del cierre y la evidencia de la firma.
        Guárdalo: si más adelante cambia alguna cifra del cierre, la huella deja de calzar y la diferencia queda demostrada.
      </p>
    </div>
  `;
}

/**
 * "Te toca firmar el cierre de caja de este evento" -- se manda a los
 * firmantes elegidos a mano (migración 101), desde el botón "Enviar a
 * todos" o el "Enviar" de una fila puntual en la tarjeta de Aprobación.
 * Es un recordatorio: el que firma entra con su cuenta, así que el correo
 * solo lleva el link a la pantalla de firma, nada sensible.
 */
export function buildEventSignatureRequestEmailHtml(params: {
  signerName: string | null;
  eventName: string;
  eventDate: string;
  venue: string;
  projectName: string | null;
  requestedBy: string | null;
  signUrl: string;
}): string {
  const { signerName, eventName, eventDate, venue, projectName, requestedBy, signUrl } = params;
  const greeting = signerName
    ? `<p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola ${signerName.split(" ")[0]},</p>`
    : "";

  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      ${greeting}
      <p style="font-size: 15px; color: #14162B; line-height: 1.5;">
        ${requestedBy ? `<strong>${requestedBy}</strong> te pide` : "Te pedimos"} que revises y apruebes el cierre de caja de:
      </p>
      <p style="font-size: 14px; color: #14162B; line-height: 1.6; background:#F4F4F8; border-radius:12px; padding:14px 16px; margin: 16px 0;">
        <strong>${eventName}</strong>${projectName ? ` — ${projectName}` : ""}<br/>
        <span style="color:#14162B99;">${formatDateForEmail(eventDate)} · ${venue}</span>
      </p>
      <a href="${signUrl}" target="_blank" rel="noopener noreferrer"
        style="display: inline-block; margin-top: 4px; padding: 12px 24px; background: #4338CA; color: white; text-decoration: none; border-radius: 100px; font-size: 14px; font-weight: 600;">
        Revisar y aprobar
      </a>
      <p style="font-size: 12px; color: #14162B66; margin-top: 28px;">
        Entras con tu cuenta de Artist Pro. Tu aprobación queda registrada con tu nombre, correo y la hora exacta.
      </p>
    </div>
  `;
}

/**
 * "Necesitamos tu firma" para el cliente externo -- se manda solo al crear
 * el link (si se cargó su correo) y desde el botón "Reenviar correo". El
 * link ES el secreto, así que este correo va únicamente a la casilla que el
 * equipo dejó fijada: quien lo reciba puede abrir el documento.
 */
export function buildExternalSignatureInviteEmailHtml(params: {
  invitedName: string | null;
  roleLabel: string | null;
  eventName: string;
  eventDate: string;
  venue: string;
  projectName: string | null;
  senderName: string | null;
  signUrl: string;
  expiresAt: string;
}): string {
  const { invitedName, roleLabel, eventName, eventDate, venue, projectName, senderName, signUrl, expiresAt } = params;
  const greeting = invitedName
    ? `<p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola ${invitedName.split(" ")[0]},</p>`
    : "";

  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      ${greeting}
      <p style="font-size: 15px; color: #14162B; line-height: 1.5;">
        ${senderName ? `<strong>${senderName}</strong> te pide` : "Te pedimos"} que revises y firmes tu conformidad
        con el cierre de caja de:
      </p>
      <p style="font-size: 14px; color: #14162B; line-height: 1.6; background:#F4F4F8; border-radius:12px; padding:14px 16px; margin: 16px 0;">
        <strong>${eventName}</strong>${projectName ? ` — ${projectName}` : ""}<br/>
        <span style="color:#14162B99;">${formatDateForEmail(eventDate)} · ${venue}</span>
        ${roleLabel ? `<br/><span style="color:#14162B99;">Firmas como: ${roleLabel}</span>` : ""}
      </p>
      <a href="${signUrl}" target="_blank" rel="noopener noreferrer"
        style="display: inline-block; margin-top: 4px; padding: 12px 24px; background: #4338CA; color: white; text-decoration: none; border-radius: 100px; font-size: 14px; font-weight: 600;">
        Revisar y firmar
      </a>
      <p style="font-size: 13px; color: #14162B99; line-height: 1.6; margin-top: 20px;">
        No necesitas crear una cuenta. Para firmar te vamos a mandar un código de 6 dígitos a este mismo correo.
      </p>
      <p style="font-size: 12px; color: #14162B66; margin-top: 20px;">
        Este link es personal y vence el ${formatDateForEmail(expiresAt.slice(0, 10))}. No lo reenvíes.
      </p>
    </div>
  `;
}

/**
 * Comprobante de la firma externa de una LIQUIDACIÓN (migración 109) -- al
 * firmante y al equipo, con el PDF adjunto.
 */
export function buildSettlementSignatureReceiptEmailHtml(params: {
  title: string;
  periodLabel: string | null;
  payoutLabel: string;
  signerName: string;
  signerRut: string;
  signerEmail: string;
  signerPhone: string;
  roleLabel: string | null;
  signedAt: string;
  ipAddress: string | null;
  documentHash: string;
}): string {
  const {
    title, periodLabel, payoutLabel, signerName, signerRut, signerEmail, signerPhone,
    roleLabel, signedAt, ipAddress, documentHash,
  } = params;

  const line = (label: string, value: string) =>
    `<tr><td style="padding:3px 0;color:#14162B99;font-size:13px;">${label}</td><td style="padding:3px 0;text-align:right;font-size:13px;color:#14162B;font-weight:600;">${value}</td></tr>`;

  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      <p style="font-size: 18px; font-weight: 700; color: #14162B; margin-bottom: 4px;">Liquidación firmada</p>
      <p style="font-size: 15px; color: #14162B; margin-bottom: 2px;"><strong>${title}</strong></p>
      ${periodLabel ? `<p style="font-size: 13px; color: #14162B99; margin-bottom: 20px;">Periodo: ${periodLabel}</p>` : ""}

      <table style="width:100%;border-collapse:collapse;margin:16px 0;">
        ${line("Monto a pagar", payoutLabel)}
        ${line("Firmante", signerName)}
        ${roleLabel ? line("Calidad en que firma", roleLabel) : ""}
        ${line("RUT / identificación", signerRut)}
        ${line("Correo", signerEmail)}
        ${line("Teléfono", signerPhone)}
        ${line("Fecha y hora", formatDateTimeForEmail(signedAt))}
        ${ipAddress ? line("IP", ipAddress) : ""}
      </table>

      <p style="font-size:12px;color:#14162B99;line-height:1.6;border-top:1px solid #E5E7EB;padding-top:14px;">
        Huella SHA-256 del documento firmado:<br/>
        <span style="font-family:ui-monospace,Menlo,monospace;font-size:11px;color:#14162B;word-break:break-all;">${documentHash}</span>
      </p>
      <p style="font-size:12px;color:#14162B99;line-height:1.6;">
        Adjuntamos el comprobante en PDF con el detalle de la liquidación y la evidencia de la firma. Guárdalo como respaldo.
      </p>
    </div>
  `;
}

/**
 * "Necesitamos tu firma" para la contraparte externa de una LIQUIDACIÓN
 * (migración 109). Igual que la invitación del cierre de caja: el link es
 * el secreto, así que va solo a la casilla que dejó fijada el equipo.
 */
export function buildSettlementExternalInviteEmailHtml(params: {
  invitedName: string | null;
  roleLabel: string | null;
  title: string;
  periodLabel: string | null;
  payoutLabel: string;
  senderName: string | null;
  signUrl: string;
  expiresAt: string;
}): string {
  const { invitedName, roleLabel, title, periodLabel, payoutLabel, senderName, signUrl, expiresAt } = params;
  const greeting = invitedName
    ? `<p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola ${invitedName.split(" ")[0]},</p>`
    : "";

  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      ${greeting}
      <p style="font-size: 15px; color: #14162B; line-height: 1.5;">
        ${senderName ? `<strong>${senderName}</strong> te pide` : "Te pedimos"} que revises y firmes tu conformidad con esta liquidación:
      </p>
      <p style="font-size: 14px; color: #14162B; line-height: 1.6; background:#F4F4F8; border-radius:12px; padding:14px 16px; margin: 16px 0;">
        <strong>${title}</strong><br/>
        ${periodLabel ? `<span style="color:#14162B99;">Periodo: ${periodLabel}</span><br/>` : ""}
        <span style="color:#14162B99;">Monto a pagar: ${payoutLabel}</span>
        ${roleLabel ? `<br/><span style="color:#14162B99;">Firmas como: ${roleLabel}</span>` : ""}
      </p>
      <a href="${signUrl}" target="_blank" rel="noopener noreferrer"
        style="display: inline-block; margin-top: 4px; padding: 12px 24px; background: #4338CA; color: white; text-decoration: none; border-radius: 100px; font-size: 14px; font-weight: 600;">
        Revisar y firmar
      </a>
      <p style="font-size: 13px; color: #14162B99; line-height: 1.6; margin-top: 20px;">
        No necesitas crear una cuenta. Para firmar te vamos a mandar un código de 6 dígitos a este mismo correo.
      </p>
      <p style="font-size: 12px; color: #14162B66; margin-top: 20px;">
        Este link es personal y vence el ${formatDateForEmail(expiresAt.slice(0, 10))}. No lo reenvíes.
      </p>
    </div>
  `;
}

// ─── Giras: invitacion y codigo de ingreso para quienes viajan ──────────────

export function escapeHtml(value: string): string {
  return escapeHtmlForEmail(value);
}

function escapeHtmlForEmail(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Codigo de 6 digitos para entrar a /mi-gira (ver src/lib/tours/login-code.ts). */
export function buildTourLoginCodeEmailHtml(params: { code: string; name: string | null; minutes: number }): string {
  const firstName = params.name?.trim().split(" ")[0];
  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      <p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola${firstName ? ` ${escapeHtmlForEmail(firstName)}` : ""},</p>
      <p style="font-size: 15px; color: #14162B; line-height: 1.5;">Tu código para entrar al itinerario de tu gira es:</p>
      <p style="font-size: 34px; font-weight: 700; letter-spacing: 10px; color: #14162B; background: #F4F4F8; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0;">
        ${params.code}
      </p>
      <p style="font-size: 13px; color: #14162B99; line-height: 1.5;">
        Vence en ${params.minutes} minutos y sirve una sola vez. Nadie del equipo te lo va a pedir por teléfono o WhatsApp.
      </p>
      <p style="font-size: 12px; color: #14162B66; margin-top: 28px;">
        Si no estabas intentando entrar, ignora este correo — sin el código nadie puede entrar.
      </p>
    </div>
  `;
}

/** Aviso de que el equipo sumo a la persona a una gira. El enlace no abre
 * nada por si solo: lleva a la pantalla donde se pide el codigo. */
export function buildTourInviteEmailHtml(params: { name: string | null; tourName: string; inviterName: string | null; accessUrl: string }): string {
  const firstName = params.name?.trim().split(" ")[0];
  const inviter = params.inviterName ? escapeHtmlForEmail(params.inviterName) : "El equipo";
  return `
    <div style="font-family: -apple-system, Inter, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
      <img src="https://artistpro.app/logo-black.png" alt="Artist Pro" style="width: 120px; height: auto; margin-bottom: 20px;" />
      <p style="font-size: 16px; color: #14162B; margin-bottom: 4px;">Hola${firstName ? ` ${escapeHtmlForEmail(firstName)}` : ""},</p>
      <p style="font-size: 15px; color: #14162B; line-height: 1.5;">
        ${inviter} te sumó a la gira <strong>${escapeHtmlForEmail(params.tourName)}</strong>. Ahí vas a encontrar el itinerario día a día, los horarios de cada show, la información útil y el muro del equipo.
      </p>
      <p style="margin: 24px 0;">
        <a href="${params.accessUrl}" style="background: #4338CA; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 600; padding: 12px 22px; border-radius: 10px; display: inline-block;">Ver mi gira</a>
      </p>
      <p style="font-size: 13px; color: #14162B99; line-height: 1.5;">
        Para entrar escribe este mismo correo y te enviamos un código de 6 dígitos. No hay contraseña que recordar.
      </p>
      <p style="font-size: 12px; color: #14162B66; margin-top: 28px;">
        La invitación es personal: solo funciona con tu correo, aunque reenvíes este mensaje.
      </p>
    </div>
  `;
}
