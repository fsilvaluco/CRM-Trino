"use client";

// Estado y acciones de la creacion anidada de contacto/empresa desde el
// formulario de deals (opciones "+ Crear nuevo contacto/empresa").
import { useState, type Dispatch, type SetStateAction } from "react";
import type { UseFormSetValue } from "react-hook-form";
import {
  CREATE_COMPANY_VALUE,
  CREATE_CONTACT_VALUE,
  NO_COMPANY_VALUE,
  extractApiError,
  type AssociationType,
  type DealFormData,
  type NamedItem,
} from "./deal-form-schema";

interface UseNestedAssociationArgs {
  selectedAssociationId: string;
  selectedProjectId: string;
  activeProjectId?: string;
  setValue: UseFormSetValue<DealFormData>;
  associationType: AssociationType;
  setAssociationType: Dispatch<SetStateAction<AssociationType>>;
  setAssociationQuery: Dispatch<SetStateAction<string>>;
  setContacts: Dispatch<SetStateAction<NamedItem[]>>;
  setCompanies: Dispatch<SetStateAction<NamedItem[]>>;
}

export function useNestedAssociation({
  selectedAssociationId,
  selectedProjectId,
  activeProjectId,
  setValue,
  associationType,
  setAssociationType,
  setAssociationQuery,
  setContacts,
  setCompanies,
}: UseNestedAssociationArgs) {
  const [newContactName, setNewContactName] = useState("");
  const [newContactEmail, setNewContactEmail] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactCompanyId, setNewContactCompanyId] = useState(NO_COMPANY_VALUE);
  const [newCompanyName, setNewCompanyName] = useState("");

  const resetInlineCreateState = () => {
    setNewContactName("");
    setNewContactEmail("");
    setNewContactPhone("");
    setNewContactCompanyId(NO_COMPANY_VALUE);
    setNewCompanyName("");
  };

  // Al dejar de elegir "+ Crear nuevo contacto/empresa" se limpian los campos
  // de la creacion anidada. Se ajusta durante el render (patron de React para
  // estado derivado de un cambio) en vez de en un efecto.
  const [prevAssociationId, setPrevAssociationId] = useState(selectedAssociationId);
  if (prevAssociationId !== selectedAssociationId) {
    setPrevAssociationId(selectedAssociationId);
    if (selectedAssociationId !== CREATE_CONTACT_VALUE && selectedAssociationId !== CREATE_COMPANY_VALUE) {
      resetInlineCreateState();
    }
  }

  const handleAssociationTypeChange = (nextType: AssociationType) => {
    if (nextType === associationType) return;
    setAssociationType(nextType);
    setAssociationQuery("");
    setValue("associationId", "", { shouldValidate: true });
    resetInlineCreateState();
  };

  const handleCreateCompany = async (): Promise<string> => {
    const effectiveProjectId = selectedProjectId || activeProjectId || "";
    if (!effectiveProjectId) {
      throw new Error("Selecciona un proyecto para crear empresa");
    }

    if (!newCompanyName.trim()) {
      throw new Error("Ingresa el nombre de la nueva empresa");
    }

    const response = await fetch("/api/companies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newCompanyName.trim(),
        projectId: effectiveProjectId,
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(extractApiError(payload, "No se pudo crear la empresa"));
    }

    if (!payload?.id || !payload?.name) {
      throw new Error("Respuesta invalida al crear empresa");
    }

    setCompanies((prev) => [{ id: payload.id as string, name: payload.name as string }, ...prev]);
    return payload.id as string;
  };

  const handleCreateContact = async (): Promise<string> => {
    const effectiveProjectId = selectedProjectId || activeProjectId || "";
    if (!effectiveProjectId) {
      throw new Error("Selecciona un proyecto para crear contacto");
    }

    if (!newContactName.trim()) {
      throw new Error("Ingresa el nombre del contacto");
    }

    let companyId = newContactCompanyId;
    if (companyId === CREATE_COMPANY_VALUE) {
      companyId = await handleCreateCompany();
    }

    const response = await fetch("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newContactName.trim(),
        email: newContactEmail.trim() || null,
        phone: newContactPhone.trim() || null,
        companyId: companyId === NO_COMPANY_VALUE ? null : companyId,
        projectId: effectiveProjectId,
        source: "otro",
        temperature: "cold",
        score: 0,
        notes: null,
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(extractApiError(payload, "No se pudo crear el contacto"));
    }

    if (!payload?.id || !payload?.name) {
      throw new Error("Respuesta invalida al crear contacto");
    }

    const createdContact = { id: payload.id as string, name: payload.name as string };
    setContacts((prev) => [createdContact, ...prev]);
    setValue("associationId", createdContact.id, { shouldValidate: true });
    return createdContact.id;
  };

  return {
    fields: {
      newContactName,
      setNewContactName,
      newContactEmail,
      setNewContactEmail,
      newContactPhone,
      setNewContactPhone,
      newContactCompanyId,
      setNewContactCompanyId,
      newCompanyName,
      setNewCompanyName,
    },
    resetInlineCreateState,
    handleAssociationTypeChange,
    handleCreateCompany,
    handleCreateContact,
  };
}

export type NestedAssociationFields = ReturnType<typeof useNestedAssociation>["fields"];
