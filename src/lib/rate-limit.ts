import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Protege endpoints publicos de abuso (floods, fuerza bruta, scraping) --
// ver auditoria de seguridad del 2 sep 2026. Usa Upstash Redis para que el
// limite se comparta entre instancias de Railway y sobreviva a reinicios
// (un limite en memoria no sirve porque cada instancia/deploy lo resetea).
//
// Sin las env vars configuradas, cae a "permitir siempre" -- asi el
// desarrollo local sigue funcionando sin depender de una cuenta externa.
const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

if (!redis && process.env.NODE_ENV === "production") {
  console.warn(
    "[rate-limit] UPSTASH_REDIS_REST_URL/TOKEN no configuradas -- rate limiting deshabilitado en produccion."
  );
}

// Cuatro limites, todos en ventanas deslizantes de 60 s:
//
// - strict:    endpoints publicos/anonimos (webhook de leads, login,
//              reset-password). Por IP; son el vector de abuso mas directo.
// - anonymous: el resto de /api/* cuando NO hay sesion verificada. Por IP.
// - user:      el resto de /api/* con sesion verificada. Por USUARIO, no por
//              IP: un equipo que comparte la IP de una oficina no se reparte
//              un unico cupo, y una pantalla que hace varias llamadas al
//              abrirse (Tareas, Dashboard) no deja sin cupo a las demas.
// - ipCeiling: techo por IP para solicitudes que dicen venir con sesion,
//              antes de verificarla. Evita que alguien use credenciales
//              falsas o muchas cuentas desde una misma IP para saltarse
//              los limites de arriba.
const LIMITS = {
  strict: 10,
  anonymous: 60,
  user: 300,
  ipCeiling: 1200,
} as const;

export type RateLimitTier = keyof typeof LIMITS;

function buildLimiter(tier: RateLimitTier): Ratelimit | null {
  if (!redis) return null;
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(LIMITS[tier], "60 s"),
    analytics: true,
    // "default" se conserva como prefijo del limite anonimo para no
    // reiniciar los contadores que ya existen en Redis.
    prefix: `ratelimit:${tier === "anonymous" ? "default" : tier}`,
  });
}

const limiters: Record<RateLimitTier, Ratelimit | null> = {
  strict: buildLimiter("strict"),
  anonymous: buildLimiter("anonymous"),
  user: buildLimiter("user"),
  ipCeiling: buildLimiter("ipCeiling"),
};

export type RateLimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
};

const ALLOW_ALL: RateLimitResult = { success: true, limit: 0, remaining: 0, reset: 0 };

export async function checkRateLimit(identifier: string, tier: RateLimitTier): Promise<RateLimitResult> {
  const limiter = limiters[tier];
  if (!limiter) return ALLOW_ALL;
  try {
    return await limiter.limit(identifier);
  } catch (err) {
    // Si Upstash falla (cuota agotada, base pausada, credencial vencida, caida
    // de red) se deja pasar la solicitud. El limite es una proteccion extra:
    // que falle no puede botar todo /api/* con un 500 desde el middleware.
    logLimiterFailure(err);
    return ALLOW_ALL;
  }
}

// Un aviso por minuto como maximo: con Upstash caido fallan todas las
// solicitudes y el log quedaria ilegible.
let lastFailureLogAt = 0;

function logLimiterFailure(err: unknown) {
  const now = Date.now();
  if (now - lastFailureLogAt < 60_000) return;
  lastFailureLogAt = now;
  console.error(
    "[rate-limit] Upstash no responde -- limite de solicitudes desactivado mientras dure:",
    err instanceof Error ? err.message : err
  );
}
