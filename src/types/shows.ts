export type ShowStatus = "cotizando" | "confirmado" | "realizado" | "cancelado";

// Estado del cierre de caja de un evento realizado, para el listado:
// "pendiente" = la caja no se ha cerrado; "firmas" = cerrada pero falta
// alguien por firmar; "firmado" = firmaron todos (equipo y externos).
export interface ClosingStatus {
  state: "pendiente" | "firmas" | "firmado";
  signed: number;
  total: number;
}

export interface TicketTier {
  id: string;
  position: number;
  label: string;
  unitPrice: number;
  quantitySold: number;
  capacity: number | null;
  statusLabel: string | null;
  // true = el tramo suma su bruto completo al ingreso, sin IVA, comisión,
  // SCD ni reparto con el venue (ej. ventas internas) -- migración 112.
  sinDescuentos: boolean;
}

// Desglose del ingreso por entradas, calculado por la base (función SQL
// event_ticket_income_breakdown). Montos en centavos.
export interface TicketBreakdown {
  tramos: number;
  bruto: number;
  brutoAfecto: number;
  brutoSinDescuentos: number;
  iva: number;
  comision: number;
  scd: number;
  descuentos: number;
  neto: number;
  splitPct: number;
  montoProyectoAfecto: number;
  ingresoCalculado: number;
  ivaPct: number;
  comisionPct: number;
  scdPct: number;
  scdBase: "bruto" | "neto";
  override: number | null;
  overrideNote: string | null;
  ingresoFinal: number;
  ingresoGuardado: number;
  gastosCalculados: number;
  gastosGuardados: number;
  cajaCerrada: boolean;
}

export interface EventContact {
  id: string;
  position: number;
  role: string | null;
  name: string;
  contactId: string | null;
  phone: string | null;
  visibleOnShare: boolean;
}

export interface TimingItem {
  id: string;
  position: number;
  timeLabel: string | null;
  activity: string;
  responsable: string | null;
  responsableContactId: string | null;
  notes: string | null;
}

export interface SetlistItem {
  id: string;
  position: number;
  title: string;
  notes: string | null;
}

export interface CostItem {
  id: string;
  position: number;
  label: string;
  category: string | null;
  responsable: string | null;
  responsableContactId: string | null;
  comprobanteUrl: string | null;
  pagado: boolean;
  comprobantePagoUrl: string | null;
  esBhe: boolean;
  liquidoAmount: number | null;
  amount: number;
  notes: string | null;
  // Solo para categoría "Bencina" -- detalle de cómo se llegó al monto
  // (km del trayecto × factor $/km), para poder editarlo sin perder el
  // cálculo. `amount` sigue siendo la fuente de verdad del gasto.
  km: number | null;
  kmRate: number | null;
}

export interface LiveShow {
  id: string;
  projectId: string | null;
  artistName: string;
  dealId: string | null;
  venueId: string | null;
  name: string;
  date: string;
  eventTime: string | null;
  venue: string;
  address: string | null;
  city: string | null;
  status: ShowStatus;
  notes: string | null;
  fee: number | null;
  ticketIncome: number | null;
  expenses: number | null;
  // Eventos de antes de que se empezara a llevar el detalle de costos en
  // la app (esa plata vive en un Excel aparte) -- fee/ticketIncome/expenses
  // quedan en 0 así que la Utilidad calculada ahí sería un número falso.
  // La UI debe mostrar "Sin información" en vez de calcularla.
  financialsUntracked: boolean;
  eventLink: string | null;
  riderLocal: string | null;
  riderBanda: string | null;
  costSheetClosedAt: string | null;
  costSheetClosingFilePath: string | null;
  costSheetClosingFileName: string | null;
  costSheetInformedAt: string | null;
  ticketSalesUrl: string | null;
  // Cuando se actualizaron por ultima vez los tramos de venta y por que via
  // (pantallazo leido con IA, link de la ticketera, o a mano) -- migracion 094.
  ticketsUpdatedAt?: string | null;
  ticketsUpdatedSource?: "pantallazo" | "link" | "manual" | string | null;
  tour: string | null;
  // Descuentos sobre la venta bruta de entradas (todos % editables,
  // siempre manuales por evento) + % de esa venta neta que le corresponde
  // al proyecto (el resto se lo queda el venue/productora y nunca entra a
  // las finanzas del evento). null = no configurado -- "Usar como
  // Entradas del evento" usa el bruto sin descuentos, igual que antes.
  ticketIvaPct: number | null;
  ticketComisionPct: number | null;
  ticketScdPct: number | null;
  ticketSplitProjectPct: number | null;
  // Sobre qué se cobra el % de SCD: el bruto (precio con IVA) o el neto
  // (bruto sin IVA). Migración 112.
  ticketScdBase?: "bruto" | "neto";
  // Ingreso por entradas fijado a mano (centavos). Si no es null, manda
  // sobre el cálculo automático de la base.
  ticketIncomeOverride?: number | null;
  ticketIncomeOverrideNote?: string | null;
  profitSplitNote: string | null;
  // Reparto de utilidad estructurado -- % de cada lado (null = usar el
  // default 70/30 en el front) y el comprobante de la transferencia
  // (se sube después de que todos firman -- es el cierre final del evento).
  profitSplitProjectPct: number | null;
  profitSplitTrinoPct: number | null;
  // Cómo se llama cada lado del reparto (migración 100). null = el
  // comportamiento de siempre: nombre del proyecto y "Sello". Se cambian en
  // eventos externos, donde el reparto es entre el cliente y Trino.
  profitSplitProjectLabel: string | null;
  profitSplitTrinoLabel: string | null;
  profitSplitTransferProofUrl: string | null;
  profitSplitTransferredAt: string | null;
  createdAt: string;
  updatedAt: string;
  projectName: string | null;
  dealTitle: string | null;
  // Solo lo devuelve el listado (GET /api/eventos). null/ausente = el
  // evento no lleva etiqueta de cierre.
  closingStatus?: ClosingStatus | null;
}
