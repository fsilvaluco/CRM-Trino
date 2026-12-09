"use client";

// Campos para crear un contacto (y opcionalmente su empresa) o una empresa
// sin salir del formulario de deals.
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CREATE_COMPANY_VALUE, NO_COMPANY_VALUE, type NamedItem } from "./deal-form-schema";
import type { NestedAssociationFields } from "./useNestedAssociation";

export function NestedContactFields({ fields, companiesList }: { fields: NestedAssociationFields; companiesList: NamedItem[] }) {
  return (
    <div className="mt-2 space-y-2 rounded-md border p-3">
      <div className="space-y-1.5">
        <Label htmlFor="new-contact-name">Nombre contacto *</Label>
        <Input
          id="new-contact-name"
          value={fields.newContactName}
          onChange={(event) => fields.setNewContactName(event.target.value)}
          placeholder="Ej: Juan Perez"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="new-contact-email">Email</Label>
          <Input
            id="new-contact-email"
            type="email"
            value={fields.newContactEmail}
            onChange={(event) => fields.setNewContactEmail(event.target.value)}
            placeholder="juan@empresa.com"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="new-contact-phone">Telefono</Label>
          <Input
            id="new-contact-phone"
            value={fields.newContactPhone}
            onChange={(event) => fields.setNewContactPhone(event.target.value)}
            placeholder="+56 9..."
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="new-contact-company">Empresa (opcional)</Label>
        <Select
          value={fields.newContactCompanyId}
          onValueChange={(value) => fields.setNewContactCompanyId(value ?? NO_COMPANY_VALUE)}
        >
          <SelectTrigger id="new-contact-company" className="cursor-pointer">
            <SelectValue placeholder="Seleccionar empresa">
              {fields.newContactCompanyId === NO_COMPANY_VALUE
                ? "Sin empresa (persona natural)"
                : fields.newContactCompanyId === CREATE_COMPANY_VALUE
                  ? "+ Crear nueva empresa"
                  : companiesList.find((company) => company.id === fields.newContactCompanyId)?.name}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_COMPANY_VALUE}>Sin empresa (persona natural)</SelectItem>
            <SelectItem value={CREATE_COMPANY_VALUE}>+ Crear nueva empresa</SelectItem>
            {companiesList.map((company) => (
              <SelectItem key={company.id} value={company.id}>
                {company.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {fields.newContactCompanyId === CREATE_COMPANY_VALUE && (
        <div className="space-y-1.5">
          <Label htmlFor="new-company-name">Nombre empresa nueva *</Label>
          <Input
            id="new-company-name"
            value={fields.newCompanyName}
            onChange={(event) => fields.setNewCompanyName(event.target.value)}
            placeholder="Ej: Empresa X"
          />
        </div>
      )}
    </div>
  );
}

export function NestedCompanyFields({ fields }: { fields: NestedAssociationFields }) {
  return (
    <div className="mt-2 space-y-2 rounded-md border p-3">
      <div className="space-y-1.5">
        <Label htmlFor="quick-company-name">Nombre empresa *</Label>
        <Input
          id="quick-company-name"
          value={fields.newCompanyName}
          onChange={(event) => fields.setNewCompanyName(event.target.value)}
          placeholder="Ej: Empresa X"
        />
      </div>
    </div>
  );
}
