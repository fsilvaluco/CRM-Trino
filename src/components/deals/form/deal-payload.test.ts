// Pruebas de regresion del cuerpo que DealForm envia a /api/deals (POST/PUT).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDealPayload, closeDialogCurrentValue } from "./deal-payload";
import type { DealFormData } from "./deal-form-schema";

// Copia literal de la expresion que DealForm.tsx armaba en linea antes del
// refactor (commit base). Sirve de referencia: el JSON debe ser identico,
// incluido el orden de las claves.
function legacyBody(data: DealFormData, contactId: string | null, companyId: string | null, selectedAssignees: string[]) {
  const parsedValue = Number.parseFloat(data.value || "0");
  const parsedPercentageValue = Number.parseFloat(data.percentageValue || "0");
  return JSON.stringify({
    ...data,
    contactId,
    companyId,
    value: data.valueType === "fixed" ? Math.round(parsedValue * 100) : 0,
    valueType: data.valueType,
    percentageValue: data.valueType === "percentage" ? parsedPercentageValue : null,
    taxType: data.taxType,
    probability: parseInt(data.probability || "0"),
    projectId: data.projectId || null,
    artistProjectId: data.artistProjectId || null,
    assigneeIds: selectedAssignees,
  });
}

const base: DealFormData = {
  title: "Show Teatro Caupolican",
  value: "1500000",
  valueType: "fixed",
  percentageValue: "",
  taxType: "afecto",
  associationId: "c1",
  stageId: "s1",
  probability: "50",
  expectedClose: "2026-12-31",
  notes: "Nota",
  referenceUrl: "",
  isShow: false,
  projectId: "p1",
  artistProjectId: "",
  source: "trino",
  commissionRate: "",
};

const cases: Array<{ name: string; data: DealFormData; contactId: string | null; companyId: string | null; assignees: string[] }> = [
  { name: "monto fijo con contacto, sin show", data: base, contactId: "c1", companyId: null, assignees: ["u1"] },
  {
    name: "monto fijo con empresa y show",
    data: { ...base, associationId: "co1", isShow: true, taxType: "exento", artistProjectId: "a1" },
    contactId: null,
    companyId: "co1",
    assignees: [],
  },
  {
    name: "% recaudacion con contacto",
    data: { ...base, valueType: "percentage", value: "0", percentageValue: "30.5", commissionRate: "25" },
    contactId: "c1",
    companyId: null,
    assignees: ["u1", "u2"],
  },
  {
    name: "% recaudacion con empresa y show",
    data: { ...base, valueType: "percentage", value: "0", percentageValue: "100", associationId: "co1", isShow: true },
    contactId: null,
    companyId: "co1",
    assignees: [],
  },
  {
    name: "valores vacios (probabilidad y proyecto artista vacios)",
    data: { ...base, value: "", probability: "", artistProjectId: undefined },
    contactId: "c1",
    companyId: null,
    assignees: [],
  },
];

for (const c of cases) {
  test(`buildDealPayload igual al cuerpo previo: ${c.name}`, () => {
    const body = JSON.stringify(buildDealPayload(c.data, { contactId: c.contactId, companyId: c.companyId, assigneeIds: c.assignees }));
    assert.equal(body, legacyBody(c.data, c.contactId, c.companyId, c.assignees));
  });
}

test("buildDealPayload: monto fijo se envia en centavos y sin porcentaje", () => {
  const p = buildDealPayload(base, { contactId: "c1", companyId: null, assigneeIds: ["u1"] });
  assert.equal(p.value, 150000000);
  assert.equal(p.percentageValue, null);
  assert.equal(p.probability, 50);
  assert.equal(p.artistProjectId, null);
  assert.equal(p.contactId, "c1");
  assert.equal(p.companyId, null);
  assert.deepEqual(p.assigneeIds, ["u1"]);
  // `...data` sigue colando las claves del formulario tal cual.
  assert.equal(p.associationId, "c1");
  assert.equal(p.commissionRate, "");
  assert.equal(p.source, "trino");
});

test("buildDealPayload: % recaudacion envia valor 0 y el porcentaje numerico", () => {
  const p = buildDealPayload({ ...base, valueType: "percentage", value: "0", percentageValue: "30.5" }, { contactId: null, companyId: "co1", assigneeIds: [] });
  assert.equal(p.value, 0);
  assert.equal(p.percentageValue, 30.5);
  assert.equal(p.companyId, "co1");
});

test("buildDealPayload: claves sin definir se omiten del JSON (formulario reseteado al cerrar)", () => {
  const data = { ...base } as Partial<DealFormData>;
  delete data.source;
  delete data.commissionRate;
  const json = JSON.parse(JSON.stringify(buildDealPayload(data as DealFormData, { contactId: "c1", companyId: null, assigneeIds: [] })));
  assert.equal("source" in json, false);
  assert.equal("commissionRate" in json, false);
});

test("closeDialogCurrentValue: centavos para monto fijo, null para %", () => {
  assert.equal(closeDialogCurrentValue(base), 150000000);
  assert.equal(closeDialogCurrentValue({ ...base, value: "" }), 0);
  assert.equal(closeDialogCurrentValue({ ...base, valueType: "percentage" }), null);
});
