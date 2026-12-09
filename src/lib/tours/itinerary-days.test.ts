// Tests de la logica pura del itinerario de gira (npm test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDays, daysBetween, isUpdatedSince, longDay, nextEntry, parseTimeLabel, relativeDay } from "./itinerary-days";
import { isWallImagePath, parseItineraryItem } from "./itinerary";
import type { CrewShow, ItineraryItem } from "@/types/tour-itinerary";

const item = (over: Partial<ItineraryItem>): ItineraryItem => ({
  id: "i1",
  day: "2026-12-11",
  startTime: null,
  endTime: null,
  kind: "otro",
  title: "x",
  place: null,
  address: null,
  notes: null,
  showId: null,
  audience: null,
  updatedAt: "2026-12-01T12:00:00Z",
  ...over,
});

const show = (over: Partial<CrewShow>): CrewShow => ({
  id: "s1",
  date: "2026-12-11",
  name: null,
  city: "Valdivia",
  venue: "Teatro",
  address: null,
  eventTime: "21:00 hrs",
  status: "confirmado",
  lat: null,
  lng: null,
  country: null,
  timing: [],
  setlist: [],
  ...over,
});

test("parseTimeLabel entiende los formatos de hora que se escriben a mano", () => {
  assert.equal(parseTimeLabel("21:00 hrs"), "21:00");
  assert.equal(parseTimeLabel("9:30"), "09:30");
  assert.equal(parseTimeLabel("20.15"), "20:15");
  assert.equal(parseTimeLabel("por confirmar"), null);
  assert.equal(parseTimeLabel("29:00"), null);
  assert.equal(parseTimeLabel(null), null);
});

test("buildDays agrupa por dia y ordena por hora, con lo que no tiene hora primero", () => {
  const days = buildDays(
    [
      item({ id: "c", day: "2026-12-11", startTime: "13:00" }),
      item({ id: "a", day: "2026-12-10", startTime: "07:30" }),
      item({ id: "b", day: "2026-12-11", startTime: null }),
    ],
    [show({})]
  );
  assert.deepEqual(days.map((d) => d.day), ["2026-12-10", "2026-12-11"]);
  assert.deepEqual(days[1].entries.map((e) => e.key), ["i-b", "i-c", "s-s1"]);
});

test("nextEntry devuelve lo que viene, no lo que ya paso", () => {
  const days = buildDays(
    [item({ id: "a", day: "2026-12-11", startTime: "07:30" }), item({ id: "b", day: "2026-12-11", startTime: "13:00" })],
    [show({ date: "2026-12-12" })]
  );
  assert.equal(nextEntry(days, new Date(2026, 11, 11, 9, 0))?.entry.key, "i-b");
  assert.equal(nextEntry(days, new Date(2026, 11, 11, 18, 0))?.entry.key, "s-s1");
  assert.equal(nextEntry(days, new Date(2026, 11, 5, 9, 0))?.entry.key, "i-a");
  assert.equal(nextEntry(days, new Date(2026, 11, 13, 9, 0)), null);
});

test("isUpdatedSince solo marca lo editado despues de la visita anterior", () => {
  assert.equal(isUpdatedSince("2026-12-02T10:00:00Z", "2026-12-01T10:00:00Z"), true);
  assert.equal(isUpdatedSince("2026-12-01T09:00:00Z", "2026-12-01T10:00:00Z"), false);
  assert.equal(isUpdatedSince("2026-12-02T10:00:00Z", null), false);
});

test("fechas legibles sin desfase de zona horaria", () => {
  assert.equal(longDay("2026-12-11"), "viernes 11 de diciembre");
  assert.equal(daysBetween("2026-12-11", "2027-01-02"), 22);
  assert.equal(relativeDay("2026-12-12", new Date(2026, 11, 11, 23, 30)), "Mañana");
  assert.equal(relativeDay("2026-12-11", new Date(2026, 11, 11, 0, 5)), "Hoy");
});

test("parseItineraryItem valida fecha, hora y titulo", () => {
  assert.equal(parseItineraryItem({ day: "2026-02-30", title: "x" }, false).error, "La fecha no es válida");
  assert.equal(parseItineraryItem({ day: "2026-12-11", title: "  " }, false).error, "Falta el título");
  assert.equal(parseItineraryItem({ day: "2026-12-11", title: "Bus", startTime: "25:00" }, false).error, "La hora debe tener formato HH:MM");
  const ok = parseItineraryItem({ day: "2026-12-11", title: " Bus ", startTime: "07:30", audience: [] }, false);
  assert.deepEqual(ok.update, { day: "2026-12-11", title: "Bus", start_time: "07:30", audience: null });
  assert.deepEqual(parseItineraryItem({ notes: "" }, true).update, { notes: null });
});

test("isWallImagePath solo acepta fotos dentro de la carpeta de la gira", () => {
  const tour = "a39d2f4f-2ed3-4645-92fd-ae15c3787b00";
  const file = "0b6f5a3e-7c1d-4e2a-9f3b-1a2b3c4d5e6f";
  assert.equal(isWallImagePath(tour, `${tour}/${file}.jpg`), true);
  assert.equal(isWallImagePath(tour, `otra-gira/${file}.jpg`), false);
  assert.equal(isWallImagePath(tour, `${tour}/../${file}.jpg`), false);
  assert.equal(isWallImagePath(tour, `${tour}/${file}.exe`), false);
});

// ── Clima y consejos ─────────────────────────────────────────────────────
import { dailyTip, parseForecast, pickGeocode, weatherKind, weatherTips, type DayForecast } from "./weather";

