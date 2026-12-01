import type { VtdCajaAlmacenInfo } from '../../application/shared/cajaAlmacen'
import type { SaleCheckoutPayment } from '../../application/ports/repositories'
import { QuoteService } from '../../application/quotations/QuoteService'
import { OrderService } from '../../application/orders/OrderService'
import { CustomerService } from '../../application/customers/CustomerService'
import { CashService } from '../../application/cash/CashService'
import type { CashSessionRecord, CustomerRecord, OrderView, QuoteDraft } from '../../application/shared/models'
import { LocalStorageRepository } from './localStore'
import { cashSeeds, customerSeeds, orderSeeds, quoteSeeds } from './seeds'
import { LocalIdempotencyService } from '../../application/idempotency/IdempotencyService'
import { SensitiveOperationExecutor } from '../../application/idempotency/SensitiveOperationExecutor'
import { transferService as rawTransferService, type CreateTransferInput } from './TransferRepository.mock'
import { ventaDirectaMockRepository } from './VentaDirectaRepository.mock'
import { anulacionMockRepository } from './AnulacionRepository.mock'
import { cambioMetodoMockRepository } from './CambioMetodoRepository.mock'
import type { BorradorOperacionTipo, VentaDirectaRecord } from '../../application/shared/models'
import { borradorOperacionMockRepository } from './BorradorOperacionRepository.mock'
import { mockAuthSessionProvider } from './MockAuthSessionProvider'
import type { TransferDispatchLine, TransferEstado, TransferRecord } from '../../application/shared/models'
import { configRepository } from './ConfigRepository.mock'
import { reportsRepository } from './ReportsRepository.mock'
import { comisionesRepository } from './ComisionRepository.mock'
import { channelToCategoria, type CategoriaPedido } from '../supabase/mappers'
import { ordenEscenario, PEDIDO_ESCENARIO_ID } from './PedidoEdicion.escenario'
import { pedidoEdicionMock } from './PedidoEdicion.mock'

export const pedidoEdicionService = pedidoEdicionMock

export const configService = configRepository
export const reportsService = reportsRepository
export const comisionesService = comisionesRepository

export const quoteService = new QuoteService(new LocalStorageRepository<QuoteDraft>('roari-quotes-v1', quoteSeeds))
const rawOrderService = new OrderService(new LocalStorageRepository<OrderView>('roari-orders-v1', orderSeeds))
const currentMockActorId = async (): Promise<string> => {
  const session = await mockAuthSessionProvider.getSession()
  return session?.user.email ?? session?.user.name ?? 'pos'
}
export const orderService = {
  // Brief P1: mismo shape que el facade de Supabase — filtra por categoria (derivada de
  // channel acá, ya que el mock no tiene una columna categoria propia). El mock no tiene
  // volumen real para que esto importe en la práctica, pero mantiene los dos backends
  // intercambiables sin condicionales en el llamador.
  list: (input?: { categorias?: CategoriaPedido[] }) =>
    rawOrderService.list().then((stored) => {
      // PED-2026-00706 (escenario de edición de pedidos) siempre está, aunque el localStorage venga de antes.
      const items = stored.some((o) => o.id === String(PEDIDO_ESCENARIO_ID)) ? stored : [ordenEscenario(), ...stored]
      return input?.categorias?.length ? items.filter((o) => input.categorias!.includes(channelToCategoria(o.channel))) : items
    }),
  getById: (id: string) => rawOrderService.getById(id).then((order) => order ?? (id === String(PEDIDO_ESCENARIO_ID) ? ordenEscenario() : null)),
  save: (order: OrderView) => rawOrderService.save(order),
  partialDispatch: (id: string) => rawOrderService.partialDispatch(id),
  cancel: async (id: string, motivo: string) => rawOrderService.cancel(id, motivo, await currentMockActorId()),
  restore: async (id: string, motivo: string) => rawOrderService.restore(id, motivo, await currentMockActorId()),
}
export const customerService = new CustomerService(new LocalStorageRepository<CustomerRecord>('roari-customers-v1', customerSeeds))
const rawCashService = new CashService(new LocalStorageRepository<CashSessionRecord>('roari-cash-v1', cashSeeds))
export const sensitiveOperations = new SensitiveOperationExecutor(new LocalIdempotencyService())
export { productRepository, getStockByProduct, getStockByProductsBatch, getDisponibilidadPedido, getStockBySucursalBatch, listPresentations, listLineIdentifiers, listBrands, listFrecuentes } from './ProductRepository.mock'

