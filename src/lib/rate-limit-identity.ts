// Como reconocer, sin tocar la red, si una solicitud DICE venir autenticada.
// Lo usa el middleware para decidir que limite de solicitudes aplicar: las
// que no traen credenciales van directo al limite anonimo por IP; las que si
// traen se verifican y, si la sesion es valida, se cuentan por usuario.

interface RequestLike {
  headers: { get(name: string): string | null };
  cookies: { getAll(): Array<{ name: string }> };
}

// Cookie de sesion de Supabase: "sb-<ref>-auth-token", partida en ".0", ".1"
// cuando el token es largo.
const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

/** Token Bearer del encabezado Authorization (lo usa el servidor MCP). */
export function getBearerToken(request: RequestLike): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export function hasAuthCredentials(request: RequestLike): boolean {
  if (getBearerToken(request)) return true;
  return request.cookies.getAll().some((cookie) => SESSION_COOKIE.test(cookie.name));
}
