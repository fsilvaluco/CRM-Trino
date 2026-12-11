import test from "node:test";
import assert from "node:assert/strict";
import { isReactionKind, summarizeReactions } from "./reactions";

const nameOf = (id: string) => `N-${id}`;

test("summarizeReactions agrupa por tipo en orden fijo y marca la propia", () => {
  const r = summarizeReactions(
    [
      { user_id: "a", kind: "me_divierte" },
      { user_id: "b", kind: "me_gusta" },
      { user_id: "c", kind: "me_divierte" },
    ],
    "c",
    nameOf
  );
  assert.equal(r.mine, "me_divierte");
  assert.deepEqual(r.summary, [
    { kind: "me_gusta", count: 1, names: ["N-b"] },
    { kind: "me_divierte", count: 2, names: ["N-a", "N-c"] },
  ]);
});

test("summarizeReactions ignora tipos desconocidos y devuelve vacio sin filas", () => {
  assert.deepEqual(summarizeReactions([{ user_id: "a", kind: "otro" }], "a", nameOf), { mine: null, summary: [] });
  assert.equal(isReactionKind("me_encanta"), true);
  assert.equal(isReactionKind("like"), false);
});
