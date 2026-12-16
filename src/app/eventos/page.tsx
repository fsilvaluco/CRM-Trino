"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadErrorState, readLoadError } from "@/components/shared/LoadErrorState";
import { EventFormDialog } from "@/components/events/EventFormDialog";
import { useProject } from "@/lib/project-context";
import { toast } from "sonner";
import { Mic2, Plus, MapPin, Clock, Trash2, Pencil, BarChart2, Link as LinkIcon, Star, Copy } from "lucide-react";
import Link from "next/link";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import type { LiveShow, ShowStatus } from "@/types/shows";
import { useConfirm } from "@/components/shared/ConfirmProvider";
import { ClosingStatusBadge } from "@/components/events/ClosingStatusBadge";

const STATUS_CONFIG: Record<ShowStatus, { label: string; className: string }> = {
  cotizando: { label: "Cotizando", className: "bg-yellow-100 text-yellow-700" },
  confirmado: { label: "Confirmado", className: "bg-blue-100 text-blue-700" },
  realizado: { label: "Realizado", className: "bg-green-100 text-green-700" },
  cancelado: { label: "Cancelado", className: "bg-red-100 text-red-700" },
};

// Un status desconocido que venga de la base no debe botar la pagina.
function getStatusConfig(status: string): { label: string; className: string } {
  return STATUS_CONFIG[status as ShowStatus] ?? { label: status, className: "bg-muted text-muted-foreground" };
}

const CLP = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
});

function formatCents(cents: number | null | undefined): string | null {
  if (cents == null || cents === 0) return null;
  return CLP.format(cents / 100);
}

function formatDate(d: string) {
  try {
    return format(new Date(`${d}T00:00:00`), "EEEE d MMM yyyy", { locale: es });
  } catch {
    return d;
  }
}

// Un evento "necesita confirmación" cuando ya pasó su fecha pero sigue
// cotizando/confirmado -- alguien tiene que decir si efectivamente pasó o
// se cayó, antes de que Métricas pueda contarlo (o no).
function needsConfirmation(show: LiveShow): boolean {
  if (show.status !== "cotizando" && show.status !== "confirmado") return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const eventDate = new Date(`${show.date}T00:00:00`);
  return eventDate < today;
}

const LOAD_ERROR_FALLBACK =
  "No se pudieron cargar los eventos. Tus datos no se borraron: revisa tu conexión e inténtalo de nuevo.";

