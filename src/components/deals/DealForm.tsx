"use client";

// Formulario de deals (crear/editar) como panel lateral. Orquesta el
// formulario (react-hook-form + zod), las secciones de src/components/deals/form/,
// el footer fijo y los dialogos que se encadenan al ganar/perder un deal.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { useLocale } from "@/lib/locale-context";
import { useProject } from "@/lib/project-context";
import { DealCloseReasonDialog } from "@/components/deals/DealCloseReasonDialog";
import { EventSetupDialog } from "@/components/events/EventSetupDialog";
import { useConfirm } from "@/components/shared/ConfirmProvider";
import {
  CREATE_COMPANY_VALUE,
  CREATE_CONTACT_VALUE,
  closedFormValues,
  dealSchema,
  type DealFormData,
  type DealPrefill,
} from "./form/deal-form-schema";
import { buildDealPayload, closeDialogCurrentValue } from "./form/deal-payload";
import { useDealFormData } from "./form/useDealFormData";
import { useNestedAssociation } from "./form/useNestedAssociation";
import { DealBasicsSection } from "./form/DealBasicsSection";
import { DealValueSection } from "./form/DealValueSection";
import { DealAssociationSection } from "./form/DealAssociationSection";
import { DealAdvancedSection } from "./form/DealAdvancedSection";
import { DealFormFooter, DealFormLoadState } from "./form/DealFormFooter";

interface DealFormProps {
  open: boolean;
  onClose: () => void;
  initialStageId?: string;
  initialDealId?: string;
  prefill?: DealPrefill;
}

type PendingShow = { dealId: string; dealTitle: string; projectId: string };