const forecast = (over: Partial<DayForecast>): DayForecast => ({ day: "2026-12-12", code: 1, tMax: 20, tMin: 12, rainPct: 10, windKmh: 10, uvMax: 5, ...over });

test("parseForecast lee la respuesta diaria de Open-Meteo y descarta dias incompletos", () => {
  const parsed = parseForecast({
    daily: {
      time: ["2026-12-12", "2026-12-13"],
      weather_code: [61, null],
      temperature_2m_max: [17.6, 20],
      temperature_2m_min: [9.4, 10],
      precipitation_probability_max: [80, 5],
      wind_speed_10m_max: [22.3, 9],
      uv_index_max: [4.2, 7],
    },
  });
  assert.equal(parsed.size, 1);
  assert.deepEqual(parsed.get("2026-12-12"), { day: "2026-12-12", code: 61, tMax: 18, tMin: 9, rainPct: 80, windKmh: 22.3, uvMax: 4.2 });
  assert.equal(parseForecast({ error: true }).size, 0);
  assert.equal(parseForecast(null).size, 0);
});

test("weatherKind traduce los codigos WMO", () => {
  assert.equal(weatherKind(0).kind, "despejado");
  assert.equal(weatherKind(63).kind, "lluvia");
  assert.equal(weatherKind(81).kind, "lluvia");
  assert.equal(weatherKind(95).kind, "tormenta");
});

test("weatherTips avisa solo cuando el clima lo amerita", () => {
  assert.deepEqual(weatherTips(forecast({}), "Valdivia"), []);
  const rain = weatherTips(forecast({ code: 63, rainPct: 80 }), "Valdivia");
  assert.equal(rain.length, 1);
  assert.match(rain[0], /Lluvia probable en Valdivia \(80 %\)/);
  assert.match(weatherTips(forecast({ tMax: 31, uvMax: 11 }), "Copiapó").join(" "), /hasta 31°.*UV muy alta/);
  assert.match(weatherTips(forecast({ tMin: 3 }), null)[0], /^Noche fría, mínima de 3°/);
  assert.equal(weatherTips(forecast({ code: 95, rainPct: 90, tMax: 30, tMin: 5, uvMax: 9, windKmh: 60 }), "X").length, 3);
});

test("pickGeocode prefiere la ciudad del pais del venue", () => {
  const json = { results: [{ latitude: 1, longitude: 2, country: "España" }, { latitude: -39.8, longitude: -73.2, country: "Chile" }] };
  assert.deepEqual(pickGeocode(json, "Chile"), { lat: -39.8, lng: -73.2 });
  assert.deepEqual(pickGeocode(json, null), { lat: 1, lng: 2 });
  assert.equal(pickGeocode({}, "Chile"), null);
});

test("dailyTip es estable para un mismo dia y cambia al dia siguiente", () => {
  assert.equal(dailyTip("2026-12-12"), dailyTip("2026-12-12"));
  assert.notEqual(dailyTip("2026-12-12"), dailyTip("2026-12-13"));
});

test("normalizeEmail limpia el correo y rechaza lo que no lo es", async () => {
  const { normalizeEmail } = await import("./login-code");
  assert.equal(normalizeEmail("  Musico@Correo.CL "), "musico@correo.cl");
  assert.equal(normalizeEmail("sin-arroba"), null);
  assert.equal(normalizeEmail("a b@correo.cl"), null);
  assert.equal(normalizeEmail(null), null);
});

test("avisos: cambios desde el ultimo aviso y lineas por persona", async () => {
  const { changedSince, noticeLines } = await import("./notices");
  const items = [
    item({ id: "a", title: "Traslado", day: "2026-12-12", startTime: "09:00", updatedAt: "2026-12-05T10:00:00Z" }),
    item({ id: "b", title: "Prensa", day: "2026-12-11", updatedAt: "2026-12-05T12:00:00Z", audience: ["u1"] }),
    item({ id: "c", title: "Viejo", updatedAt: "2026-12-01T00:00:00Z" }),
  ];
  assert.equal(changedSince(items, null).length, 3);
  const changed = changedSince(items, "2026-12-04T00:00:00Z");
  assert.deepEqual(changed.map((i) => i.id), ["a", "b"]);
  // u1 ve las dos, en orden de fecha; u2 no ve la que es solo para u1.
  assert.equal(noticeLines(changed, "u1").lines.length, 2);
  assert.match(noticeLines(changed, "u1").lines[0], /Prensa/);
  const u2 = noticeLines(changed, "u2");
  assert.equal(u2.lines.length, 1);
  assert.match(u2.lines[0], /09:00 · Traslado/);
});

test("orden del dia: el show sin hora usa su timing y el alojamiento sin hora va al final", () => {
  const days = buildDays(
    [
      item({ id: "aloja", kind: "alojamiento", title: "Alojamiento" }),
      item({ id: "prensa", kind: "prensa", title: "Radio", startTime: "11:00" }),
      item({ id: "llegada", title: "Llegada", startTime: "06:55" }),
      item({ id: "nota", kind: "otro", title: "Llevar carnet" }),
    ],
    [show({ id: "s1", date: "2026-12-11", eventTime: null, timing: [{ timeLabel: "17:00", activity: "Prueba", responsable: null, notes: null }, { timeLabel: "16:00", activity: "Montaje", responsable: null, notes: null }] })]
  );
  assert.deepEqual(days[0].entries.map((e) => e.key), ["i-nota", "i-llegada", "i-prensa", "s-s1", "i-aloja"]);
  assert.equal(days[0].entries[3].time, "16:00");
});