// Only one mock caja exists, mirroring the real backend's single "Caja Tienda".
const MOCK_REGISTER = 'Caja 01 · Sucursal Central'

/**
 * Facade over CashService that exposes a call shape shared with the Supabase
 * adapter (src/infrastructure/supabase/services.ts's cashService), so
 * CashPage/PaymentModal/OrdersPage can call one shape regardless of backend.
 */
export const cashService = {
  list: () => rawCashService.list(),
  async getOpenSession(): Promise<CashSessionRecord | null> {
    const sessions = await rawCashService.list()
    return sessions.find((session) => session.status === 'open') ?? null
  },
  open: (openingCents: number) => rawCashService.open(MOCK_REGISTER, openingCents),
  close: async (id: string, countedCents: number) => {
    const session = (await rawCashService.list()).find((s) => s.id === id)
    if (!session) throw new Error('Sesión de caja no encontrada')
    return rawCashService.close(session, countedCents)
  },
  addMovement: async (sessionId: string, type: 'income' | 'expense', method: 'cash' | 'qr' | 'transfer', amountCents: number, note: string) => {
    const session = (await rawCashService.list()).find((s) => s.id === sessionId)
    if (!session) throw new Error('Sesión de caja no encontrada')
    return rawCashService.addMovement(session, type, amountCents, note, method)
  },
  // Mock retail flow has never modeled orden-linked advances against a real pedido table;
  // deliberately kept minimal per the brief ("don't over-build this for mock") — it just
  // records an income movement tagged with the order id in the note.
  registerAdvance: async (orderId: string, amountCents: number, method: 'cash' | 'qr' | 'transfer' | 'deposit' | 'sigep' | 'check', sessionId: string, idempotencyKey?: string) => {
    void idempotencyKey
    const session = (await rawCashService.list()).find((s) => s.id === sessionId)
    if (!session) throw new Error('Sesión de caja no encontrada')
    // El mock solo distingue cash/qr/transfer en su store; depósito/SIGEP/cheque se
    // registran como 'transfer' con el detalle real en la nota (igual que registerPayment).
    const mockMethod: 'cash' | 'qr' | 'transfer' = method === 'cash' || method === 'qr' ? method : 'transfer'
    const extraNota = method === 'deposit' ? ' · Depósito bancario' : method === 'sigep' ? ' · SIGEP' : method === 'check' ? ' · Cheque' : ''
    const updated = await rawCashService.addMovement(session, 'income', amountCents, `Anticipo pedido ${orderId}${extraNota}`, mockMethod)
    const movement = updated.movements[updated.movements.length - 1]
    return { movementId: movement.id }
  },
  // No real pedido/movimiento_caja link exists in the mock store; history is deliberately
  // skipped rather than faking a persistence layer that doesn't otherwise exist in mock mode.
  getAdvancesForOrder: async (orderId: string): Promise<Array<{ id: string; amountCents: number; method: string | null; note: string; at: string }>> => { void orderId; return [] },
  // Igual que registerAdvance: el mock no tiene una tabla movimiento_caja real, así que
  // depósito/SIGEP/cheque se registran como 'transfer' (el mock sólo distingue cash/qr/
  // transfer) con la nota indicando el método real. No hay puente a Hermes en modo mock.
  // idempotencyKey: aceptado por forma compartida con el facade de Supabase — el mock no
  // tiene protección de reintento real (no hay tabla movimiento_caja con clave única acá).
  registerPayment: async (input: { customerId: string; orderId?: string; amountCents: number; method: 'cash' | 'qr' | 'transfer' | 'deposit' | 'sigep' | 'check'; sessionId: string; idempotencyKey?: string; noImputar?: boolean; aplicaciones?: Array<{ partidaId: number; monto: number }>; referencia?: string; anticipoMotivo?: string; anticipoDetalle?: string; modo?: 'PEDIDOS' | 'CUENTA' | 'ANTICIPO' }) => {
    const session = (await rawCashService.list()).find((s) => s.id === input.sessionId)
    if (!session) throw new Error('Sesión de caja no encontrada')
    const mockMethod: 'cash' | 'qr' | 'transfer' = input.method === 'cash' || input.method === 'qr' ? input.method : 'transfer'
    const extraNota = input.method === 'deposit' ? ' · Depósito bancario' : input.method === 'sigep' ? ' · SIGEP' : input.method === 'check' ? ' · Cheque' : ''
    const nota = `Pago cliente ${input.customerId}${input.orderId ? ` · Pedido ${input.orderId}` : ''}${extraNota}`
    const updated = await rawCashService.addMovement(session, 'income', input.amountCents, nota, mockMethod)
    const movement = updated.movements[updated.movements.length - 1]
    return { movementId: movement.id }
  },
  expected: (session: CashSessionRecord) => rawCashService.expected(session),
}

