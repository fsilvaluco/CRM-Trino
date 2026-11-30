import test from "node:test";
import assert from "node:assert/strict";
import { getBearerToken, hasAuthCredentials } from "./rate-limit-identity";

function fakeRequest(headers: Record<string, string>, cookieNames: string[]) {
  return {
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    cookies: { getAll: () => cookieNames.map((name) => ({ name })) },
  };
}

test("sin cookie de sesion ni token no hay credenciales", () => {
  assert.equal(hasAuthCredentials(fakeRequest({}, [])), false);
  assert.equal(hasAuthCredentials(fakeRequest({}, ["theme", "sb-abc-auth-token-code-verifier"])), false);
  assert.equal(hasAuthCredentials(fakeRequest({ authorization: "Basic abc" }, [])), false);
});

test("reconoce la cookie de sesion de Supabase, entera o partida", () => {
  assert.equal(hasAuthCredentials(fakeRequest({}, ["sb-abc-auth-token"])), true);
  assert.equal(hasAuthCredentials(fakeRequest({}, ["sb-abc-auth-token.0", "sb-abc-auth-token.1"])), true);
});

test("reconoce y extrae el token Bearer", () => {
  const request = fakeRequest({ authorization: "Bearer abc.def.ghi" }, []);
  assert.equal(hasAuthCredentials(request), true);
  assert.equal(getBearerToken(request), "abc.def.ghi");
  assert.equal(getBearerToken(fakeRequest({ authorization: "Bearer" }, [])), null);
});
