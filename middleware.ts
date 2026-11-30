import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { checkRateLimit, type RateLimitResult } from "@/lib/rate-limit";
import { getBearerToken, hasAuthCredentials } from "@/lib/rate-limit-identity";
import { getClientIp as clientIp } from "@/lib/client-ip";

// Rutas publicas/anonimas -- el vector de abuso mas directo (spam de leads,
// fuerza bruta de login). Limite mas estricto que el resto de /api/*.
// /api/public/firma expone un flujo de firma a cualquiera con el link:
// pedir codigo al correo y probarlo. El limite por link (cooldown de envio,
// 5 intentos por codigo) vive en las rutas; esto es el techo por IP.
// /api/public/promo (cupos de la promo en la landing) queda a proposito en el
// limite por defecto: es solo lectura y la landing lo consulta en cada visita.
// /api/public/testimonials: envio de testimonios con codigo al correo y
// links de moderacion. El listado publico (GET exacto de la raiz) queda en
// el limite normal: lo pide cada visita del sitio y va cacheado en CDN.
const STRICT_RATE_LIMIT_PREFIXES = [
  "/api/webhook",
  "/api/auth",
  "/api/public/firma",
  "/api/leads/ingest",
  "/api/public/testimonials",
];

function isStrictRateLimited(pathname: string, method: string): boolean {
  if (method === "GET" && pathname.replace(/\/+$/, "") === "/api/public/testimonials") return false;
  return STRICT_RATE_LIMIT_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

const PUBLIC_PATHS = new Set([
  "/login",
  "/forgot-password",
  "/reset-password",
  "/auth/activate",
  "/auth/callback",
  "/sin-acceso",
  // Webhook de Meta Lead Ads: lo llama Meta sin sesion (lo protege la firma
  // X-Hub-Signature-256). /api/* nunca pasa por el gate de sesion de abajo,
  // queda listado para dejar explicito que es publico. Va en el limite
  // normal (no el estricto) para no cortar rafagas de Meta.
  "/api/leads/meta-webhook",
]);

const ADMIN_ONLY_PREFIXES = ["/settings/team", "/settings/project", "/settings/org"];

// Dominio corto opcional para los QR/Smartlinks (ej. "artspr.cl") -- si
// esta configurado y el Host de la request calza, "artspr.cl/abc123" se
// reescribe por dentro a "/q/abc123" o "/s/abc123" segun de cual de las dos
// tablas sea el slug (QR y Smartlink comparten el mismo namespace, ver
// src/lib/short-slug.ts). Sin la variable de entorno configurada, esto no
// hace nada -- artistpro.app sigue igual.
const SHORT_LINK_DOMAINS = (process.env.SHORT_LINK_DOMAINS ?? "")
  .split(",")
  .map((d) => d.trim().toLowerCase())
  .filter(Boolean);

async function resolveShortSlugPrefix(slug: string): Promise<"/q" | "/s" | null> {
  const supabase = createAdminClient();
  const [qr, smartlink] = await Promise.all([
    supabase.from("qr_codes").select("id").eq("slug", slug).maybeSingle(),
    supabase.from("smartlinks").select("id").eq("slug", slug).maybeSingle(),
  ]);
  if (qr.data) return "/q";
  if (smartlink.data) return "/s";
  return null;
}

function tooManyRequests(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    { success: false, error: "Demasiadas solicitudes. Intenta de nuevo en un momento." },
    {
      status: 429,
      headers: {
        "Retry-After": Math.max(0, Math.ceil((result.reset - Date.now()) / 1000)).toString(),
      },
    }
  );
}

