import type { VtdCajaAlmacenInfo } from '../shared/cajaAlmacen'
import type { AnulacionResultado, AnulacionSolicitud, CambioMetodoEstado, CambioMetodoSolicitud, CambioMetodoSolicitudNueva, CambioMetodoSolicitudResultado, AnulacionSolicitudEstado, AnulacionSolicitudResultado, BorradorOperacionRecord,BorradorOperacionTipo, CashSessionRecord, CobrarVtdResultado, CustomerRecord, OrderView, QuoteDraft, VentaDirectaRecord, VtdPorCobrar } from '../shared/models'
import type { Product } from '../../types'
import type { CategoriaPedido } from '../../domain/orders/segmentoPedido'

export interface PageRequest { page:number; pageSize:number }
export interface Page<T> { items:T[]; page:number; pageSize:number; total:number }
export interface Versioned { version:number; updatedAt:string }
export interface MutationContext { expectedVersion?:number; idempotencyKey?:string; actorId?:string }
export interface DateRange { from?:string; to?:string }
export interface SalePortRecord extends Versioned {
  id:string
  status:'pending_payment'|'confirmed'|'cancelled'
  totalCents:number
  paidCents:number
}
export interface PaymentPortRecord extends Versioned {
  id:string
  saleId:string
  status:'pending'|'confirmed'|'rejected'
  method:string
  amountCents:number
}

