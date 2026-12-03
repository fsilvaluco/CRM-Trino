import Link from "next/link";
import { FileCheck, FileClock, FileWarning } from "lucide-react";
import type { ClosingStatus } from "@/types/shows";

// Etiqueta del cierre de caja en el listado de Eventos. Lleva icono de
// documento para no confundirse con la de estado ("Realizado" tambien es
// verde). Al tocarla lleva a donde se resuelve: la pantalla de firma si la
// caja ya esta cerrada, o el evento si todavia falta cerrarla.
export function ClosingStatusBadge({ showId, status }: { showId: string; status: ClosingStatus }) {
  const config = {
    firmado: {
      label: "Cierre firmado",
      Icon: FileCheck,
      className: "bg-green-100 text-green-700 hover:bg-green-200",
      href: `/eventos/${showId}/firmar`,
    },
    firmas: {
      label: status.total > 0 ? `Firmas ${status.signed}/${status.total}` : "Faltan firmas",
      Icon: FileClock,
      className: "bg-amber-100 text-amber-700 hover:bg-amber-200",
      href: `/eventos/${showId}/firmar`,
    },
    pendiente: {
      label: "Cierre pendiente",
      Icon: FileWarning,
      className: "bg-red-100 text-red-700 hover:bg-red-200",
      href: `/eventos/${showId}`,
    },
  }[status.state];

  const { Icon } = config;
  return (
    <Link
      href={config.href}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors ${config.className}`}
    >
      <Icon aria-hidden="true" className="h-3 w-3" />
      {config.label}
    </Link>
  );
}
