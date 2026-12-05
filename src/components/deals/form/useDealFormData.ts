"use client";

// Cargas de datos del formulario de deals: listas del proyecto (contactos,
// empresas, etapas, miembros, artistas, comision base), comentarios y el
// deal en edicion (con su estado de carga/error y "Reintentar").
// El orden de los efectos es el mismo que tenia DealForm antes de dividirse.
import { useEffect, useRef, useState } from "react";
import type { UseFormReset, UseFormSetValue } from "react-hook-form";
import { toast } from "sonner";
import type { OrgMember } from "@/components/shared/AssigneeSelector";
import {
  closedFormValues,
  extractApiError,
  toDateInputValue,
  type AssociationType,
  type DealComment,
  type DealFormData,
  type DealPrefill,
  type DealRecord,
  type NamedItem,
  type StageItem,
} from "./deal-form-schema";

interface UseDealFormDataArgs {
  open: boolean;
  initialDealId?: string;
  initialStageId?: string;
  prefill?: DealPrefill;
  activeProjectId?: string;
  selectedProjectId: string;
  reset: UseFormReset<DealFormData>;
  setValue: UseFormSetValue<DealFormData>;
}

export function useDealFormData({
  open,
  initialDealId,
  initialStageId,
  prefill,
  activeProjectId,
  selectedProjectId,
  reset,
  setValue,
}: UseDealFormDataArgs) {
  const isEditing = Boolean(initialDealId);
  const [contactsList, setContacts] = useState<NamedItem[]>([]);
  const [companiesList, setCompanies] = useState<NamedItem[]>([]);
  const [stagesList, setStages] = useState<StageItem[]>([]);
  const [artistProjects, setArtistProjects] = useState<NamedItem[]>([]);
  const [isLoadingDeal, setIsLoadingDeal] = useState(false);
  const [dealLoadError, setDealLoadError] = useState<string | null>(null);
  const [projectDefaultCommissionRate, setProjectDefaultCommissionRate] = useState(30);
  const [linkedEventUtilidad, setLinkedEventUtilidad] = useState<number | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [comments, setComments] = useState<DealComment[]>([]);
  const [associationType, setAssociationType] = useState<AssociationType>("contacto");
  const [associationQuery, setAssociationQuery] = useState("");
  const [orgMembers, setOrgMembers] = useState<OrgMember[]>([]);
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const originalStageIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !isEditing || !initialDealId) {
      setComments([]);
      return;
    }
    fetch(`/api/deals/${initialDealId}/comments`)
      .then((r) => r.json())
      .then((d) => setComments(Array.isArray(d) ? d : []))
      .catch(() => setComments([]));
  }, [open, isEditing, initialDealId]);

  async function handleAddComment(content: string, mentionedUserIds: string[]) {
    if (!initialDealId) return false;
    try {
      const res = await fetch(`/api/deals/${initialDealId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, mentionedUserIds }),
      });
      if (!res.ok) throw new Error();
      const comment = await res.json();
      setComments((prev) => [...prev, comment]);
      return true;
    } catch {
      toast.error("Error al agregar comentario");
      return false;
    }
  }

  // Sincroniza projectId al abrir o al cambiar el proyecto activo -- salvo
  // que venga un prefill con su propio projectId (ej. al aprobar un lead),
  // que no debe ser pisado por el proyecto activo del usuario.
  useEffect(() => {
    if (!open) return;
    if (prefill?.projectId) return;
    setValue("projectId", activeProjectId || "");
  }, [open, activeProjectId, setValue, prefill?.projectId]);

  useEffect(() => {
    const effectiveProjectId = selectedProjectId || activeProjectId || "";
    const params = effectiveProjectId ? `?projectId=${effectiveProjectId}` : "";
    fetch(`/api/contacts${params}`).then((r) => r.json()).then((d) => setContacts(Array.isArray(d) ? d : []));
    fetch(`/api/companies${params}`).then((r) => r.json()).then((d) => setCompanies(Array.isArray(d) ? d : []));
    fetch(`/api/pipeline${params}`)
      .then((r) => r.json())
      .then((d) => setStages(Array.isArray(d) ? d : []));
    if (effectiveProjectId) {
      fetch(`/api/project-members?projectId=${effectiveProjectId}`)
        .then((r) => r.json())
        .then((d) => setOrgMembers(Array.isArray(d) ? d : []))
        .catch(() => setOrgMembers([]));
    } else {
      setOrgMembers([]);
    }
  }, [activeProjectId, selectedProjectId]);

  // Comision Trino: la base % vive en el proyecto (distintos artistas
  // pueden pactar distinto) -- se actualiza en vivo si cambian el
  // proyecto del trato.
  useEffect(() => {
    const effectiveProjectId = selectedProjectId || activeProjectId || "";
    if (!effectiveProjectId) {
      setProjectDefaultCommissionRate(30);
      return;
    }
    fetch(`/api/projects/${effectiveProjectId}`)
      .then((r) => r.json())
      .then((d) => setProjectDefaultCommissionRate(typeof d.defaultCommissionRate === "number" ? d.defaultCommissionRate : 30))
      .catch(() => setProjectDefaultCommissionRate(30));
  }, [activeProjectId, selectedProjectId]);

  // Si el proyecto seleccionado es un sello (Trino, Katarsis, SiSoy) con
  // artistas debajo, se ofrece elegir a cual beneficia el trato -- eso le
  // da visibilidad de solo lectura en el pipeline del artista.
  useEffect(() => {
    const effectiveProjectId = selectedProjectId || activeProjectId || "";
    if (!effectiveProjectId) {
      setArtistProjects([]);
      return;
    }
    fetch(`/api/projects?parentId=${effectiveProjectId}`)
      .then((r) => r.json())
      .then((d) => setArtistProjects(Array.isArray(d) ? d : []))
      .catch(() => setArtistProjects([]));
  }, [activeProjectId, selectedProjectId]);

  useEffect(() => {
    if (!open) {
      setIsLoadingDeal(false);
      setDealLoadError(null);
      setAssociationType("contacto");
      setAssociationQuery("");
      setSelectedAssignees([]);
      originalStageIdRef.current = null;
      reset(closedFormValues(activeProjectId));
      return;
    }

    if (!initialDealId) {
      setIsLoadingDeal(false);
      setDealLoadError(null);
      setAssociationType(prefill?.companyId && !prefill?.contactId ? "empresa" : "contacto");
      setAssociationQuery("");
      setSelectedAssignees([]);
      originalStageIdRef.current = null;
      reset({
        title: prefill?.title ?? "",
        value: "",
        valueType: "fixed",
        percentageValue: "",
        taxType: "afecto",
        associationId: prefill?.contactId ?? prefill?.companyId ?? "",
        stageId: initialStageId || "",
        probability: "50",
        expectedClose: "",
        notes: prefill?.notes ?? "",
        referenceUrl: "",
        isShow: false,
        projectId: prefill?.projectId ?? activeProjectId ?? "",
        artistProjectId: prefill?.artistProjectId ?? "",
        source: "",
        commissionRate: "",
      });
      setLinkedEventUtilidad(null);
      return;
    }

    const controller = new AbortController();
    setDealLoadError(null);
    setIsLoadingDeal(true);
    fetch(`/api/deals/${initialDealId}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(extractApiError(payload, "No se pudo cargar el deal"));
        }
        return payload as DealRecord & { linkedEventUtilidad?: number | null };
      })
      .then((deal) => {
        if (controller.signal.aborted) return;
        originalStageIdRef.current = deal.stageId;
        setAssociationType(deal.contactId ? "contacto" : "empresa");
        setAssociationQuery("");
        setSelectedAssignees((deal.assignees ?? []).map((a) => a.userId));
        setLinkedEventUtilidad(deal.linkedEventUtilidad ?? null);
        reset({
          title: deal.title,
          value: String(Math.round(deal.value / 100)),
          valueType: deal.valueType ?? "fixed",
          percentageValue: deal.percentageValue != null ? String(deal.percentageValue) : "",
          taxType: deal.taxType ?? "afecto",
          associationId: deal.contactId || deal.companyId || "",
          stageId: deal.stageId,
          probability: String(deal.probability),
          expectedClose: toDateInputValue(deal.expectedClose),
          notes: deal.notes || "",
          referenceUrl: deal.referenceUrl || "",
          isShow: deal.isShow ?? false,
          projectId: activeProjectId || deal.projectId || "",
          artistProjectId: deal.artistProjectId || "",
          source: deal.source || "",
          commissionRate: deal.commissionRate != null ? String(deal.commissionRate) : "",
        });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : "No se pudo cargar el deal";
        setDealLoadError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingDeal(false);
        }
      });

    return () => controller.abort();
  }, [
    open,
    initialDealId,
    initialStageId,
    loadAttempt,
    reset,
    activeProjectId,
    prefill?.contactId,
    prefill?.companyId,
    prefill?.title,
    prefill?.notes,
    prefill?.projectId,
    prefill?.artistProjectId,
  ]);

  // Preselecciona la etapa DESPUES de que stagesList tenga datos.
  useEffect(() => {
    if (!isEditing && initialStageId && stagesList.length > 0) {
      setValue("stageId", initialStageId);
    }
  }, [initialStageId, isEditing, stagesList, setValue]);

  return {
    contactsList,
    setContacts,
    companiesList,
    setCompanies,
    stagesList,
    artistProjects,
    orgMembers,
    projectDefaultCommissionRate,
    linkedEventUtilidad,
    isLoadingDeal,
    dealLoadError,
    retryLoad: () => setLoadAttempt((current) => current + 1),
    comments,
    handleAddComment,
    associationType,
    setAssociationType,
    associationQuery,
    setAssociationQuery,
    selectedAssignees,
    setSelectedAssignees,
    originalStageIdRef,
  };
}

export type DealFormDataState = ReturnType<typeof useDealFormData>;
