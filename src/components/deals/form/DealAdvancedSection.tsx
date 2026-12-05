"use client";

// Seccion "Avanzado": probabilidad, cierre estimado, notas, link de
// referencia, responsables y comentarios (solo al editar).
import type { UseFormReturn } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AssigneeSelector, type OrgMember } from "@/components/shared/AssigneeSelector";
import { CommentsWithMentions } from "@/components/shared/CommentsWithMentions";
import { FormSection } from "./FormSection";
import type { DealComment, DealFormData } from "./deal-form-schema";

interface DealAdvancedSectionProps {
  form: UseFormReturn<DealFormData>;
  isEditing: boolean;
  orgMembers: OrgMember[];
  selectedAssignees: string[];
  onAssigneesChange: (ids: string[]) => void;
  comments: DealComment[];
  commentsProjectId: string | null;
  onAddComment: (content: string, mentionedUserIds: string[]) => Promise<boolean>;
}

export function DealAdvancedSection({
  form,
  isEditing,
  orgMembers,
  selectedAssignees,
  onAssigneesChange,
  comments,
  commentsProjectId,
  onAddComment,
}: DealAdvancedSectionProps) {
  const { register } = form;

  return (
    <FormSection id="deal-section-advanced" title="Avanzado">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="deal-probability">Probabilidad (%)</Label>
          <Input id="deal-probability" type="number" min="0" max="100" {...register("probability")} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="deal-expected-close">Cierre estimado</Label>
          <Input id="deal-expected-close" type="date" {...register("expectedClose")} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="deal-notes">Notas</Label>
        <Textarea id="deal-notes" {...register("notes")} rows={2} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="deal-reference-url">Link de referencia</Label>
        <Input id="deal-reference-url" placeholder="https://..." {...register("referenceUrl")} />
      </div>

      <AssigneeSelector
        orgMembers={orgMembers}
        selectedAssignees={selectedAssignees}
        onChange={onAssigneesChange}
      />

      {isEditing && (
        <div className="space-y-2 border-t pt-3">
          <Label>Comentarios ({comments.length})</Label>
          <CommentsWithMentions
            comments={comments}
            projectId={commentsProjectId}
            orgMembers={orgMembers}
            onSubmit={onAddComment}
          />
        </div>
      )}
    </FormSection>
  );
}