export default function EventosPage() {
  const confirm = useConfirm();
  const { activeProject, isAllProjects, projects, canDeleteModuleInActiveProject } = useProject();
  // Misma regla que DELETE /api/eventos/[id] (matriz `eventos`).
  const canDeleteEvents = canDeleteModuleInActiveProject("eventos");
  const [shows, setShows] = useState<LiveShow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingShow, setEditingShow] = useState<LiveShow | null>(null);
  const [filterStatus, setFilterStatus] = useState<"all" | ShowStatus>("all");
  const [filterTour, setFilterTour] = useState<string>("all");
  const [timeFilter, setTimeFilter] = useState<"upcoming" | "past" | "all" | "closing">("upcoming");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  const targetProjectId = activeProject?.id ?? null;

  const loadShows = useCallback(() => {
    setLoading(true);
    const params = !isAllProjects && targetProjectId ? `?projectId=${targetProjectId}` : "";
    setLoadError(null);
    fetch(`/api/eventos${params}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(await readLoadError(r, LOAD_ERROR_FALLBACK));
        return r.json();
      })
      .then((d) => setShows(Array.isArray(d) ? d : []))
      .catch((err: unknown) => {
        setShows([]);
        // Un fallo de red llega como TypeError con un mensaje tecnico en ingles.
        setLoadError(err instanceof Error && !(err instanceof TypeError) && err.message ? err.message : LOAD_ERROR_FALLBACK);
      })
      .finally(() => setLoading(false));
  }, [targetProjectId, isAllProjects]);

  useEffect(() => {
    loadShows();
  }, [loadShows]);

  async function handleConfirm(show: LiveShow, status: "realizado" | "cancelado") {
    setConfirmingId(show.id);
    try {
      const res = await fetch(`/api/eventos/${show.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error();
      setShows((prev) => prev.map((s) => (s.id === show.id ? { ...s, status } : s)));
      toast.success(status === "realizado" ? "Marcado como realizado" : "Marcado como cancelado");
    } catch {
      toast.error("No se pudo actualizar el estado");
    } finally {
      setConfirmingId(null);
    }
  }

  async function handleDuplicate(show: LiveShow) {
    setDuplicatingId(show.id);
    try {
      const res = await fetch(`/api/eventos/${show.id}/duplicate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "No se pudo duplicar el evento");
        return;
      }
      toast.success("Evento duplicado -- se copió el setlist, el rider de la banda y la planilla de costos como plantilla");
      await loadShows();
    } catch {
      toast.error("No se pudo duplicar el evento");
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleCopyRatingLink(show: LiveShow) {
    const url = `${window.location.origin}/rate/${show.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado -- mándaselo a quien tocó para que califique cómo estuvo");
    } catch {
      toast.info(url);
    }
  }

  async function handleDelete(show: LiveShow) {
    if (!(await confirm({ title: `¿Eliminar el evento "${show.name}"?`, description: "Esta acción no se puede deshacer.", confirmLabel: "Eliminar evento", destructive: true }))) return;
    try {
      const res = await fetch(`/api/eventos/${show.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setShows((prev) => prev.filter((s) => s.id !== show.id));
      toast.success("Evento eliminado");
    } catch {
      toast.error("No se pudo eliminar el evento");
    }
  }

  function isPastDate(show: LiveShow): boolean {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const eventDate = new Date(`${show.date}T00:00:00`);
    return eventDate < today;
  }

  const timeFilteredShows = shows.filter((s) => {
    if (timeFilter === "all") return true;
    // "Pendientes de cierre": realizados cuya caja falta cerrar o firmar.
    if (timeFilter === "closing") return Boolean(s.closingStatus) && s.closingStatus!.state !== "firmado";
    const past = isPastDate(s);
    // Bajo "Próximos" se sigue viendo un evento pasado si todavia necesita
    // confirmación -- sigue pendiente de resolver, esconderlo seria peor.
    if (timeFilter === "upcoming") return !past || needsConfirmation(s);
    return past;
  });

  const filteredShows = timeFilteredShows
    .filter((s) => filterStatus === "all" || s.status === filterStatus)
    .filter((s) => filterTour === "all" || s.tour === filterTour)
    // El API ya devuelve todo ascendente (mas antiguo primero). Para
    // "Próximos" eso es lo que se quiere (lo que viene ahora, arriba).
    // Para "Pasados"/"Todos" se invierte: lo más reciente arriba, lo más
    // antiguo al final -- es como se espera navegar un historial.
    .sort((a, b) => (timeFilter === "upcoming" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));

  const pendingClosingCount = shows.filter((s) => s.closingStatus && s.closingStatus.state !== "firmado").length;

  const availableTours = [...new Set(shows.map((s) => s.tour).filter(Boolean) as string[])].sort();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Eventos</h1>
          <p className="text-muted-foreground">
            {isAllProjects || !activeProject ? "Todos los proyectos" : `Proyecto: ${activeProject.name}`}
          </p>
        </div>
        <div className="flex-wrap flex items-center gap-2">
          <Link href="/analytics/eventos" className={buttonVariants({ variant: "outline" })}>
            <BarChart2 className="h-4 w-4 mr-1.5" />
            Ver en Métricas
          </Link>
          <Button
            className="cursor-pointer"
            disabled={isAllProjects}
            title={isAllProjects ? "Selecciona un proyecto para crear un evento" : undefined}
            onClick={() => {
              if (isAllProjects) {
                toast.warning("Selecciona un proyecto para crear un evento");
                return;
              }
              setEditingShow(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Nuevo evento
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Button
          size="sm"
          variant={timeFilter === "upcoming" ? "default" : "outline"}
          className="cursor-pointer"
          onClick={() => setTimeFilter("upcoming")}
        >
          Próximos
        </Button>
        <Button
          size="sm"
          variant={timeFilter === "past" ? "default" : "outline"}
          className="cursor-pointer"
          onClick={() => setTimeFilter("past")}
        >
          Pasados
        </Button>
        <Button
          size="sm"
          variant={timeFilter === "all" ? "default" : "outline"}
          className="cursor-pointer"
          onClick={() => setTimeFilter("all")}
        >
          Todos
        </Button>
        <Button
          size="sm"
          variant={timeFilter === "closing" ? "default" : "outline"}
          className="cursor-pointer"
          onClick={() => setTimeFilter("closing")}
        >
          Pendientes de cierre
          {pendingClosingCount > 0 && (
            <span className="ml-1.5 rounded-full bg-red-100 text-red-700 px-1.5 text-xs font-semibold">
              {pendingClosingCount}
            </span>
          )}
        </Button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Button
          size="sm"
          variant={filterStatus === "all" ? "default" : "outline"}
          className="cursor-pointer"
          onClick={() => setFilterStatus("all")}
        >
          Todos
        </Button>
        {(Object.keys(STATUS_CONFIG) as ShowStatus[]).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={filterStatus === s ? "default" : "outline"}
            className="cursor-pointer"
            onClick={() => setFilterStatus(s)}
          >
            {STATUS_CONFIG[s].label}
          </Button>
        ))}
        {availableTours.length > 0 && (
          <Select value={filterTour} onValueChange={(v) => setFilterTour(v ?? "all")}>
            <SelectTrigger className="h-8 w-auto cursor-pointer">
              <SelectValue>{filterTour === "all" ? "Todas las giras" : filterTour}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las giras</SelectItem>
              {availableTours.map((t) => (
                <SelectItem key={t} value={t}>{t}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-24 bg-muted rounded-lg animate-pulse" />)}
        </div>
      ) : loadError ? (
        <LoadErrorState message={loadError} onRetry={loadShows} />
      ) : filteredShows.length === 0 ? (
        <EmptyState
          icon={Mic2}
          title="Sin eventos"
          description="Crea un evento suelto, o marca un deal como 'Es un evento' para armarlo automáticamente al ganarlo."
        />
      ) : (
        <div className="space-y-3">
          {filteredShows.map((show) => {
            const utilidadCents = (show.fee ?? 0) + (show.ticketIncome ?? 0) - (show.expenses ?? 0);
            const hasMoney = (show.fee ?? 0) !== 0 || (show.ticketIncome ?? 0) !== 0 || (show.expenses ?? 0) !== 0;

            return (
              <Card key={show.id} className="group">
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <Link href={`/eventos/${show.id}`} className="font-medium hover:underline">
                        {show.name}
                      </Link>
                      <Badge variant="secondary" className={`text-xs ${getStatusConfig(show.status).className}`}>
                        {getStatusConfig(show.status).label}
                      </Badge>
                      {show.closingStatus && <ClosingStatusBadge showId={show.id} status={show.closingStatus} />}
                      {show.projectName && (
                        <Badge variant="outline" className="text-xs">{show.projectName}</Badge>
                      )}
                      {show.tour && (
                        <Badge variant="outline" className="text-xs bg-purple-50 text-purple-700 dark:bg-purple-950/30 dark:text-purple-400">
                          {show.tour}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
                      <span className="capitalize">{formatDate(show.date)}</span>
                      {show.eventTime && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {show.eventTime}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {show.venue}
                        {show.city ? `, ${show.city}` : ""}
                      </span>
                      {show.dealTitle && (
                        <span className="flex items-center gap-1">
                          <LinkIcon className="h-3.5 w-3.5" />
                          {show.dealTitle}
                        </span>
                      )}
                    </div>
                    {show.notes && <p className="text-sm text-muted-foreground mt-1.5">{show.notes}</p>}

                    {needsConfirmation(show) && (
                      <div className="mt-2 flex items-center gap-2 rounded-md bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1.5">
                        <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                          Ya pasó la fecha -- ¿se realizó?
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-xs px-2 cursor-pointer"
                          disabled={confirmingId === show.id}
                          onClick={() => handleConfirm(show, "realizado")}
                        >
                          Sí, se hizo
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-xs px-2 cursor-pointer"
                          disabled={confirmingId === show.id}
                          onClick={() => handleConfirm(show, "cancelado")}
                        >
                          No, se canceló
                        </Button>
                      </div>
                    )}

                    {show.status === "realizado" && (
                      <button
                        onClick={() => handleCopyRatingLink(show)}
                        className="mt-2 flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer"
                      >
                        <Star className="h-3 w-3" />
                        Copiar link para que califiquen el evento
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto shrink-0">
                    {show.financialsUntracked ? (
                      <div className="text-right">
                        <p className="text-sm font-semibold text-muted-foreground italic">Sin información</p>
                        <p className="text-xs text-muted-foreground">utilidad</p>
                      </div>
                    ) : hasMoney ? (
                      <div className="text-right">
                        <p
                          className={`text-sm font-semibold ${
                            utilidadCents >= 0
                              ? "text-green-700 dark:text-green-400"
                              : "text-red-700 dark:text-red-400"
                          }`}
                        >
                          {formatCents(utilidadCents) ?? CLP.format(0)}
                        </p>
                        <p className="text-xs text-muted-foreground">utilidad</p>
                      </div>
                    ) : null}
                    <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button aria-label={`Editar evento ${show.name}`}
                        onClick={() => {
                          if (isAllProjects) {
                            toast.warning("Selecciona el proyecto de este evento para editarlo");
                            return;
                          }
                          setEditingShow(show);
                          setFormOpen(true);
                        }}
                        className="text-muted-foreground hover:text-foreground cursor-pointer p-1.5"
                        title={isAllProjects ? "Selecciona el proyecto de este evento para editarlo" : "Editar"}
                      >
                        <Pencil aria-hidden="true" className="h-4 w-4" />
                      </button>
                      <button aria-label={`Duplicar evento ${show.name}`}
                        onClick={() => handleDuplicate(show)}
                        disabled={duplicatingId === show.id}
                        className="text-muted-foreground hover:text-foreground cursor-pointer p-1.5 disabled:opacity-50"
                        title="Duplicar"
                      >
                        <Copy aria-hidden="true" className="h-4 w-4" />
                      </button>
                      {canDeleteEvents && (
                        <button aria-label={`Eliminar evento ${show.name}`}
                          onClick={() => handleDelete(show)}
                          className="text-muted-foreground hover:text-destructive cursor-pointer p-1.5"
                          title="Eliminar"
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <EventFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        projects={projects.map((p) => ({ id: p.id, name: p.name }))}
        defaultProjectId={targetProjectId}
        editingShow={editingShow}
        onSaved={loadShows}
      />
    </div>
  );
}
