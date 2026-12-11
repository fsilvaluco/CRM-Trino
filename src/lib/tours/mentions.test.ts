import test from "node:test";
import assert from "node:assert/strict";
import { mentionQuery, mentionedIds, splitMentions } from "./mentions";

const people = [
  { id: "a", name: "Ana" },
  { id: "b", name: "Ana María Soto" },
  { id: "c", name: "Joaquín" },
];

test("mentionedIds reconoce nombres con espacios, sin tildes y sin repetir", () => {
  assert.deepEqual(mentionedIds("Hola @ana maria soto y @Joaquin, y de nuevo @Joaquín!", people), ["b", "c"]);
});

test("gana el nombre mas largo y no calza a medias", () => {
  assert.deepEqual(mentionedIds("@Ana María Soto llega tarde", people), ["b"]);
  assert.deepEqual(mentionedIds("@Ana llega tarde", people), ["a"]);
  assert.deepEqual(mentionedIds("@Anabel no es de la gira, ni correo@Ana.cl", people), []);
});

test("splitMentions conserva el texto completo", () => {
  const parts = splitMentions("Ojo @Joaquín: salimos 10:45", people);
  assert.deepEqual(parts.map((p) => [p.text, p.person?.id ?? null]), [["Ojo ", null], ["@Joaquín", "c"], [": salimos 10:45", null]]);
  assert.equal(parts.map((p) => p.text).join(""), "Ojo @Joaquín: salimos 10:45");
});

test("mentionQuery detecta el @ que se esta escribiendo", () => {
  assert.equal(mentionQuery("hola @jo"), "jo");
  assert.equal(mentionQuery("@"), "");
  assert.equal(mentionQuery("correo@jo"), null);
  assert.equal(mentionQuery("hola @jo "), null);
});
