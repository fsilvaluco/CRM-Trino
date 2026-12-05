"use client";

// Seccion "Basico": proyecto, artista beneficiado (si el proyecto es un
// sello), titulo y etapa.
import type { UseFormReturn } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { FormSection } from "./FormSection";
import { NO_ARTIST_VALUE, type DealFormData, type NamedItem, type StageItem } from "./deal-form-schema";

interface DealBasicsSectionProps {
  form: UseFormReturn<DealFormData>;
  projects: NamedItem[];
  hasActiveProject: boolean;
  artistProjects: NamedItem[];
  stagesList: StageItem[];
}

export function DealBasicsSection({ form, projects, hasActiveProject, artistProjects, stagesList }: DealBasicsSectionProps) {
  const {
    register,
    setValue,
    watch,
    formState: { errors },
  } = form;
  const selectedProjectId = watch("projectId");
  const artistProjectId = watch("artistProjectId");
  const stageId = watch("stageId");

  return (
    <FormSection id="deal-section-basics" title="Básico">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="deal-project">Proyecto</Label>
          <Select
            value={selectedProjectId || ""}
            onValueChange={(v) => {
              if (!v) return;
              setValue("projectId", v);
            }}
            disabled={hasActiveProject}
          >
            <SelectTrigger id="deal-project" className="w-full cursor-pointer disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground">
              <span className={selectedProjectId ? "" : "text-muted-foreground"}>
                {projects.find((p) => p.id === selectedProjectId)?.name ?? "Sin proyecto"}
              </span>
            </SelectTrigger>
            <SelectContent>
              {projects.length > 0 ? (
                projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))
              ) : (
                <div className="px-2 py-1.5 text-sm text-muted-foreground">No hay proyectos asignados</div>
              )}
            </SelectContent>
          </Select>
          {errors.projectId && (
            <p className="text-xs text-destructive">{errors.projectId.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="deal-stage">Etapa</Label>
          <Select value={stageId || ""} onValueChange={(v) => v && setValue("stageId", v)}>
            <SelectTrigger id="deal-stage" className="w-full cursor-pointer">
              <span className={stageId ? "" : "text-muted-foreground"}>
                {stagesList.find((s) => s.id === stageId)?.name ?? "Primera etapa"}
              </span>
            </SelectTrigger>
            <SelectContent>
              {stagesList.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {artistProjects.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="deal-artist-project">Artista beneficiado</Label>
          <Select
            value={artistProjectId || ""}
            onValueChange={(v) => setValue("artistProjectId", !v || v === NO_ARTIST_VALUE ? "" : v)}
          >
            <SelectTrigger id="deal-artist-project" className="w-full cursor-pointer">
              <span className={artistProjectId ? "" : "text-muted-foreground"}>
                {artistProjects.find((p) => p.id === artistProjectId)?.name ??
                  "Ninguno (trato general del sello)"}
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_ARTIST_VALUE}>
                Ninguno (trato general del sello)
              </SelectItem>
              {artistProjects.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            El trato lo sigues gestionando desde {projects.find((p) => p.id === selectedProjectId)?.name ?? "este proyecto"},
            pero aparece tambien (solo lectura) en el pipeline del artista elegido.
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="deal-title">Titulo *</Label>
        <Input id="deal-title" {...register("title")} placeholder="Ej: Servicio Premium - Empresa X" />
        {errors.title && (
          <p className="text-xs text-destructive">{errors.title.message}</p>
        )}
      </div>
    </FormSection>
  );
}
