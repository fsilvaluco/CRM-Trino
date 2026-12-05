"use client";

// Seccion "Asociacion": contacto o empresa (con busqueda y creacion
// anidada) y la marca de show/evento.
import type { Dispatch, SetStateAction } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { FormSection } from "./FormSection";
import { NestedCompanyFields, NestedContactFields } from "./NestedContactFields";
import {
  CREATE_COMPANY_VALUE,
  CREATE_CONTACT_VALUE,
  type AssociationType,
  type DealFormData,
  type NamedItem,
} from "./deal-form-schema";
import type { NestedAssociationFields } from "./useNestedAssociation";

interface DealAssociationSectionProps {
  form: UseFormReturn<DealFormData>;
  associationType: AssociationType;
  onAssociationTypeChange: (next: AssociationType) => void;
  associationQuery: string;
  setAssociationQuery: Dispatch<SetStateAction<string>>;
  contactsList: NamedItem[];
  companiesList: NamedItem[];
  nested: NestedAssociationFields;
}

export function DealAssociationSection({
  form,
  associationType,
  onAssociationTypeChange,
  associationQuery,
  setAssociationQuery,
  contactsList,
  companiesList,
  nested,
}: DealAssociationSectionProps) {
  const {
    setValue,
    watch,
    formState: { errors },
  } = form;
  const selectedAssociationId = watch("associationId");
  const query = associationQuery.toLowerCase();
  const filteredContacts = contactsList.filter((contact) => contact.name.toLowerCase().includes(query));
  const filteredCompanies = companiesList.filter((company) => company.name.toLowerCase().includes(query));

  return (
    <FormSection id="deal-section-association" title="Asociación">
      <div className="space-y-2">
        <Label id="deal-association-type-label">Tipo de asociacion *</Label>
        <div role="group" aria-labelledby="deal-association-type-label" className="grid grid-cols-2 gap-2 sm:max-w-[calc(50%-0.5rem)]">
          <Button
            type="button"
            aria-pressed={associationType === "contacto"}
            variant={associationType === "contacto" ? "default" : "outline"}
            className="cursor-pointer"
            onClick={() => onAssociationTypeChange("contacto")}
          >
            Contacto
          </Button>
          <Button
            type="button"
            aria-pressed={associationType === "empresa"}
            variant={associationType === "empresa" ? "default" : "outline"}
            className="cursor-pointer"
            onClick={() => onAssociationTypeChange("empresa")}
          >
            Empresa
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <Label id="deal-association-label" htmlFor="deal-association-search">
          {associationType === "contacto" ? "Contacto" : "Empresa"} *
        </Label>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            id="deal-association-search"
            type="search"
            aria-label={associationType === "contacto" ? "Buscar contacto" : "Buscar empresa"}
            value={associationQuery}
            onChange={(event) => setAssociationQuery(event.target.value)}
            placeholder={associationType === "contacto" ? "Buscar contacto..." : "Buscar empresa..."}
          />
          <Select
            value={selectedAssociationId || ""}
            onValueChange={(v) => {
              if (!v) return;
              setValue("associationId", v, { shouldValidate: true });
            }}
          >
            <SelectTrigger aria-labelledby="deal-association-label" className="w-full cursor-pointer">
              <span className={selectedAssociationId ? "" : "text-muted-foreground"}>
                {selectedAssociationId === CREATE_CONTACT_VALUE
                  ? "Crear nuevo contacto"
                  : selectedAssociationId === CREATE_COMPANY_VALUE
                    ? "Crear nueva empresa"
                    : associationType === "contacto"
                      ? contactsList.find((c) => c.id === selectedAssociationId)?.name ?? "Seleccionar contacto"
                      : companiesList.find((c) => c.id === selectedAssociationId)?.name ?? "Seleccionar empresa"}
              </span>
            </SelectTrigger>
            <SelectContent>
              {associationType === "contacto" ? (
                <>
                  {filteredContacts.map((contact) => (
                    <SelectItem key={contact.id} value={contact.id}>
                      {contact.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={CREATE_CONTACT_VALUE}>+ Crear nuevo contacto</SelectItem>
                </>
              ) : (
                <>
                  {filteredCompanies.map((company) => (
                    <SelectItem key={company.id} value={company.id}>
                      {company.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={CREATE_COMPANY_VALUE}>+ Crear nueva empresa</SelectItem>
                </>
              )}
            </SelectContent>
          </Select>
        </div>
        {errors.associationId && (
          <p className="text-xs text-destructive">{errors.associationId.message}</p>
        )}

        {associationType === "contacto" && selectedAssociationId === CREATE_CONTACT_VALUE && (
          <NestedContactFields fields={nested} companiesList={companiesList} />
        )}
        {associationType === "empresa" && selectedAssociationId === CREATE_COMPANY_VALUE && (
          <NestedCompanyFields fields={nested} />
        )}
      </div>

      <div className="flex items-center gap-2">
        <Checkbox
          id="deal-is-show"
          checked={watch("isShow")}
          onCheckedChange={(v) => setValue("isShow", Boolean(v))}
        />
        <Label htmlFor="deal-is-show" className="cursor-pointer font-normal">
          Es un evento — al ganarlo, te voy a preguntar si armamos el evento
        </Label>
      </div>
    </FormSection>
  );
}
