"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";

// Marco de la vista del viajero: sin menu del CRM, pensado para el telefono.
export function CrewShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { signOut } = useAuth();
  const router = useRouter();

  async function logout() {
    await signOut();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen w-full bg-background">
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold leading-tight">{title}</h1>
            {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <Button size="sm" variant="ghost" onClick={logout} className="cursor-pointer">
            <LogOut className="h-4 w-4" /> Salir
          </Button>
        </div>
      </header>
      <main id="contenido-principal" className="mx-auto max-w-2xl px-4 py-4 pb-16">
        {children}
      </main>
    </div>
  );
}
