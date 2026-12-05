"use client";

import { useState } from "react";
import { Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/shared/ConfirmProvider";
import { apiJson } from "@/components/tours/itinerary-labels";
import { daysAgo } from "@/components/tours/labels";
import type { TourPerson } from "@/types/tour-itinerary";

interface Credentials {
  email: string;
  password: string;
}

function lastSeen(iso: string | null): string {
  const ago = daysAgo(iso);
  if (ago === null) return "Todavía no entra";
  return ago === 0 ? "Entró hoy" : `Entró hace ${ago} d`;
}

// Personas que viajan: se les crea una cuenta que solo abre /mi-gira.
// Reciben una invitacion por correo y entran con un codigo (/acceso-gira).
// "Generar clave" queda de respaldo: la clave se muestra una sola vez.
export function TourPeoplePanel({
  tourId,
  people,
  canEdit,
  onChanged,
}: {
  tourId: string;
  people: TourPerson[];
  canEdit: boolean;
  onChanged: () => void;
}) {
  const confirm = useConfirm();
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [roleLabel, setRoleLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [credentials, setCredentials] = useState<Credentials | null>(null);

  async function add() {
    setSaving(true);
    try {
      const d = await apiJson(`/api/giras/${tourId}/personas`, "POST", { email, fullName, roleLabel });
      setAdding(false);
      setEmail("");
      setFullName("");
      setRoleLabel("");
      if (d.password) setCredentials({ email: d.email, password: d.password });
      else if (d.invited) toast.success("Le enviamos la invitación a su correo. Entra con un código, sin clave.");
      else if (d.crewOnly) toast.error("Quedó en la gira, pero no se pudo enviar la invitación. Avísale que entre en /acceso-gira con su correo.");
      else toast.success("Esa persona es del equipo: entra con su clave de siempre.");
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword(p: TourPerson) {
    if (!(await confirm({ title: `¿Generar una clave nueva para ${p.name}?`, description: "La clave actual deja de funcionar.", confirmLabel: "Generar clave", destructive: false }))) return;
    try {
      const d = await apiJson(`/api/giras/${tourId}/personas/${p.id}/clave`, "POST");
      setCredentials({ email: d.email ?? p.email ?? "", password: d.password });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function remove(p: TourPerson) {
    if (!(await confirm({ title: `¿Sacar a ${p.name} de la gira?`, description: "Deja de ver el itinerario y el muro.", confirmLabel: "Sacar" }))) return;
    try {
      await apiJson(`/api/giras/${tourId}/personas/${p.id}`, "DELETE");
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function copyCredentials() {
    if (!credentials) return;
    const text = `Tu acceso al itinerario de la gira:\n${window.location.origin}/acceso-gira\nUsuario: ${credentials.email}\nClave: ${credentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copiado");
    } catch {
      toast.error("No se pudo copiar. Selecciona el texto a mano.");
    }
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Quiénes viajan</h3>
          <p className="text-xs text-muted-foreground">Ven el itinerario y el muro. No ven venta, auspicios ni presupuesto.</p>
        </div>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)} className="cursor-pointer">
            <Plus className="h-4 w-4" /> Agregar persona
          </Button>
        )}
      </div>

      {people.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Todavía no hay nadie. Agrega a los músicos y al equipo que viaja.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {p.name}
                  {p.roleLabel && <span className="font-normal text-muted-foreground"> · {p.roleLabel}</span>}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {p.email} · {p.crewOnly ? "Cuenta solo de gira" : "Equipo de Artist Pro"} · {lastSeen(p.lastSeenAt)}
                </p>
              </div>
              {canEdit && (
                <div className="flex gap-1">
                  {p.crewOnly && (
                    <Button size="icon-sm" variant="ghost" onClick={() => resetPassword(p)} aria-label={`Generar clave nueva para ${p.name}`} title="Generar clave (respaldo si no le llega el código)" className="cursor-pointer">
                      <KeyRound className="h-4 w-4" />
                    </Button>
                  )}
                  <Button size="icon-sm" variant="ghost" onClick={() => remove(p)} aria-label={`Sacar a ${p.name} de la gira`} title="Sacar de la gira" className="cursor-pointer">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding && (
        <Dialog open onOpenChange={(v) => !v && setAdding(false)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Agregar persona a la gira</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="tp-email">Correo (será su usuario)</Label>
                <Input id="tp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tp-name">Nombre y apellido</Label>
                <Input id="tp-name" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tp-role">Rol en la gira (opcional)</Label>
                <Input id="tp-role" value={roleLabel} onChange={(e) => setRoleLabel(e.target.value)} placeholder="Baterista, sonidista, road manager…" />
              </div>
              <p className="text-xs text-muted-foreground">Le llega una invitación a ese correo. Para entrar pide un código que se envía solo a esa casilla: nadie más puede usar la invitación.</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setAdding(false)} className="cursor-pointer">Cancelar</Button>
                <Button onClick={add} disabled={!email.trim() || saving} className="cursor-pointer">Agregar</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {credentials && (
        <Dialog open onOpenChange={(v) => !v && setCredentials(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Acceso creado</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Copia estos datos ahora: la clave no se vuelve a mostrar. Si se pierde, genera una nueva.</p>
              <dl className="space-y-1 rounded-lg bg-muted p-3 text-sm">
                <div className="flex gap-2"><dt className="w-16 text-muted-foreground">Usuario</dt><dd className="break-all font-medium">{credentials.email}</dd></div>
                <div className="flex gap-2"><dt className="w-16 text-muted-foreground">Clave</dt><dd className="font-mono font-medium select-all">{credentials.password}</dd></div>
              </dl>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={copyCredentials} className="cursor-pointer">
                  <Copy className="h-4 w-4" /> Copiar mensaje
                </Button>
                <Button onClick={() => setCredentials(null)} className="cursor-pointer">Listo</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