export async function middleware(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").toLowerCase().split(":")[0];
  if (SHORT_LINK_DOMAINS.includes(host)) {
    const url = request.nextUrl.clone();
    if (url.pathname === "/" || url.pathname === "") {
      url.hostname = process.env.NEXT_PUBLIC_SITE_URL
        ? new URL(process.env.NEXT_PUBLIC_SITE_URL).hostname
        : "artistpro.app";
      return NextResponse.redirect(url);
    }
    const slug = url.pathname.slice(1);
    // Default a /q si no se encuentra en ninguna tabla -- esa ruta ya sabe
    // manejar un slug inexistente (redirige a "/" en vez de tirar error).
    const prefix = (await resolveShortSlugPrefix(slug)) ?? "/q";
    url.pathname = `${prefix}${url.pathname}`;
    return NextResponse.rewrite(url);
  }

  // Limite de solicitudes para /api/* (ver src/lib/rate-limit.ts). Lo que se
  // puede decidir solo con la IP se resuelve aca, antes de tocar Supabase;
  // las solicitudes que traen credenciales se terminan de contar mas abajo,
  // por usuario, una vez verificada la sesion.
  const pathnameForRateLimit = request.nextUrl.pathname;
  const ip = clientIp(request);
  let countByUser = false;
  if (pathnameForRateLimit.startsWith("/api")) {
    const isStrict = isStrictRateLimited(pathnameForRateLimit, request.method);
    countByUser = !isStrict && hasAuthCredentials(request);
    const result = isStrict
      ? await checkRateLimit(`${ip}:strict`, "strict")
      : countByUser
        ? await checkRateLimit(ip, "ipCeiling")
        : await checkRateLimit(`${ip}:default`, "anonymous");
    if (!result.success) return tooManyRequests(result);
  }

  const response = NextResponse.next({ request });

  // Solo refresca la sesión — el redirect lo maneja cada página con requireAuth()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // Refresca el token si está por vencer (no hace redirect)
  await supabase.auth.getSession();

  if (countByUser) {
    // getClaims verifica la firma del token (no solo lo decodifica), asi que
    // nadie puede inventarse un usuario para estrenar cupo. Con sesion valida
    // se cuenta por usuario; si no, cae al limite anonimo por IP.
    let userId: string | undefined;
    try {
      const { data: claimsData } = await supabase.auth.getClaims(getBearerToken(request) ?? undefined);
      userId = claimsData?.claims?.sub;
    } catch {
      // Credencial que ni siquiera es un token valido (ej. el secreto de un
      // cron en Authorization): se trata como anonima.
    }
    const result = userId
      ? await checkRateLimit(userId, "user")
      : await checkRateLimit(`${ip}:default`, "anonymous");
    if (!result.success) {
      // Se conservan las cookies que haya renovado getSession(): si se
      // perdieran, el navegador quedaria con un refresh token ya usado.
      const limited = tooManyRequests(result);
      response.cookies.getAll().forEach((cookie) => limited.cookies.set(cookie));
      return limited;
    }
  }

  const pathname = request.nextUrl.pathname;
  const isApiRoute = pathname.startsWith("/api");
  const isPublicRoute = PUBLIC_PATHS.has(pathname);

  // Pending users must complete activation before entering app pages.
  if (!isApiRoute && !isPublicRoute) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: memberships } = await supabase
        .from("organization_members")
        .select("status")
        .eq("user_id", user.id)
        .limit(1);

      const hasPending = (memberships ?? []).some((m) => m.status === "pending");
      if (hasPending) {
        return NextResponse.redirect(new URL("/auth/activate", request.url));
      }

      const needsAdmin = ADMIN_ONLY_PREFIXES.some((prefix) => pathname.startsWith(prefix));
      if (needsAdmin) {
        const { data: roleRows, error: roleError } = await supabase
          .from("organization_members")
          .select("role")
          .eq("user_id", user.id)
          .in("role", ["owner", "admin"])
          .limit(1);

        if (roleError) {
          console.error("[middleware] role check failed", roleError.message);
          return NextResponse.redirect(new URL("/sin-acceso", request.url));
        }

        const isAdmin = (roleRows?.length ?? 0) > 0;
        if (!isAdmin) {
          return NextResponse.redirect(new URL("/sin-acceso", request.url));
        }
      }
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
