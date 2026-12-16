"use client";

import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";

interface NotificationsContextValue {
  unseenCounts: Record<string, number>;
  markSeen: (moduleKey: string) => void;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

const POLL_INTERVAL_MS = 30_000;

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [unseenCounts, setUnseenCounts] = useState<Record<string, number>>({});

  const refresh = useCallback(async () => {
    if (!user) {
      setUnseenCounts({});
      return;
    }
    try {
      const res = await fetch("/api/notifications/unseen-counts");
      if (!res.ok) return;
      const data = await res.json();
      setUnseenCounts(data ?? {});
    } catch {
      // silencioso -- un fallo de polling no debe interrumpir la app
    }
  }, [user]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- primer poll al montar; el patron es intencional
    refresh();
    // Solo se consulta con la pestana a la vista. Una pestana olvidada en
    // segundo plano hacia 2.880 llamadas al dia sin que nadie mirara los
    // puntos rojos; al volver a ella se consulta de inmediato.
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // Marca un modulo como visto: limpia el punto rojo localmente al instante
  // (no esperar el proximo poll) y avisa al backend en paralelo.
  const markSeen = useCallback((moduleKey: string) => {
    setUnseenCounts((prev) => ({ ...prev, [moduleKey]: 0 }));
    fetch("/api/notifications/mark-seen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ module: moduleKey }),
    }).catch(() => {
      // si falla, el proximo poll (30s) vuelve a mostrar el punto -- aceptable
    });
  }, []);

  return (
    <NotificationsContext.Provider value={{ unseenCounts, markSeen }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications debe usarse dentro de NotificationsProvider");
  return ctx;
}
