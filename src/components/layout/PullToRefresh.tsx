"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

// Distancia (ya amortiguada) que hay que tirar para que recargue.
const THRESHOLD = 70;
const MAX_PULL = 110;
// El dedo recorre el doble de lo que baja el indicador.
const RESISTANCE = 0.5;

// Zonas donde un arrastre hacia abajo significa otra cosa: filas
// reordenables y tarjetas de kanban (dnd-kit les pone aria-roledescription),
// campos de texto, sliders, mapas, o cualquier cosa marcada a mano con
// data-no-pull-refresh.
const IGNORE_SELECTOR =
  '[aria-roledescription], [data-no-pull-refresh], input, textarea, select, [contenteditable="true"], [role="slider"], canvas';

// Si el toque empieza dentro de una caja con scroll propio que no está
// arriba de todo, el gesto es de esa caja, no de la página.
function startsInsideScrolledBox(target: Element, scroller: HTMLElement): boolean {
  let el: Element | null = target;
  while (el && el !== scroller) {
    if (el instanceof HTMLElement && el.scrollTop > 0) return true;
    el = el.parentElement;
  }
  return false;
}

// "Tirar para recargar" propio. El nativo del navegador no existe en esta
// app por dos razones: (1) quien scrollea es <main> (AppShell deja el body
// con overflow hidden para que sidebar/header queden fijos) y el navegador
// solo lo activa cuando scrollea el documento; (2) instalada como PWA
// (display: standalone) iOS directamente no lo ofrece.
// Los modales no se ven afectados: van en un portal fuera de <main>, así
// que sus toques nunca llegan a estos listeners.
export function PullToRefresh({ scrollerId }: { scrollerId: string }) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullRef = useRef(0);

  useEffect(() => {
    const scroller = document.getElementById(scrollerId);
    if (!scroller) return;

    let startX = 0;
    let startY = 0;
    let tracking = false;
    let pulling = false;
    let reloading = false;

    const update = (value: number) => {
      pullRef.current = value;
      setPull(value);
    };

    const onStart = (e: TouchEvent) => {
      tracking = false;
      pulling = false;
      if (reloading || e.touches.length !== 1 || scroller.scrollTop > 0) return;
      const target = e.target as Element | null;
      if (!target || target.closest(IGNORE_SELECTOR) || startsInsideScrolledBox(target, scroller)) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    };

    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      if (e.touches.length !== 1) {
        tracking = false;
        update(0);
        return;
      }
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!pulling) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        // Gesto horizontal (tablas anchas, carruseles) o hacia arriba, o
        // algo ya está siendo arrastrado: no es un "tirar para recargar".
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || scroller.scrollTop > 0) {
          tracking = false;
          return;
        }
        pulling = true;
      }
      if (e.cancelable) e.preventDefault();
      update(Math.max(0, Math.min(MAX_PULL, dy * RESISTANCE)));
    };

    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (pulling && pullRef.current >= THRESHOLD) {
        reloading = true;
        setRefreshing(true);
        update(THRESHOLD);
        // Recarga completa: casi todas las pantallas cargan sus datos en
        // el cliente, así que router.refresh() solo no los traería de nuevo.
        window.location.reload();
        return;
      }
      update(0);
    };

    scroller.addEventListener("touchstart", onStart, { passive: true });
    scroller.addEventListener("touchmove", onMove, { passive: false });
    scroller.addEventListener("touchend", onEnd);
    scroller.addEventListener("touchcancel", onEnd);
    return () => {
      scroller.removeEventListener("touchstart", onStart);
      scroller.removeEventListener("touchmove", onMove);
      scroller.removeEventListener("touchend", onEnd);
      scroller.removeEventListener("touchcancel", onEnd);
    };
  }, [scrollerId]);

  if (pull <= 0 && !refreshing) return null;

  const ready = pull >= THRESHOLD;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print pointer-events-none fixed left-0 right-0 top-16 z-20 flex justify-center"
      style={{ transform: `translateY(${pull - 44}px)`, opacity: Math.min(1, pull / 40) }}
    >
      <div
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-full border bg-card shadow-md",
          ready ? "text-primary" : "text-muted-foreground"
        )}
      >
        <RefreshCw
          className={cn("h-5 w-5", refreshing && "animate-spin")}
          style={refreshing ? undefined : { transform: `rotate(${pull * 3}deg)` }}
          aria-hidden="true"
        />
      </div>
      <span className="sr-only">
        {refreshing ? "Recargando" : ready ? "Suelta para recargar" : "Tira para recargar"}
      </span>
    </div>
  );
}