export interface ProductRepository {
  search(input:{query?:string;category?:string;active?:boolean;page:PageRequest}):Promise<Page<Product>>
  getById(id:string):Promise<Product|null>
}
export interface InventoryRepository {
  getAvailability(input:{productIds:string[];locationIds?:string[]}):Promise<Array<{productId:string;locationId:string;physical:number;reserved:number;available:number;updatedAt:string}>>
  simulateAllocation(input:{productId:string;quantity:number;preferredLocations:string[]}):Promise<{allocations:Array<{locationId:string;quantity:number}>;pending:number}>
}
export interface CustomerRepository {
  list(input:{query?:string;type?:CustomerRecord['type'];page:PageRequest}):Promise<Page<CustomerRecord & Versioned>>
  getById(id:string):Promise<(CustomerRecord & Versioned)|null>
  save(value:CustomerRecord & Partial<Versioned>,context:MutationContext):Promise<CustomerRecord & Versioned>
}
export interface QuoteRepository {
  list(input:{query?:string;status?:QuoteDraft['status'];channel?:QuoteDraft['channel'];dates?:DateRange;page:PageRequest}):Promise<Page<QuoteDraft & Versioned>>
  getById(id:string):Promise<(QuoteDraft & Versioned)|null>
  save(value:QuoteDraft & Partial<Versioned>,context:MutationContext):Promise<QuoteDraft & Versioned>
  duplicate(id:string,context:MutationContext):Promise<QuoteDraft & Versioned>
}
export interface OrderRepository {
  // Brief P1: categorias filtra por pedido.categoria del lado del servidor (segmento
  // Retail/Wholesale de la pantalla de Pedidos) — undefined/omitido = sin filtro.
  list(input:{query?:string;status?:OrderView['status'];channel?:OrderView['channel'];categorias?:CategoriaPedido[];dates?:DateRange;page:PageRequest}):Promise<Page<OrderView & Versioned>>
  getById(id:string):Promise<(OrderView & Versioned)|null>
  save(value:OrderView & Partial<Versioned>,context:MutationContext):Promise<OrderView & Versioned>
}
export interface SaleCheckoutLine { productId:string; quantity:number; unitPriceCents:number; listPriceCents?:number; sourceLocation?:'Tienda'|'Almacén'; presentacionId?:number; isCustomItem?:boolean; description?:string; unitOfMeasure?:string }
// Brief Caja-1 A2: receivedCents — el efectivo que entregó el cliente, solo tiene
// sentido para 'cash'. Opcional: nada obliga a mandarlo (Pago mixto puede no incluir
// el campo "Recibido" para la porción de efectivo).
// referencia: solo relevante para cobrar_vtd/TRANSFERENCIA (ver VentaDirectaRepository.cobrarVtd) — registrar_venta/checkout no lo usa.
export interface SaleCheckoutPayment { method:'cash'|'qr'|'transfer'; amountCents:number; receivedCents?:number; referencia?:string }
// Brief Caja-1 A1: numero — VTA-2026-NNNNN, asignado atómicamente por _registrar_venta_nucleo.
export interface SaleCheckoutResult { saleId:string; numero?:string; subtotalCents:number; discountCents:number; totalCents:number; isRetry?:boolean; balanceAppliedCents?:number; balanceRemainingCents?:number }
export interface SaleRepository {
  getById(id:string):Promise<SalePortRecord|null>
  confirm(id:string,context:MutationContext&{idempotencyKey:string}):Promise<SalePortRecord>
  cancel(id:string,reason:string,context:MutationContext&{idempotencyKey:string}):Promise<SalePortRecord>
  /**
   * Atomic checkout against the backend's `registrar_venta` RPC (lines + payments +
   * cash session in one call). Additive alongside the legacy confirm/cancel two-step
   * shape above, which the mock backend still uses. `idempotencyKey` is required so a
   * lost response and a cajero retry reuse the same key instead of registering the sale twice.
   */
  checkout(input:{lines:SaleCheckoutLine[];payments:SaleCheckoutPayment[];cashSessionId:string;customerId?:string;discountCents?:number;balanceCents?:number},context:MutationContext&{idempotencyKey:string}):Promise<SaleCheckoutResult>
}
// No Supabase adapter for this port — registrar_venta records payment atomically with the sale, there is no standalone payment step in the backend. Kept for the mock backend only.
export interface PaymentRepository {
  register(input:{saleId:string;method:string;amountCents:number;components?:Array<{method:string;amountCents:number}>},context:MutationContext&{idempotencyKey:string}):Promise<PaymentPortRecord>
}
export interface CashRepository {
  list(input:{register?:string;status?:CashSessionRecord['status'];page:PageRequest}):Promise<Page<CashSessionRecord & Versioned>>
  getById(id:string):Promise<(CashSessionRecord & Versioned)|null>
  open(input:{register:string;openingCents:number},context:MutationContext&{idempotencyKey:string}):Promise<CashSessionRecord & Versioned>
  close(id:string,countedCents:number,context:MutationContext&{idempotencyKey:string}):Promise<CashSessionRecord & Versioned>
  addMovement(sessionId:string,input:{type:'income'|'expense';method:'cash'|'qr'|'transfer';amountCents:number;note:string},context:MutationContext&{idempotencyKey:string}):Promise<CashSessionRecord & Versioned>
  registerAdvance(input:{orderId:string;amountCents:number;method:'cash'|'qr'|'transfer'|'deposit'|'sigep'|'check';sessionId:string},context:MutationContext&{idempotencyKey:string}):Promise<{movementId:string}>
  registerPayment(input:{customerId:string;orderId?:string;amountCents:number;method:'cash'|'qr'|'transfer'|'deposit'|'sigep'|'check';sessionId:string; noImputar?: boolean; aplicaciones?: Array<{ partidaId: number; monto: number }>; referencia?: string; anticipoMotivo?: string; anticipoDetalle?: string; modo?: 'PEDIDOS' | 'CUENTA' | 'ANTICIPO'},context:MutationContext&{idempotencyKey:string}):Promise<{movementId:string; pagoId?:string; saldoProvisional?:number}>
}
// Brief VTD: abrir_venta/completar_venta/ajustar_venta_abierta/anular_venta — deliberadamente
// separado de SaleRepository (registrar_venta es atómico crea+cobra; acá el punto entero es
// que abrir deja la venta ABIERTA sin tocar Kardex, ver 2.5 del brief). listAbiertas acota a
// una sesión de caja: "vida útil = el turno" (brief 2.4) — no hay bandeja global de VTD.
export interface VentaDirectaAbrirLine { productId:string; presentacionId?:number; cantidadPresentacion:number; unitPriceCents:number; listPriceCents?:number }
export interface VentaDirectaRepository {
  listAbiertas(sesionCajaId:string):Promise<VentaDirectaRecord[]>
  getById(id:string):Promise<VentaDirectaRecord|null>
  abrir(input:{lines:VentaDirectaAbrirLine[];ubicacionId:number;cashSessionId:string;payments?:SaleCheckoutPayment[];customerId?:string;discountCents?:number},context:MutationContext&{idempotencyKey:string}):Promise<VentaDirectaRecord&{isRetry?:boolean}>
  completar(id:string,context:MutationContext):Promise<VentaDirectaRecord>
  // ajustes: solo reduce (nunca sube) — la RPC rechaza subir; ver brief 2.5. motivo es
  // obligatorio (rechazo/cambio de cantidad) — la RPC lo exige apenas alguna línea cambia.
  ajustar(id:string,ajustes:Array<{lineaId:string;cantidadPresentacion:number}>,cashSessionId:string|undefined,motivo:string,context:MutationContext):Promise<VentaDirectaRecord>
  // motivo: obligatorio (>= 5) — anular_venta lo exige y solo Ness/gerente pueden anular (app_puede_anular).
  anular(id:string,cashSessionId:string|undefined,motivo:string,context:MutationContext):Promise<VentaDirectaRecord>
  // Brief Caja VTD: cobro de VTD postcobrado por caja — cobrar_vtd, independiente de
  // abrir_venta/completar_venta (no toca Kardex). listPorCobrar lee v_vtd_por_cobrar.
  listPorCobrar():Promise<VtdPorCobrar[]>
  // Bandeja sobre VTD de Caja–Almacén (vtd_info / vtd_*): la base busca la operación de cada VTD.
  infoCajaAlmacen(ventaIds:string[]):Promise<VtdCajaAlmacenInfo[]>
  cobrarVtdBandeja(input:{ventaId:string;sesionCajaId:string;pagos:SaleCheckoutPayment[]},context:{idempotencyKey:string}):Promise<CobrarVtdResultado>
  ajustarVtdBandeja(ventaId:string,lineas:{linea_id:number;cantidad_presentacion:number}[],motivo:string,devolucion?:object):Promise<void>
  rechazarVtdBandeja(ventaId:string,motivo:string,devolucionRealizada:boolean,referencia:string):Promise<void>
  pagoPosteriorVtdBandeja(ventaId:string,motivo:string,contacto:string|undefined):Promise<void>
  cobrarVtd(input:{ventaIds:string[];sesionCajaId:string;pagos:SaleCheckoutPayment[]},context:MutationContext&{idempotencyKey:string}):Promise<CobrarVtdResultado>
  // Entrega sin cobro: solo VTD ABIERTA sin pago; motivo >= 5 caracteres, contacto obligatorio sin cliente.
  marcarPagoPosterior(ventaId:string,motivo:string,contacto:string|undefined):Promise<void>
}

