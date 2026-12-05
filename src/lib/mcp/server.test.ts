import test from "node:test";
import assert from "node:assert/strict";
import type { McpContext } from "./auth";
import { handleMcpMessage } from "./server";
import { isTrustedRedirectUri } from "./oauth-clients";
import { getSafeNextPath } from "../safe-next";

// El contexto no se usa en los caminos que se prueban aca (protocolo y
// validacion de parametros): ninguno llega a consultar la base.
const ctx = {} as McpContext;

test("initialize negocia la version del protocolo", async () => {
  const known = await handleMcpMessage(
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    ctx
  );
  assert.equal((known?.result as { protocolVersion: string }).protocolVersion, "2025-06-18");

  const unknown = await handleMcpMessage(
    { jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } },
    ctx
  );
  assert.equal((unknown?.result as { protocolVersion: string }).protocolVersion, "2025-11-25");
});

test("tools/list expone solo las herramientas de tareas y de eventos", async () => {
  const res = await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, ctx);
  const tools = (res?.result as { tools: Array<{ name: string; inputSchema: { type: string } }> }).tools;
  assert.deepEqual(
    tools.map((t) => t.name),
    ["mis_tareas", "ver_tarea", "crear_tarea", "actualizar_estado", "comentar_tarea", "eventos", "ver_evento", "cierre_caja"]
  );
  for (const tool of tools) assert.equal(tool.inputSchema.type, "object");
});

test("las herramientas de eventos validan sus parametros antes de tocar la base", async () => {
  for (const [name, args] of [
    ["eventos", { periodo: "ayer" }],
    ["eventos", { estado: "borrado" }],
    ["eventos", { desde: "mañana" }],
    ["eventos", { limite: 0 }],
    ["eventos", { cierre: "abierto" }],
    ["cierre_caja", {}],
    ["cierre_caja", { evento_id: "x" }],
    ["ver_evento", {}],
    ["ver_evento", { evento_id: "x" }],
  ] as const) {
    const res = await handleMcpMessage(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
      ctx
    );
    assert.equal((res?.result as { isError: boolean }).isError, true, JSON.stringify(args));
  }
});

test("las notificaciones no llevan respuesta", async () => {
  assert.equal(await handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx), null);
});

test("metodo desconocido responde -32601", async () => {
  const res = await handleMcpMessage({ jsonrpc: "2.0", id: 7, method: "resources/list" }, ctx);
  assert.equal(res?.error?.code, -32601);
  assert.equal(res?.id, 7);
});

test("parametros invalidos y herramientas desconocidas vuelven como isError", async () => {
  const badArgs = await handleMcpMessage(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "actualizar_estado", arguments: { tarea_id: "x", estado: "borrada" } } },
    ctx
  );
  assert.equal((badArgs?.result as { isError: boolean }).isError, true);

  const unknownTool = await handleMcpMessage(
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "borrar_todo", arguments: {} } },
    ctx
  );
  assert.equal((unknownTool?.result as { isError: boolean }).isError, true);
});

test("crear_tarea valida titulo, prioridad y fecha antes de tocar la base", async () => {
  for (const args of [
    {},
    { titulo: "   " },
    { titulo: "Llamar al local", prioridad: "urgente" },
    { titulo: "Llamar al local", vence: "mañana" },
    { titulo: "Llamar al local", vence: "2026-13-40" },
    { titulo: "Llamar al local", responsables: "Diego" },
    { titulo: "Llamar al local", responsables: [""] },
  ]) {
    const res = await handleMcpMessage(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "crear_tarea", arguments: args } },
      ctx
    );
    assert.equal((res?.result as { isError: boolean }).isError, true, JSON.stringify(args));
  }
});

test("solo se confia en retornos de Claude o de la propia maquina", () => {
  assert.equal(isTrustedRedirectUri("https://claude.ai/api/mcp/auth_callback"), true);
  assert.equal(isTrustedRedirectUri("https://app.claude.com/callback"), true);
  assert.equal(isTrustedRedirectUri("http://localhost:53124/callback"), true);
  assert.equal(isTrustedRedirectUri("https://claude.ai.evil.example/callback"), false);
  assert.equal(isTrustedRedirectUri("https://evilclaude.ai/callback"), false);
  assert.equal(isTrustedRedirectUri("http://claude.ai/callback"), false);
  assert.equal(isTrustedRedirectUri("javascript:alert(1)"), false);
});

test("el destino post-login solo acepta rutas internas", () => {
  assert.equal(getSafeNextPath("?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc"), "/oauth/consent?authorization_id=abc");
  assert.equal(getSafeNextPath("?next=https://evil.example"), "/");
  assert.equal(getSafeNextPath("?next=//evil.example"), "/");
  assert.equal(getSafeNextPath(""), "/");
});
