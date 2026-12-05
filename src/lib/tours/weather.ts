// Clima y consejos de la vista del viajero. Logica pura: sin navegador ni
// servidor. El pronostico lo pide el telefono de cada persona directo a
// Open-Meteo (gratis, sin clave); se hace desde el navegador y no desde el
// servidor porque el servicio limita por direccion IP.

export const FORECAST_DAYS = 16;

export interface DayForecast {
  /** "YYYY-MM-DD" */
  day: string;
  code: number;
  tMax: number;
  tMin: number;
  /** Probabilidad maxima de lluvia del dia, 0-100. null si el servicio no la entrega. */
  rainPct: number | null;
  /** Viento maximo en km/h. */
  windKmh: number | null;
  uvMax: number | null;
}

export type WeatherKind = "despejado" | "parcial" | "nublado" | "niebla" | "llovizna" | "lluvia" | "nieve" | "tormenta";

/** Codigo WMO de Open-Meteo -> tipo de clima y texto. */
export function weatherKind(code: number): { kind: WeatherKind; label: string } {
  if (code === 0) return { kind: "despejado", label: "Despejado" };
  if (code === 1 || code === 2) return { kind: "parcial", label: "Parcialmente nublado" };
  if (code === 3) return { kind: "nublado", label: "Nublado" };
  if (code === 45 || code === 48) return { kind: "niebla", label: "Niebla" };
  if (code >= 51 && code <= 57) return { kind: "llovizna", label: "Llovizna" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { kind: "lluvia", label: "Lluvia" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: "nieve", label: "Nieve" };
  if (code >= 95) return { kind: "tormenta", label: "Tormenta" };
  return { kind: "nublado", label: "Nublado" };
}

export function forecastUrl(lat: number, lng: number): string {
  const daily = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max";
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=${daily}&timezone=auto&forecast_days=${FORECAST_DAYS}`;
}

export function geocodeUrl(city: string): string {
  return `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=es`;
}

const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Respuesta de /v1/forecast -> pronostico por dia. Ignora los dias incompletos. */
export function parseForecast(json: unknown): Map<string, DayForecast> {
  const out = new Map<string, DayForecast>();
  const daily = (json as { daily?: Record<string, unknown[]> } | null)?.daily;
  const days = daily?.time;
  if (!daily || !Array.isArray(days)) return out;
  days.forEach((day, i) => {
    const code = numOrNull(daily.weather_code?.[i]);
    const tMax = numOrNull(daily.temperature_2m_max?.[i]);
    const tMin = numOrNull(daily.temperature_2m_min?.[i]);
    if (typeof day !== "string" || code === null || tMax === null || tMin === null) return;
    out.set(day, {
      day,
      code,
      tMax: Math.round(tMax),
      tMin: Math.round(tMin),
      rainPct: numOrNull(daily.precipitation_probability_max?.[i]),
      windKmh: numOrNull(daily.wind_speed_10m_max?.[i]),
      uvMax: numOrNull(daily.uv_index_max?.[i]),
    });
  });
  return out;
}

/** Respuesta de la busqueda de ciudades -> coordenadas, prefiriendo el pais del venue. */
export function pickGeocode(json: unknown, country: string | null): { lat: number; lng: number } | null {
  const results = (json as { results?: { latitude?: unknown; longitude?: unknown; country?: unknown }[] } | null)?.results;
  if (!Array.isArray(results) || results.length === 0) return null;
  const wanted = country?.trim().toLowerCase();
  const match = (wanted && results.find((r) => String(r.country ?? "").toLowerCase() === wanted)) || results[0];
  const lat = numOrNull(match.latitude);
  const lng = numOrNull(match.longitude);
  return lat === null || lng === null ? null : { lat, lng };
}

/** Consejos segun el pronostico del dia. Maximo tres, lo mas importante primero. */
export function weatherTips(f: DayForecast, city: string | null): string[] {
  const place = city ? ` en ${city}` : "";
  const tips: string[] = [];
  const { kind } = weatherKind(f.code);
  if (kind === "tormenta") tips.push(`Se espera tormenta${place}: sal con tiempo y revisa si hay cambios en los traslados.`);
  if (kind === "nieve") tips.push(`Puede nevar${place}: lleva abrigo de verdad y calzado cerrado.`);
  if ((f.rainPct ?? 0) >= 50 || kind === "lluvia") tips.push(`Lluvia probable${place}${f.rainPct !== null ? ` (${Math.round(f.rainPct)} %)` : ""}: lleva chaqueta impermeable y protege los instrumentos al cargar.`);
  if (f.tMax >= 28) tips.push(`Va a hacer calor${place}, hasta ${f.tMax}°: toma agua durante el día, no solo en el show.`);
  if (f.tMin <= 8) tips.push(`Noche fría${place}, mínima de ${f.tMin}°: lleva abrigo para después del show.`);
  if ((f.uvMax ?? 0) >= 8) tips.push("Radiación UV muy alta: bloqueador y gorro si vas a estar al aire libre.");
  if ((f.windKmh ?? 0) >= 40) tips.push(`Viento fuerte${place}, hasta ${Math.round(f.windKmh ?? 0)} km/h: asegura atriles y partituras si el escenario es abierto.`);
  if (f.tMax - f.tMin >= 15 && f.tMin > 8 && f.tMax < 28) tips.push(`Mucha diferencia entre el día y la noche${place} (${f.tMin}° a ${f.tMax}°): vístete por capas.`);
  return tips.slice(0, 3);
}

// Consejos generales de gira: uno por dia, rotando.
const DAILY_TIPS = [
  "Toma al menos dos vasos de agua antes del mediodía: en gira se bebe menos de lo que se cree.",
  "Duerme lo que puedas en los traslados. El sueño atrasado se nota en el escenario.",
  "Carga el teléfono y la batería externa antes de salir del alojamiento.",
  "Come algo antes de la prueba de sonido: después suele no haber tiempo.",
  "Estira cuello, espalda y manos unos minutos antes de tocar.",
  "Revisa que llevas documento, cargadores y tapones para los oídos antes de dejar la habitación.",
  "Cuida la voz y los oídos: baja el volumen de los audífonos en los viajes.",
  "Camina diez minutos al llegar a cada ciudad. Ayuda después de horas sentado.",
  "Lava las manos seguido y lleva alcohol gel: un resfrío en gira se contagia a todo el equipo.",
  "Avisa a alguien del equipo si sales por tu cuenta, y revisa a qué hora es la próxima citación.",
];

/** Consejo general del dia ("YYYY-MM-DD"): siempre el mismo para ese dia. */
export function dailyTip(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const index = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000) % DAILY_TIPS.length;
  return DAILY_TIPS[index];
}