/**
 * Mock "checkout" facade matching the shape saleService.checkout will have in Supabase
 * mode. Since mock retail has no inventory/Kardex to touch, this simply requires an open
 * cash session, records the sale total as an income movement per payment leg, and returns
 * a synthetic result. PaymentModal in mock mode does NOT currently call this (see report -
 * mock UX kept exactly as-is to avoid requiring a cash session for retail checkout that
 * never needed one); it exists so the facade shapes are symmetric and testable.
 */
export const saleService = {
  // `operationId` no se usa acá (el mock no tiene idempotencia real) — solo mantiene la
  // forma del input compartida con supabaseServices.saleService.checkout.
  async checkout(input: { lines: Array<{ productId: string; quantity: number; unitPriceCents: number }>; payments: Array<{ method: 'cash' | 'qr' | 'transfer'; amountCents: number }>; cashSessionId: string; discountCents?: number; operationId?: string }) {
    const session = (await rawCashService.list()).find((s) => s.id === input.cashSessionId)
    if (!session || session.status !== 'open') throw new Error('No hay una sesión de caja abierta')
    const subtotalCents = input.lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0)
    const discountCents = input.discountCents ?? 0
    const totalCents = input.payments.reduce((sum, payment) => sum + payment.amountCents, 0)
    let current = session
    for (const payment of input.payments) {
      current = await rawCashService.addMovement(current, 'income', payment.amountCents, 'Venta mock', payment.method)
    }
    return { saleId: crypto.randomUUID(), numero: undefined as string | undefined, subtotalCents, discountCents, totalCents, isRetry: false }
  },
  // Brief Caja-1 B1: sin equivalente mock — el modo mock no persiste `venta`/`venta_pago`
  // reales (PaymentModal ni siquiera llama a este checkout hoy, ver comentario arriba),
  // así que no hay nada que releer para un ticket. Mantiene la forma del facade.
  async getTicket() {
    return null
  },
}

const currentMockActor = async (): Promise<string> => {
  const session = await mockAuthSessionProvider.getSession()
  return session?.user.name ?? 'Usuario POS'
}

export const transferService = {
  getById(id: string) {
    return rawTransferService.getById(id)
  },
  async list(filters?: { estado?: TransferEstado }): Promise<TransferRecord[]> {
    return rawTransferService.list(filters)
  },
  async create(input: CreateTransferInput): Promise<TransferRecord> {
    const actor = await currentMockActor()
    return rawTransferService.create(input, actor)
  },
  async dispatch(id: string, lines?: TransferDispatchLine[]): Promise<TransferRecord> {
    const actor = await currentMockActor()
    return rawTransferService.dispatch(id, actor, lines)
  },
  async recover(id: string) {
    return rawTransferService.recover(id, await currentMockActor())
  },
  async revert(id: string, nota?: string): Promise<TransferRecord> {
    const actor = await currentMockActor()
    return rawTransferService.revert(id, actor, nota)
  },
  async receive(id: string, lines: null | Array<{ lineaId: string; cantidadBase: number }>): Promise<TransferRecord> {
    const actor = await currentMockActor()
    return rawTransferService.receive(id, lines, actor)
  },
  async cancel(id: string, nota?: string): Promise<TransferRecord> {
    const actor = await currentMockActor()
    return rawTransferService.cancel(id, actor, nota)
  },
}

