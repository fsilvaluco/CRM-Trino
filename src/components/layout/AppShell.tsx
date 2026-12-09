"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { getSafeNextPath } from "@/lib/safe-next";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { AutoRequestPushPermission } from "@/components/layout/AutoRequestPushPermission";
import { PullToRefresh } from "@/components/layout/PullToRefresh";

// "/oauth/consent" es la pantalla de autorizacion OAuth (conectar Claude):
// se muestra sin el chrome de la app y resuelve su propia sesion en el
// servidor (redirige a /login?next=... si hace falta).
const PUBLIC_PATHS = ["/login", "/acceso-gira", "/auth/activate", "/forgot-password", "/reset-password", "/oauth/consent"];
// "/s/" son los Smartlinks (pagina publica /s/{slug}) -- sin esto, cualquiera
// sin sesion que abre el link (el caso de uso completo: mandarlo por correo a
// alguien que no tiene cuenta en el CRM) cae en el login en vez de ver la
// pagina.
// "/firmar/" es la firma externa del cierre de caja (migracion 099): el
// cliente de un evento que no es proyecto de la cartera, y que por lo tanto
// nunca va a tener cuenta, entra con el token del link.
// "/escucha/" son las Preescuchas (pagina publica /escucha/{slug}): la abre
// prensa sin cuenta para oir un lanzamiento antes de que salga.
const PUBLIC_PREFIXES = ["/rate/", "/embed/", "/e/", "/d/", "/s/", "/firmar/", "/escucha/"];
const GUEST_ONLY_PATHS = ["/login", "/forgot-password"];
// "/acceso-gira" (ingreso con codigo de quienes viajan) redirige sola a /mi-gira cuando ya hay sesion.
// "/mi-gira" es la vista del viajero (itinerario de gira): exige sesion, pero
// se muestra sin el menu del CRM. Las cuentas que solo existen para una gira
// (sin organizacion) viven ahi: si abren cualquier otra pantalla se las
// devuelve a /mi-gira.
const CREW_HOME = "/mi-gira";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, orgRole } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isPublic = PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
  const isGuestOnly = GUEST_ONLY_PATHS.includes(pathname);
  // La raiz del dominio es especial: sin sesion muestra la landing publica
  // (sin chrome de la app), CON sesion muestra el Dashboard normal -- no
  // es "publica" en el sentido de las demas (login, etc.), porque su
  // contenido depende de si hay usuario o no.
  const isLandingRoot = pathname === "/";
  const isCrewView = pathname === CREW_HOME || pathname.startsWith(`${CREW_HOME}/`);

  // Cuenta solo de gira = con sesion y sin organizacion. `orgRole` puede
  // venir null por un error pasajero, asi que se confirma con el servidor
  // antes de sacar a alguien del CRM. null = todavia no se sabe.
  const [crewCheck, setCrewCheck] = useState<{ userId: string; crewOnly: boolean } | null>(null);
  const needsCrewCheck = Boolean(user) && !loading && orgRole === null && !isPublic;
  const crewOnly = user && crewCheck?.userId === user.id ? crewCheck.crewOnly : null;

  useEffect(() => {
    if (!needsCrewCheck || !user || crewCheck?.userId === user.id) return;
    let cancelled = false;
    fetch("/api/mi-gira", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && setCrewCheck({ userId: user.id, crewOnly: Boolean(d?.crewOnly) }))
      .catch(() => !cancelled && setCrewCheck({ userId: user.id, crewOnly: false }));
    return () => {
      cancelled = true;
    };
  }, [needsCrewCheck, user, crewCheck]);

  useEffect(() => {
    if (needsCrewCheck && crewOnly && !isCrewView) router.replace(CREW_HOME);
  }, [needsCrewCheck, crewOnly, isCrewView, router]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("sidebar-collapsed") === "true";
  });

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("sidebar-collapsed", String(next));
      return next;
    });
  }, []);

  useEffect(() => {
    if (!loading && !user && !isPublic && !isLandingRoot) {
      // Quien abre un aviso de su gira sin sesion entra con codigo, no con clave.
      router.replace(isCrewView ? "/acceso-gira" : "/login");
      return;
    }

    if (!loading && user && isGuestOnly) {
      router.replace(getSafeNextPath(window.location.search));
      return;
    }

    if (!loading && user && !isPublic && pathname !== "/auth/activate") {
      void (async () => {
        const { data: memberships } = await supabase
          .from("organization_members")
          .select("status")
          .eq("user_id", user.id)
          .limit(1);

        const hasPending = (memberships ?? []).some((m) => m.status === "pending");
        if (hasPending) {
          router.replace("/auth/activate");
        }
      })();
    }
  }, [user, loading, isPublic, isGuestOnly, isLandingRoot, isCrewView, pathname, router]);

  // El body no debe tener scroll propio mientras se muestra el shell
  // autenticado -- "main" es el UNICO contenedor que scrollea. Sin esto,
  // si algun contenido (ej. un Select/Popover mal posicionado) empuja el
  // documento mas alto que el viewport, aparece un segundo scrollbar a
  // nivel de pagina y el layout se corta raro. En paginas publicas (login,
  // etc.) no se toca, porque esas usan su propio min-h-screen sin este
  // shell.
  useEffect(() => {
    if (isPublic || isCrewView || (isLandingRoot && !user)) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isPublic, isCrewView, isLandingRoot, user]);

  // Página pública (login), o la raíz sin sesión (landing): solo renderiza
  // el children sin chrome.
  if (isPublic || (isLandingRoot && !user)) {
    return <>{children}</>;
  }

  // Cargando sesión inicial sin usuario conocido: spinner centrado
  if (loading && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-6 w-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  // No autenticado: no renderiza nada (el useEffect redirige)
  if (!user) return null;

  // Vista del viajero: trae su propio marco (CrewShell), sin sidebar.
  if (isCrewView) return <>{children}</>;

  // Sin organizacion y todavia sin confirmar (o confirmada como cuenta de
  // gira y redirigiendo): no se pinta el CRM ni por un instante.
  if (needsCrewCheck && crewOnly !== false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-6 w-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  // Autenticado: layout completo con sidebar fijo y contenido aislado
  return (
    <div className="flex h-screen w-screen overflow-hidden">
      {/* Primer elemento enfocable: permite saltar la navegacion con teclado */}
      <a
        href="#contenido-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        Saltar al contenido
      </a>
      <AutoRequestPushPermission />
      <PullToRefresh scrollerId="contenido-principal" />
      <Sidebar collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header />
        <main
          id="contenido-principal"
          tabIndex={-1}
          className="flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-6 pb-20 md:pb-6 bg-background outline-none"
        >
          {children}
        </main>
      </div>
      <MobileBottomNav />
    </div>
  );
}
