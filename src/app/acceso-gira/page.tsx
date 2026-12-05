"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const RESEND_SECONDS = 60;

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Algo falló. Intenta de nuevo.");
  return data;
}

// Ingreso de quienes viajan en una gira: correo + codigo de 6 digitos que
// llega a ese correo. No hay clave ni enlace que abra la sesion por si solo.
export default function TourAccessPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  // El correo de invitacion trae ?correo= para no tener que escribirlo.
  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get("correo");
    if (fromLink) setEmail(fromLink);
  }, []);

  useEffect(() => {
    if (!loading && user) router.replace("/mi-gira");
  }, [user, loading, router]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await post("/api/acceso-gira/codigo", { email });
      setStep("code");
      setCode("");
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { tokenHash } = await post("/api/acceso-gira/verificar", { email, code });
      const { error: sessionError } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
      if (sessionError) throw new Error("No se pudo abrir la sesión. Pide un código nuevo.");
      router.replace("/mi-gira");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (loading) return null;

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-white px-6 py-12 text-slate-900 auth-light-theme">
      <div className="w-full max-w-sm">
        <img src="/logo-full.png" alt="Artist Pro" className="h-8 mb-10" />
        <h1 className="text-2xl font-bold tracking-tight text-[#14162B] mb-1">Tu gira</h1>

        {step === "email" ? (
          <form onSubmit={sendCode} className="space-y-4">
            <p className="text-sm text-muted-foreground mb-6">
              Escribe el correo con el que te invitaron y te enviamos un código para entrar.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="ag-email" className="sr-only">Correo electrónico</Label>
              <Input id="ag-email" type="email" placeholder="Correo electrónico" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email" className="h-11 px-3.5" />
            </div>
            {error && <p role="alert" className="text-sm text-destructive text-center">{error}</p>}
            <Button type="submit" className="w-full h-11 cursor-pointer" disabled={busy}>
              {busy ? "Enviando..." : "Enviarme el código"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <p className="text-sm text-muted-foreground mb-6">
              Si <span className="font-medium text-[#14162B] break-all">{email}</span> está invitado a una gira, acaba de llegarle un código de 6 dígitos. Revisa también la carpeta de correo no deseado.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="ag-code" className="sr-only">Código de 6 dígitos</Label>
              <Input
                id="ag-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                required
                autoFocus
                className="h-12 text-center text-2xl tracking-[0.4em] font-semibold"
              />
            </div>
            {error && <p role="alert" className="text-sm text-destructive text-center">{error}</p>}
            <Button type="submit" className="w-full h-11 cursor-pointer" disabled={busy || code.length !== 6}>
              {busy ? "Entrando..." : "Entrar"}
            </Button>
            <div className="flex items-center justify-between text-xs">
              <button type="button" onClick={() => { setStep("email"); setError(null); }} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground cursor-pointer">
                <ArrowLeft className="h-3.5 w-3.5" /> Cambiar correo
              </button>
              <button type="button" onClick={() => sendCode()} disabled={wait > 0 || busy} className="text-[#4338CA] hover:underline disabled:text-muted-foreground disabled:no-underline cursor-pointer disabled:cursor-default">
                {wait > 0 ? `Enviar otro en ${wait} s` : "Enviar otro código"}
              </button>
            </div>
          </form>
        )}

        <p className="text-center text-xs text-muted-foreground mt-10">
          ¿Eres del equipo de Artist Pro?{" "}
          <Link href="/login" className="text-[#4338CA] hover:underline">Entra con tu contraseña</Link>
        </p>
      </div>
    </div>
  );
}