export const borradorOperacionService = {
  async list() {
    const session = await mockAuthSessionProvider.getSession()
    return borradorOperacionMockRepository.list(session?.user.id ?? 'anon')
  },
  getById: (id: string) => borradorOperacionMockRepository.getById(id),
  async save(input: { id?: string; tipo: BorradorOperacionTipo; sucursalId?: number; titulo?: string; contenido: unknown }) {
    const session = await mockAuthSessionProvider.getSession()
    return borradorOperacionMockRepository.save(input, session?.user.id ?? 'anon')
  },
  remove: (id: string) => borradorOperacionMockRepository.remove(id),
}

export const anulacionService = anulacionMockRepository
export const cambioMetodoService = cambioMetodoMockRepository

export const ventaDirectaService = {
  getUbicacionVentasDirectas(): Promise<number> {
    return ventaDirectaMockRepository.getUbicacionVentasDirectas()
  },
  listAbiertas(sesionCajaId: string): Promise<VentaDirectaRecord[]> {
    return ventaDirectaMockRepository.listAbiertas(sesionCajaId)
  },
  getById(id: string): Promise<VentaDirectaRecord | null> {
    return ventaDirectaMockRepository.getById(id)
  },
  async abrir(input: Parameters<typeof ventaDirectaMockRepository.abrir>[0] & { operationId?: string }): Promise<VentaDirectaRecord & { isRetry?: boolean }> {
    const actor = await currentMockActor()
    const created = await ventaDirectaMockRepository.abrir(input, actor)
    return { ...created, isRetry: false }
  },
  completar(id: string): Promise<VentaDirectaRecord> {
    return ventaDirectaMockRepository.completar(id)
  },
  ajustar(id: string, ajustes: Array<{ lineaId: string; cantidadPresentacion: number }>, _cashSessionId: string | undefined, motivo: string): Promise<VentaDirectaRecord> {
    return ventaDirectaMockRepository.ajustar(id, ajustes, motivo)
  },
  anular(id: string, _cashSessionId: string | undefined, motivo: string): Promise<VentaDirectaRecord> {
    return ventaDirectaMockRepository.anular(id, motivo)
  },
  listPorCobrar() {
    return ventaDirectaMockRepository.listPorCobrar()
  },
  marcarPagoPosterior(ventaId: string, motivo: string, contacto?: string): Promise<void> {
    return ventaDirectaMockRepository.marcarPagoPosterior(ventaId, motivo, contacto)
  },
  // El mock no tiene operaciones Caja–Almacén: vtd_info responde caja_almacen=false y la bandeja usa el camino directo.
  infoCajaAlmacen(ventaIds: string[]): Promise<VtdCajaAlmacenInfo[]> {
    return Promise.resolve(ventaIds.map((ventaId) => ({ ventaId, cajaAlmacen: false, operacionCerrada: false, turnoAbierto: false, version: 0, faltante: null, lineas: [] })))
  },
  async cobrarVtdBandeja(input: { ventaId: string; sesionCajaId: string; pagos: SaleCheckoutPayment[] }) {
    return ventaDirectaMockRepository.cobrarVtd({ ventaIds: [input.ventaId], sesionCajaId: input.sesionCajaId, pagos: input.pagos })
  },
  async ajustarVtdBandeja(ventaId: string, lineas: { linea_id: number; cantidad_presentacion: number }[], motivo: string, _devolucion?: object): Promise<void> {
    void _devolucion
    await ventaDirectaMockRepository.ajustar(ventaId, lineas.map((l) => ({ lineaId: String(l.linea_id), cantidadPresentacion: l.cantidad_presentacion })), motivo)
  },
  async rechazarVtdBandeja(ventaId: string, motivo: string, _devolucionRealizada: boolean, _referencia: string): Promise<void> {
    void _devolucionRealizada; void _referencia
    await ventaDirectaMockRepository.anular(ventaId, motivo)
  },
  pagoPosteriorVtdBandeja(ventaId: string, motivo: string, contacto?: string): Promise<void> {
    return ventaDirectaMockRepository.marcarPagoPosterior(ventaId, motivo, contacto)
  },
  async cobrarVtd(input: Parameters<typeof ventaDirectaMockRepository.cobrarVtd>[0]) {
    return sensitiveOperations.execute('cobrar_vtd', `${input.sesionCajaId}:${input.ventaIds.slice().sort().join(',')}`, () =>
      ventaDirectaMockRepository.cobrarVtd(input),
    )
  },
}
