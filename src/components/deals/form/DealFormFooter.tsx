"use client";

// Footer fijo del panel de deals y estado de carga/error del deal en edicion.
import { Button } from "@/components/ui/button";

function CancelButton({ onCancel }: { onCancel: () => void }) {
  return (
    <Button type="button" variant="outline" onClick={onCancel} className="cursor-pointer">
      Cancelar
    </Button>
  );
}

interface DealFormFooterProps {
  isEditing: boolean;
  canDelete: boolean;
  isSubmitting: boolean;
  isCreatingNested: boolean;
  onDelete: () => void;
  onCancel: () => void;
}

export function DealFormFooter({ isEditing, canDelete, isSubmitting, isCreatingNested, onDelete, onCancel }: DealFormFooterProps) {
  const busy = isSubmitting || isCreatingNested;
  return (
    <div data-slot="deal-form-footer" className="flex shrink-0 items-center justify-between gap-2 border-t bg-popover px-6 py-3">
      {isEditing && canDelete ? (
        <Button
          type="button"
          variant="ghost"
          className="cursor-pointer text-destructive hover:text-destructive"
          onClick={onDelete}
          disabled={busy}
        >
          Eliminar Deal
        </Button>
      ) : (
        <span />
      )}
      <div className="flex gap-2">
        <CancelButton onCancel={onCancel} />
        <Button type="submit" disabled={busy} className="cursor-pointer">
          {isCreatingNested ? "Creando asociado..." : isSubmitting ? "Guardando..." : isEditing ? "Actualizar Deal" : "Crear Deal"}
        </Button>
      </div>
    </div>
  );
}

export function DealFormLoadState({ error, onRetry, onCancel }: { error: string | null; onRetry: () => void; onCancel: () => void }) {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-6">
        {error ? (
          <div className="space-y-4 py-6 text-center">
            <p className="text-sm text-destructive">{error}</p>
            <Button type="button" variant="outline" className="cursor-pointer" onClick={onRetry}>
              Reintentar
            </Button>
          </div>
        ) : (
          <div className="py-10 text-center text-sm text-muted-foreground">Cargando deal...</div>
        )}
      </div>
      <div className="flex shrink-0 justify-end border-t px-6 py-3">
        <CancelButton onCancel={onCancel} />
      </div>
    </>
  );
}