// Anulación de tickets (VTA + VTD). Los permisos y la sesión de la devolución los decide la base.
export interface AnulacionRepository {
  /** app_puede_anular(): solo Ness y el gerente (tabla anulador_autorizado), nunca derivado de rol/permisos. */
  puedeAnular():Promise<boolean>
  anular(ventaId:string,motivo:string):Promise<AnulacionResultado>
  solicitar(ventaId:string,motivo:string):Promise<AnulacionSolicitudResultado>
  retirar(solicitudId:string):Promise<void>
  aprobar(solicitudId:string,nota?:string):Promise<AnulacionResultado>
  rechazar(solicitudId:string,nota:string):Promise<void>
  /** estado undefined = SOLICITADA; null = todos los estados. */
  listar(estado?:AnulacionSolicitudEstado|null,limite?:number):Promise<AnulacionSolicitud[]>
}

// Cambio de método de pago: solo pide el cajero; resuelven Ness y el gerente (app_puede_anular).
export interface CambioMetodoRepository {
  solicitar(solicitud:CambioMetodoSolicitudNueva):Promise<CambioMetodoSolicitudResultado>
  /** Solo quien la pidió, mientras esté SOLICITADA. */
  retirar(solicitudId:string):Promise<void>
  aprobar(solicitudId:string,nota?:string):Promise<void>
  rechazar(solicitudId:string,nota:string):Promise<void>
  /** estado undefined = SOLICITADA; null = todos. Los aprobadores ven todas; los demás solo las suyas. */
  listar(estado?:CambioMetodoEstado|null,limite?:number):Promise<CambioMetodoSolicitud[]>
}

// Brief S1 — borrador_operacion: guardado explícito y cross-device, distinto de
// SuspendedSaleRepository (retail-only, localStorage). save() sin `id` inserta; con `id`
// actualiza (el backend renueva expira_en/actualizado_en por trigger, nunca acá).
export interface BorradorOperacionRepository {
  list():Promise<BorradorOperacionRecord[]>
  getById(id:string):Promise<BorradorOperacionRecord|null>
  save(input:{id?:string;tipo:BorradorOperacionTipo;sucursalId?:number;titulo?:string;contenido:unknown},context:MutationContext):Promise<BorradorOperacionRecord>
  remove(id:string,context:MutationContext):Promise<void>
}

export interface SuspendedSaleRepository<T extends {id:string}> {
  list(input:{query?:string;page:PageRequest}):Promise<Page<T & Versioned>>
  save(value:T & Partial<Versioned>,context:MutationContext):Promise<T & Versioned>
  getById(id:string):Promise<(T & Versioned)|null>
  remove(id:string,context:MutationContext):Promise<void>
}