export function DealForm({ open, onClose, initialStageId, initialDealId, prefill }: DealFormProps) {
  const confirm = useConfirm();
  const router = useRouter();
  const { settings } = useLocale();
  const { activeProject, projects, canDeleteModuleInActiveProject } = useProject();
  const [isCreatingNested, setIsCreatingNested] = useState(false);
  const [closeDialog, setCloseDialog] = useState<{
    dealId: string;
    dealTitle: string;
    currentValue: number | null;
    outcome: "won" | "lost";
  } | null>(null);
  const [showSetup, setShowSetup] = useState<PendingShow | null>(null);
  const pendingShowRef = useRef<PendingShow | null>(null);

  const form = useForm<DealFormData>({
    resolver: zodResolver(dealSchema),
    defaultValues: closedFormValues(activeProject?.id),
  });
  const { handleSubmit, setValue, watch, reset, formState: { isSubmitting } } = form;

  const isEditing = Boolean(initialDealId);
  const selectedProjectId = watch("projectId");
  const selectedAssociationId = watch("associationId");
  const hasActiveProject = Boolean(activeProject?.id);

  const data = useDealFormData({
    open,
    initialDealId,
    initialStageId,
    prefill,
    activeProjectId: activeProject?.id,
    selectedProjectId,
    reset,
    setValue,
  });
  const { associationType, selectedAssignees, setSelectedAssignees, stagesList, originalStageIdRef } = data;

  const nested = useNestedAssociation({
    selectedAssociationId,
    selectedProjectId,
    activeProjectId: activeProject?.id,
    setValue,
    associationType,
    setAssociationType: data.setAssociationType,
    setAssociationQuery: data.setAssociationQuery,
    setContacts: data.setContacts,
    setCompanies: data.setCompanies,
  });
  const { resetInlineCreateState, handleCreateCompany, handleCreateContact } = nested;

  const handleDeleteDeal = async () => {
    if (!initialDealId) return;
    const title = watch("title") || "este deal";
    if (
      !(await confirm({
        title: `¿Eliminar "${title}"?`,
        description: "Esta acción no se puede deshacer.",
        confirmLabel: "Eliminar deal",
        destructive: true,
      }))
    )
      return;
    try {
      const res = await fetch(`/api/deals/${initialDealId}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        toast.error(body.error ?? "No se pudo eliminar el deal");
        return;
      }
      toast.success("Deal eliminado");
      onClose();
    } catch {
      toast.error("Error al eliminar el deal");
    }
  };

  const onSubmit = async (values: DealFormData) => {
    try {
      let contactId: string | null = null;
      let companyId: string | null = null;

      if (associationType === "contacto") {
        companyId = null;
        if (values.associationId === CREATE_CONTACT_VALUE) {
          setIsCreatingNested(true);
          contactId = await handleCreateContact();
          setIsCreatingNested(false);
        } else {
          contactId = values.associationId;
        }
      } else {
        contactId = null;
        if (values.associationId === CREATE_COMPANY_VALUE) {
          setIsCreatingNested(true);
          companyId = await handleCreateCompany();
          setValue("associationId", companyId, { shouldValidate: true });
          setIsCreatingNested(false);
        } else {
          companyId = values.associationId;
        }
      }

      const url = isEditing ? `/api/deals/${initialDealId!}` : "/api/deals";
      const method = isEditing ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildDealPayload(values, { contactId, companyId, assigneeIds: selectedAssignees })),
      });

      if (!res.ok) throw new Error(isEditing ? "Error al actualizar deal" : "Error al crear deal");

      const savedDeal = await res.json().catch(() => null);

      toast.success(isEditing ? "Deal actualizado exitosamente" : "Deal creado exitosamente");
      reset();
      setSelectedAssignees([]);
      resetInlineCreateState();
      router.refresh();

      // Si la nueva etapa es Ganado o Perdido y es distinta a la que tenia
      // antes de abrir el formulario, pedir el motivo/valor real de cierre
      // -- mismo criterio que ya existe al arrastrar la tarjeta en el
      // Kanban, pero ese camino se salta por completo si el cambio de
      // etapa se hace desde este panel en vez de arrastrando.
      const targetStage = stagesList.find((s) => s.id === values.stageId);
      const stageChanged = values.stageId !== originalStageIdRef.current;
      if (stageChanged && targetStage && (targetStage.isWon || targetStage.isLost)) {
        const wonDealId = isEditing ? initialDealId! : (savedDeal?.id ?? "");
        if (targetStage.isWon && values.isShow) {
          pendingShowRef.current = {
            dealId: wonDealId,
            dealTitle: values.title,
            projectId: values.artistProjectId || values.projectId,
          };
        }
        setCloseDialog({
          dealId: wonDealId,
          dealTitle: values.title,
          currentValue: closeDialogCurrentValue(values),
          outcome: targetStage.isWon ? "won" : "lost",
        });
        return;
      }

      onClose();
    } catch (error) {
      setIsCreatingNested(false);
      const message = error instanceof Error ? error.message : isEditing ? "Error al actualizar el deal" : "Error al crear el deal";
      toast.error(message);
    }
  };

  const finishCloseDialog = () => {
    setCloseDialog(null);
    if (pendingShowRef.current) {
      setShowSetup(pendingShowRef.current);
      pendingShowRef.current = null;
    } else {
      onClose();
    }
  };

  const showForm = !data.isLoadingDeal && !data.dealLoadError;

  return (
    <>
    <Sheet
      open={open && !closeDialog}
      onOpenChange={(v) => {
        if (!v) {
          resetInlineCreateState();
          onClose();
        }
      }}
    >
      <SheetContent
        side="right"
        initialFocus={() => document.getElementById("deal-title") ?? true}
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl data-[side=right]:lg:max-w-2xl"
      >
        <SheetHeader className="border-b px-6 py-4 pr-12">
          <SheetTitle>{isEditing ? "Editar deal" : "Nuevo deal"}</SheetTitle>
          <SheetDescription className="sr-only">
            {isEditing ? "Modifica los datos del deal y guarda los cambios." : "Completa los datos para crear un deal."}
          </SheetDescription>
        </SheetHeader>

        {showForm ? (
          <form onSubmit={handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col">
            <div data-slot="deal-form-body" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
              <DealBasicsSection
                form={form}
                projects={projects}
                hasActiveProject={hasActiveProject}
                artistProjects={data.artistProjects}
                stagesList={stagesList}
              />
              <DealValueSection
                form={form}
                settings={settings}
                projectDefaultCommissionRate={data.projectDefaultCommissionRate}
                linkedEventUtilidad={data.linkedEventUtilidad}
              />
              <DealAssociationSection
                form={form}
                associationType={associationType}
                onAssociationTypeChange={nested.handleAssociationTypeChange}
                associationQuery={data.associationQuery}
                setAssociationQuery={data.setAssociationQuery}
                contactsList={data.contactsList}
                companiesList={data.companiesList}
                nested={nested.fields}
              />
              <DealAdvancedSection
                form={form}
                isEditing={isEditing}
                orgMembers={data.orgMembers}
                selectedAssignees={selectedAssignees}
                onAssigneesChange={setSelectedAssignees}
                comments={data.comments}
                commentsProjectId={selectedProjectId || activeProject?.id || null}
                onAddComment={data.handleAddComment}
              />
            </div>

            <DealFormFooter
              isEditing={isEditing}
              canDelete={canDeleteModuleInActiveProject("deals")}
              isSubmitting={isSubmitting}
              isCreatingNested={isCreatingNested}
              onDelete={handleDeleteDeal}
              onCancel={onClose}
            />
          </form>
        ) : (
          <DealFormLoadState
            error={data.isLoadingDeal ? null : data.dealLoadError}
            onRetry={data.retryLoad}
            onCancel={onClose}
          />
        )}
      </SheetContent>
    </Sheet>

    {closeDialog && (
      <DealCloseReasonDialog
        open
        onClose={finishCloseDialog}
        dealId={closeDialog.dealId}
        dealTitle={closeDialog.dealTitle}
        currentValue={closeDialog.currentValue}
        outcome={closeDialog.outcome}
        onSaved={finishCloseDialog}
      />
    )}

    {showSetup && (
      <EventSetupDialog
        open
        onClose={() => {
          setShowSetup(null);
          onClose();
        }}
        dealId={showSetup.dealId}
        dealTitle={showSetup.dealTitle}
        projectId={showSetup.projectId}
      />
    )}
    </>
  );
}
