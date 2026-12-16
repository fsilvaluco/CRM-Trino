"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadErrorState, readLoadError } from "@/components/shared/LoadErrorState";
import { SmartlinkFormDialog, type SmartlinkItem } from "@/components/smartlinks/SmartlinkFormDialog";
import { SmartlinkStatsSheet } from "@/components/smartlinks/SmartlinkStatsSheet";
import { PlatformIcon } from "@/components/smartlinks/PlatformIcon";
import { useProject } from "@/lib/project-context";
import { toast } from "sonner";
import { Link2, Plus, Pencil, Trash2, Copy, BarChart2, Music2 } from "lucide-react";
import { useConfirm } from "@/components/shared/ConfirmProvider";

const LOAD_ERROR_FALLBACK =
  "No se pudieron cargar los smartlinks. Tus datos no se borraron: revisa tu conexión e inténtalo de nuevo.";

export default function SmartlinksPage() {
  const confirm = useConfirm();
  const { activeProject } = useProject();
  const [items, setItems] = useState<SmartlinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SmartlinkItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [viewingStats, setViewingStats] = useState<SmartlinkItem | null>(null);

  const load = useCallback(() => {
    if (!activeProject?.id) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    fetch(`/api/smartlinks?projectId=${activeProject.id}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(await readLoadError(r, LOAD_ERROR_FALLBACK));
        return r.json();
      })
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch((err: unknown) => {
        setItems([]);
        // Un fallo de red llega como TypeError con un mensaje tecnico en ingles.
        setLoadError(err instanceof Error && !(err instanceof TypeError) && err.message ? err.message : LOAD_ERROR_FALLBACK);
      })
      .finally(() => setLoading(false));
  }, [activeProject?.id]);

  useEffect(() => {
    load();
  }, [load]);

  function shortUrl(slug: string) {
    return `${window.location.origin}/s/${slug}`;
  }

  async function handleCopy(slug: string) {
    const url = shortUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado");
    } catch {
      toast.info(url);
    }
  }

  async function handleDelete(item: SmartlinkItem) {
    if (!(await confirm({ title: `¿Eliminar el smartlink "${item.title}"?`, description: "Si ya lo compartiste en algún lado, dejará de funcionar. Esta acción no se puede deshacer.", confirmLabel: "Eliminar smartlink", destructive: true }))) return;
    setDeletingId(item.id);
    try {
      const res = await fetch(`/api/smartlinks/${item.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success("Smartlink eliminado");
      load();
    } catch {
      toast.error("No se pudo eliminar");
    } finally {
      setDeletingId(null);
    }
  }

  if (!activeProject) {
    return (
      <EmptyState
        icon={Link2}
        title="Elige un proyecto"
        description="Los smartlinks son por proyecto -- selecciona uno arriba para ver o crear los suyos."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Smartlinks</h1>
          <p className="text-muted-foreground">
            Una página con un botón por plataforma (Spotify, Apple Music, etc.) para un mismo lanzamiento --
            cuenta vistas y qué plataforma toca cada quien. Crea uno tipo <strong>RRSS</strong> para la bio de
            Instagram y otro tipo <strong>Ventas</strong> con todos los links para pegar en el correo de cierre.
          </p>
        </div>
        <Button onClick={() => { setEditing(null); setFormOpen(true); }} className="cursor-pointer">
          <Plus className="h-4 w-4 mr-1.5" />
          Nuevo Smartlink
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 bg-muted rounded-lg animate-pulse" />
          ))}
        </div>
      ) : loadError ? (
        <LoadErrorState message={loadError} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Link2}
          title="Sin smartlinks todavía"
          description="Crea el primero para un lanzamiento -- un link con botones a Spotify, Apple Music, etc."
          actionLabel="Nuevo Smartlink"
          onAction={() => { setEditing(null); setFormOpen(true); }}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <Card key={item.id}>
              <CardContent className="p-4 space-y-3">
                <div className="flex gap-3">
                  <div className="h-16 w-16 shrink-0 rounded-lg overflow-hidden bg-muted flex items-center justify-center">
                    {item.coverImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.coverImageUrl} alt={item.title} className="w-full h-full object-cover" />
                    ) : (
                      <Music2 className="h-6 w-6 text-muted-foreground/40" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium truncate" title={item.title}>{item.title}</p>
                      <Badge variant={item.purpose === "rrss" ? "outline" : "secondary"} className="text-[10px] px-1.5 py-0 shrink-0">
                        {item.purpose === "rrss" ? "RRSS" : "Ventas"}
                      </Badge>
                    </div>
                    {item.artistName && <p className="text-xs text-muted-foreground truncate">{item.artistName}</p>}
                    <button
                      onClick={() => handleCopy(item.slug)}
                      className="text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      title="Copiar link"
                    >
                      <Copy className="h-3 w-3 shrink-0" />
                      <span className="truncate">/s/{item.slug}</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {item.links.slice(0, 6).map((l) => (
                    <div key={l.id} className="p-1 rounded bg-muted" title={l.platform}>
                      <PlatformIcon platformKey={l.platform} size={12} />
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => setViewingStats(item)}
                  className="w-full flex items-center justify-between text-xs text-muted-foreground border-t pt-2 cursor-pointer hover:text-foreground"
                  title="Ver estadísticas"
                >
                  <Badge variant="secondary" className="text-xs">
                    <BarChart2 className="h-3 w-3 mr-1" />
                    {item.viewCount} vistas · {item.clickCount} clicks
                  </Badge>
                </button>

                <div className="flex items-center gap-1 pt-1">
                  <Button size="sm" variant="outline" className="h-7 text-xs cursor-pointer flex-1" onClick={() => window.open(shortUrl(item.slug), "_blank")}>
                    Ver página
                  </Button>
                  <Button aria-label={`Editar smartlink ${item.title}`} size="sm" variant="ghost" className="h-7 w-7 p-0 cursor-pointer" onClick={() => { setEditing(item); setFormOpen(true); }} title="Editar">
                    <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                  </Button>
                  <Button aria-label={`Eliminar smartlink ${item.title}`}
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-destructive"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item)}
                    title="Eliminar"
                  >
                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <SmartlinkFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={load}
        projectId={activeProject.id}
        editing={editing}
      />
      <SmartlinkStatsSheet item={viewingStats} onClose={() => setViewingStats(null)} />
    </div>
  );
}
