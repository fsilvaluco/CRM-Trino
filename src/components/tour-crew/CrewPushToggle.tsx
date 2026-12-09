"use client";

import { Bell, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePushNotifications } from "@/lib/use-push-notifications";

// Invita a activar las notificaciones en este telefono. Desaparece cuando ya
// estan activas o el navegador no las soporta; los avisos por correo llegan igual.
export function CrewPushToggle() {
  const { status, busy, enable } = usePushNotifications();
  if (status !== "off") return null;

  return (
    <div className="mb-3 flex items-center gap-3 rounded-xl border bg-muted/40 px-3 py-2">
      <Bell className="h-4 w-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-xs text-muted-foreground">
        Activa los avisos para enterarte en este teléfono cuando cambie el itinerario.
      </p>
      <Button size="sm" variant="outline" onClick={() => enable()} disabled={busy} className="cursor-pointer">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Activar"}
      </Button>
    </div>
  );
}
