import type { CashSessionRecord, CustomerRecord, OrderView, QuoteDraft } from '../../application/shared/models'
import { supabase } from './supabaseClient'
import { createUuid } from '../../application/shared/createUuid'
import { quoteRepository } from './QuoteRepository.supabase'
import { orderRepository } from './OrderRepository.supabase'
import { customerRepository } from './CustomerRepository.supabase'
import { productRepository as supabaseProductRepository, getStockByProduct as supabaseGetStockByProduct, getStockByProductsBatch as supabaseGetStockByProductsBatch, getDisponibilidadPedido as supabaseGetDisponibilidadPedido, getStockBySucursalBatch as supabaseGetStockBySucursalBatch, listPresentations as supabaseListPresentations, listIdentifiersForProducts as supabaseListLineIdentifiers, listBrands as supabaseListBrands, listFrecuentes as supabaseListFrecuentes } from './ProductRepository.supabase'
import { cashRepository, getAdvancesForOrder, getOpenSession } from './CashRepository.supabase'
import { saleRepository, getTicket } from './SaleRepository.supabase'
import { supabaseAuthSessionProvider } from './SupabaseAuthSessionProvider'
import { transferRepository, type CreateTransferInput } from './TransferRepository.supabase'
import type { TransferDispatchLine, TransferEstado, TransferRecord } from '../../application/shared/models'
import { configRepository } from './ConfigRepository.supabase'
import { reportsRepository } from './ReportsRepository.supabase'
import { comisionesRepository } from './ComisionRepository.supabase'
import { sensitiveOperations } from '../mock/services'
import { checkoutFingerprint } from '../../domain/sales/checkoutFingerprint'
import { cobroVtdFingerprint } from '../../domain/sales/cobroVtdFingerprint'
import { expectedCash } from '../../application/cash/CashService'
import type { CategoriaPedido } from './mappers'
import { ventaDirectaRepository, getUbicacionVentasDirectas } from './VentaDirectaRepository.supabase'
import type { VentaDirectaAbrirLine, SaleCheckoutPayment } from '../../application/ports/repositories'
import type { BorradorOperacionTipo, VentaDirectaRecord } from '../../application/shared/models'
import { borradorOperacionRepository } from './BorradorOperacionRepository.supabase'
import * as turnoRepository from './TurnoRepository.supabase'
import * as pedidoVendedorRepository from './PedidoVendedorRepository.supabase'
import { anulacionRepository } from './AnulacionRepository.supabase'
import { cambioMetodoRepository } from './CambioMetodoRepository.supabase'
import type { Denominaciones } from '../../application/shared/models'

export const configService = configRepository
export const reportsService = reportsRepository
export const comisionesService = comisionesRepository

const currentActorId = async (): Promise<string> => {
  const session = await supabaseAuthSessionProvider.getSession()
  return session?.user.email ?? session?.user.name ?? 'pos'
}

const bigPage = { page: 1, pageSize: 200 }

export const quoteService = {
  async list(): Promise<QuoteDraft[]> {
    const items: QuoteDraft[] = []
    let page = 1
    while (true) {
      const result = await quoteRepository.list({ page: { ...bigPage, page } })
      items.push(...result.items)
      if (!result.items.length || items.length >= result.total) break
      page += 1
    }
    return items
  },
  // Brief S3: /cotizaciones/:id necesita traer una cotización puntual sin pedir la lista
  // completa — quoteRepository.getById ya existía, solo faltaba exponerlo en el facade.
  getById(id: string): Promise<QuoteDraft | null> {
    return quoteRepository.getById(id)
  },
  async save(quote: QuoteDraft): Promise<QuoteDraft> {
    const actorId = await currentActorId()
    return quoteRepository.save(quote, { actorId, expectedVersion: quote.version })
  },
  async duplicate(id: string): Promise<QuoteDraft> {
    const actorId = await currentActorId()
    return quoteRepository.duplicate(id, { actorId })
  },
  /**
   * In the mock backend, converting a quote is a two-step client-side flow
   * (quoteService.markConverted then orderService.save). Against Supabase, the
   * `convertir_cotizacion_a_pedido` RPC does this atomically, so this stub only
   * exists to keep the facade's type shape uniform with the mock service — the
   * supabase-flagged branch in QuotationsPage.convert() never calls it, it calls
   * orderService.save({ sourceQuoteId }) directly instead.
   */
  async markConverted(id: string, orderId: string): Promise<never> {
    void id; void orderId
    throw new Error('En modo Supabase, usa orderService.save({ sourceQuoteId }) para convertir una cotización.')
  },
}

export const orderService = {
  // Brief P1: categorias filtra pedido.categoria del lado del servidor (segmento
  // Retail/Wholesale) — listAll pagina de verdad (páginas de 1000), así que "Todos" no
  // queda truncado por el tope de PostgREST.
  async list(input?: { categorias?: CategoriaPedido[] }): Promise<OrderView[]> {
    return orderRepository.listAll({ categorias: input?.categorias })
  },
  // Brief: /pedidos/:id (y la vista previa/impresión) necesitan traer un pedido puntual
  // sin pedir la lista completa — list() ya no trae líneas (mismo tope de 1.000 filas de
  // Supabase que en Cotizaciones), así que la fila de la lista nunca sirve para esto.
  getById(id: string): Promise<OrderView | null> {
    return orderRepository.getById(id)
  },
  async save(order: OrderView): Promise<OrderView> {
    const actorId = await currentActorId()
    return orderRepository.save(order, { actorId })
  },
  /** Dispatch is a warehouse/WMS operation (entregar_personalizado / kardex) out of scope for this POS feature. */
  async partialDispatch(id: string): Promise<never> {
    void id
    throw new Error('El despacho se gestiona desde el WMS en modo Supabase.')
  },
  // Estado, cartera y bitácora se resuelven juntos; el servidor determina el autor.
  // Sin las RPC nuevas se bloquea la acción, sin volver a la cancelación antigua.
  async cancel(id: string, motivo: string): Promise<OrderView> {
    const { error } = await supabase.rpc('anular_pedido_con_cartera', { p_pedido_id: Number(id), p_motivo: motivo })
    if (error?.code === 'PGRST202') throw new Error('La cancelación con revisión de cartera aún no está habilitada. Solicita la actualización del sistema.')
    if (error) throw error
    const updated = await orderRepository.getById(id)
    if (!updated) throw new Error('No se pudo releer el pedido anulado')
    return updated
  },
  async restore(id: string, motivo: string): Promise<OrderView> {
    const { error } = await supabase.rpc('restaurar_pedido_con_cartera', { p_pedido_id: Number(id), p_motivo: motivo })
    if (error?.code === 'PGRST202') throw new Error('La restauración con revisión de cartera aún no está habilitada. Solicita la actualización del sistema.')
    if (error) throw error
    const updated = await orderRepository.getById(id)
    if (!updated) throw new Error('No se pudo releer el pedido restaurado')
    return updated
  },
}

export const customerService = {
  getById(id: string) { return customerRepository.getById(id) },
  // TAREA 4: optional {query, page} so the inline cart customer picker can search
  // server-side (nombre/documento, see CustomerRepository.supabase.ts's list()) with a
  // small page size, while existing no-arg callers (DraftOrderEditor) keep getting the
  // full list exactly as before.
  async list(input?: { query?: string; page?: { page: number; pageSize: number } }): Promise<CustomerRecord[]> {
    // Sin query ni página: el padrón completo, paginado de verdad (antes bigPage cortaba en 200).
    if (!input?.query && !input?.page) return customerRepository.listAll()
    const { items } = await customerRepository.list({ query: input?.query, page: input?.page ?? bigPage })
    return items
  },
  async save(customer: CustomerRecord): Promise<CustomerRecord> {
    const actorId = await currentActorId()
    return customerRepository.save(customer, { actorId })
  },
}

export const productRepository = supabaseProductRepository
export const getStockByProduct = supabaseGetStockByProduct
export const getStockByProductsBatch = supabaseGetStockByProductsBatch
export const getDisponibilidadPedido = supabaseGetDisponibilidadPedido
export const getStockBySucursalBatch = supabaseGetStockBySucursalBatch
export const listPresentations = supabaseListPresentations
export const listLineIdentifiers = supabaseListLineIdentifiers
export const listBrands = supabaseListBrands
export const listFrecuentes = supabaseListFrecuentes

const bigPageCash = { page: 1, pageSize: 200 }

export const cashService = {
  async list(): Promise<CashSessionRecord[]> {
    const { items } = await cashRepository.list({ page: bigPageCash })
    return items
  },
  getOpenSession,
  async open(openingCents: number): Promise<CashSessionRecord> {
    const actorId = await currentActorId()
    return cashRepository.open({ register: 'Caja Tienda', openingCents }, { actorId })
  },
  async close(id: string, countedCents: number): Promise<CashSessionRecord> {
    const actorId = await currentActorId()
    return cashRepository.close(id, countedCents, { actorId })
  },
  async addMovement(sessionId: string, type: 'income' | 'expense', method: 'cash' | 'qr' | 'transfer', amountCents: number, note: string): Promise<CashSessionRecord> {
    const actorId = await currentActorId()
    return cashRepository.addMovement(sessionId, { type, method, amountCents, note }, { actorId })
  },
  async registerAdvance(orderId: string, amountCents: number, method: 'cash' | 'qr' | 'transfer' | 'deposit' | 'sigep' | 'check', sessionId: string, idempotencyKey: string = createUuid()): Promise<{ movementId: string; pagoId?: string }> {
    const actorId = await currentActorId()
    return cashRepository.registerAdvance({ orderId, amountCents, method, sessionId }, { actorId, idempotencyKey })
  },
  async registerPayment(input: { customerId: string; orderId?: string; amountCents: number; method: 'cash' | 'qr' | 'transfer' | 'deposit' | 'sigep' | 'check'; sessionId: string; idempotencyKey?: string; noImputar?: boolean; aplicaciones?: Array<{ partidaId: number; monto: number }>; referencia?: string; anticipoMotivo?: string; anticipoDetalle?: string; modo?: 'PEDIDOS' | 'CUENTA' | 'ANTICIPO' }): Promise<{ movementId: string; pagoId?: string }> {
    const actorId = await currentActorId()
    // Brief S5: si el llamador (PagoModal, vía sensitiveOperations.ejecutarIdempotente) no
    // manda una clave estable, se genera una al vuelo — mismo comportamiento que antes de
    // este brief, un pago sin protección de reintento.
    return cashRepository.registerPayment(input, { actorId, idempotencyKey: input.idempotencyKey ?? createUuid() })
  },
  getAdvancesForOrder,
  // Backend truth is authoritative (esperado_efectivo comes from cerrar_caja's RPC
  // response); this client-side estimate is only used for the pre-close preview.
  expected(session: CashSessionRecord): number {
    return expectedCash(session)
  },
}

export const saleService = {
  /**
   * `operationId` (de PosContext, persistido en sessionStorage) por sí solo identifica
   * "la operación en curso", no "este cobro exacto": si sobreviviera a un F5 sin más,
   * un cobro fallido + recarga + carrito distinto reusaría la clave de la venta vieja y
   * el carrito nuevo nunca se cobraría. Por eso el aggregateId combina operationId con
   * checkoutFingerprint(input) — cualquier cambio en lo que se cobra (línea agregada,
   * cantidad, descuento, cliente, caja) da una huella distinta y por lo tanto una venta
   * nueva; el mismo contenido reusa la clave, que es exactamente el reintento legítimo.
   */
  async checkout(input: { lines: Array<{ productId: string; quantity: number; unitPriceCents: number; listPriceCents?: number; sourceLocation?: 'Tienda' | 'Almacén'; presentacionId?: number }>; payments: Array<{ method: 'cash' | 'qr' | 'transfer'; amountCents: number; receivedCents?: number }>; cashSessionId: string; customerId?: string; discountCents?: number; balanceCents?: number; operationId: string }) {
    const actorId = await currentActorId()
    const aggregateId = `${input.operationId}:${checkoutFingerprint({ ...input, discountCents: input.discountCents ?? 0 })}`
    const result = await sensitiveOperations.execute('checkout', aggregateId, (idempotencyKey) =>
      saleRepository.checkout(input, { actorId, idempotencyKey }),
    )
    // Barre las claves huérfanas de intentos abandonados de esta misma operación (carritos
    // que se editaron tras un fallo y nunca se volvieron a cobrar) — SensitiveOperationExecutor
    // ya limpió la del intento que salió bien.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k?.startsWith(`roari-idempotency:checkout:${input.operationId}:`)) localStorage.removeItem(k)
    }
    return result
  },
  getTicket,
}

export const ventaDirectaService = {
  getUbicacionVentasDirectas(): Promise<number> {
    return getUbicacionVentasDirectas()
  },
  async listAbiertas(sesionCajaId: string): Promise<VentaDirectaRecord[]> {
    return ventaDirectaRepository.listAbiertas(sesionCajaId)
  },
  // Brief S3: /ventas/:id — sirve para cualquier `venta` (VTD o mostrador), no solo las
  // ABIERTA de listAbiertas.
  async getById(id: string): Promise<VentaDirectaRecord | null> {
    return ventaDirectaRepository.getById(id)
  },
  /**
   * Mismo criterio que saleService.checkout: la huella del contenido (checkoutFingerprint)
   * combinada con operationId es lo que hace que un doble clic en "Abrir venta directa"
   * reutilice la clave de idempotencia (reintento legítimo) en vez de abrir dos ventas —
   * brief 2.2, criterio de aceptación "doble clic en cobrar no duplica la venta".
   */
  async abrir(input: { lines: VentaDirectaAbrirLine[]; ubicacionId: number; cashSessionId: string; payments?: SaleCheckoutPayment[]; customerId?: string; discountCents?: number; operationId: string }): Promise<VentaDirectaRecord & { isRetry?: boolean }> {
    const actorId = await currentActorId()
    const aggregateId = `${input.operationId}:${checkoutFingerprint({
      lines: input.lines.map((l) => ({ productId: l.productId, quantity: l.cantidadPresentacion, unitPriceCents: l.unitPriceCents, presentacionId: l.presentacionId })),
      discountCents: input.discountCents ?? 0,
      customerId: input.customerId,
      cashSessionId: input.cashSessionId,
      payments: (input.payments ?? []).map((p) => ({ method: p.method, amountCents: p.amountCents })),
    })}`
    return sensitiveOperations.execute('abrir_venta_directa', aggregateId, (idempotencyKey) =>
      ventaDirectaRepository.abrir(input, { actorId, idempotencyKey }),
    )
  },
  async completar(id: string): Promise<VentaDirectaRecord> {
    const actorId = await currentActorId()
    return ventaDirectaRepository.completar(id, { actorId })
  },
  async ajustar(id: string, ajustes: Array<{ lineaId: string; cantidadPresentacion: number }>, cashSessionId: string | undefined, motivo: string): Promise<VentaDirectaRecord> {
    const actorId = await currentActorId()
    return ventaDirectaRepository.ajustar(id, ajustes, cashSessionId, motivo, { actorId })
  },
  async anular(id: string, cashSessionId: string | undefined, motivo: string): Promise<VentaDirectaRecord> {
    const actorId = await currentActorId()
    return ventaDirectaRepository.anular(id, cashSessionId, motivo, { actorId })
  },
  // Brief Caja VTD: "Agregar VTD" desde el carrito de venta — lista v_vtd_por_cobrar.
  async listPorCobrar() {
    return ventaDirectaRepository.listPorCobrar()
  },
  async marcarPagoPosterior(ventaId: string, motivo: string, contacto?: string): Promise<void> {
    return ventaDirectaRepository.marcarPagoPosterior(ventaId, motivo, contacto)
  },
  /**
   * Brief Caja VTD: p_idempotencia es obligatorio en cobrar_vtd — un idempotencyKey por
   * intento de cobro (mismo criterio que checkout/abrir): un doble clic/reintento de red
   * reusa la clave (cobrar_vtd responde `reintento: true` y no cobra dos veces).
   */
  async cobrarVtd(input: { ventaIds: string[]; sesionCajaId: string; pagos: SaleCheckoutPayment[] }) {
    const actorId = await currentActorId()
    const aggregateId = cobroVtdFingerprint({ ...input, actorId })
    return sensitiveOperations.execute('cobrar_vtd', aggregateId, (idempotencyKey) =>
      ventaDirectaRepository.cobrarVtd(input, { actorId, idempotencyKey }),
    )
  },
  // Bandeja sobre VTD de Caja–Almacén. Misma regla de clave que cobrarVtd: un reintento no cobra dos veces.
  infoCajaAlmacen(ventaIds: string[]) {
    return ventaDirectaRepository.infoCajaAlmacen(ventaIds)
  },
  async cobrarVtdBandeja(input: { ventaId: string; sesionCajaId: string; pagos: SaleCheckoutPayment[] }) {
    const actorId = await currentActorId()
    const aggregateId = cobroVtdFingerprint({ actorId, sesionCajaId: input.sesionCajaId, ventaIds: [input.ventaId], pagos: input.pagos })
    return sensitiveOperations.execute('cobrar_vtd', aggregateId, (idempotencyKey) =>
      ventaDirectaRepository.cobrarVtdBandeja(input, { idempotencyKey }),
    )
  },
  ajustarVtdBandeja(ventaId: string, lineas: { linea_id: number; cantidad_presentacion: number }[], motivo: string, devolucion?: object): Promise<void> {
    return ventaDirectaRepository.ajustarVtdBandeja(ventaId, lineas, motivo, devolucion)
  },
  rechazarVtdBandeja(ventaId: string, motivo: string, devolucionRealizada: boolean, referencia: string): Promise<void> {
    return ventaDirectaRepository.rechazarVtdBandeja(ventaId, motivo, devolucionRealizada, referencia)
  },
  pagoPosteriorVtdBandeja(ventaId: string, motivo: string, contacto?: string): Promise<void> {
    return ventaDirectaRepository.pagoPosteriorVtdBandeja(ventaId, motivo, contacto)
  },
}

// Anulación de tickets (VTA + VTD): anular directo (Ness/gerente) o solicitar y revisar.
export const anulacionService = anulacionRepository
export const cambioMetodoService = cambioMetodoRepository

// Piso: pedido del vendedor en su teléfono (guardar/retirar/anular/mis pedidos).
export const pedidoVendedorService = {
  guardar: pedidoVendedorRepository.guardar,
  retirar: pedidoVendedorRepository.retirar,
  anular: pedidoVendedorRepository.anular,
  misPedidos: pedidoVendedorRepository.misPedidos,
  misCuentaVendedor: pedidoVendedorRepository.misCuentaVendedor,
  clavesAbiertas: pedidoVendedorRepository.clavesAbiertas,
  cola: pedidoVendedorRepository.cola,
  tomar: pedidoVendedorRepository.tomar,
  devolver: pedidoVendedorRepository.devolver,
  cobrar: pedidoVendedorRepository.cobrar,
  cobrarVtd: pedidoVendedorRepository.cobrarVtd,
}

export const turnoService = {
  list: turnoRepository.listTurnos,
  movimientos: turnoRepository.listMovimientosTurno,
  getSesionAbierta: turnoRepository.getSesionAbierta,
  getUltimaSesionCerrada: turnoRepository.getUltimaSesionCerrada,
  abrir: (denominaciones: Denominaciones) => turnoRepository.abrirTurno(denominaciones),
  registrarMovimiento: (input: { sesionId: string; subtipo: 'GASTO' | 'REMESA' | 'INYECCION'; montoBs: number; motivo: string; comprobantePath?: string; idempotencyKey?: string }) =>
    turnoRepository.registrarMovimientoTurno({ ...input, idempotencyKey: input.idempotencyKey ?? createUuid() }),
  resolverGasto: turnoRepository.resolverGasto,
  cerrar: (sesionId: string, denominaciones: Denominaciones, cajonVacio: boolean = false) => turnoRepository.cerrarTurno(sesionId, denominaciones, cajonVacio),
  cerrarGerente: (sesionId: string, denominaciones: Denominaciones, motivo: string, cajonVacio: boolean = false) => turnoRepository.cerrarTurnoGerente(sesionId, denominaciones, motivo, cajonVacio),
  marcarCobroFueraDeArqueo: (movimientoId: string, fuera: boolean = true) => turnoRepository.marcarCobroFueraDeArqueo(movimientoId, fuera),
  revisar: turnoRepository.revisarTurno,
  arqueoSorpresa: turnoRepository.registrarArqueoSorpresa,
  arqueos: turnoRepository.getArqueosTurno,
  arqueoPeriodico: turnoRepository.registrarArqueoPeriodico,
  resumen: turnoRepository.getResumenTurno,
  faltantesResolver: turnoRepository.faltantesResolver,
  misTickets: turnoRepository.misTickets,
  gastosPendientes: turnoRepository.listGastosPendientes,
  turnosEnRevision: turnoRepository.listTurnosEnRevision,
  conteoCierre: turnoRepository.getConteoCierre,
  faltantesPendientes: turnoRepository.listFaltantesPendientes,
  subirComprobante: turnoRepository.subirComprobante,
  comprobanteUrl: turnoRepository.getComprobanteUrl,
  // Brief Caja-2 — fuentes externas: verificación de pagos QR/transferencia.
  estadoBancoQr: turnoRepository.estadoBancoQr,
  estadoPagoQr: turnoRepository.getEstadoPagoQr,
  pagosPorVerificar: turnoRepository.listPagosPorVerificar,
  movimientosBancoSinVincular: turnoRepository.listMovimientosBancoSinVincular,
  pagosDigitales: turnoRepository.listPagosDigitales,
  movimientosBancoPeriodo: turnoRepository.listMovimientosBancoPeriodo,
  vincularPagoQr: turnoRepository.vincularPagoQr,
  verificarPagoManual: turnoRepository.verificarPagoManual,
}

export const borradorOperacionService = {
  list: () => borradorOperacionRepository.list(),
  getById: (id: string) => borradorOperacionRepository.getById(id),
  async save(input: { id?: string; tipo: BorradorOperacionTipo; sucursalId?: number; titulo?: string; contenido: unknown }) {
    const actorId = (await supabaseAuthSessionProvider.getSession())?.user.id
    return borradorOperacionRepository.save(input, { actorId })
  },
  async remove(id: string) {
    return borradorOperacionRepository.remove(id)
  },
}

export const transferService = {
  getById(id: string) {
    return transferRepository.getById(id)
  },
  async list(filters?: { estado?: TransferEstado }): Promise<TransferRecord[]> {
    return transferRepository.list(filters)
  },
  async create(input: CreateTransferInput): Promise<TransferRecord> {
    const actorId = await currentActorId()
    return transferRepository.create(input, actorId)
  },
  async dispatch(id: string, lines?: TransferDispatchLine[]): Promise<TransferRecord> {
    const actorId = await currentActorId()
    return transferRepository.dispatch(id, actorId, lines)
  },
  async recover(id: string) {
    return transferRepository.recover(id, await currentActorId())
  },
  async revert(id: string, nota?: string): Promise<TransferRecord> {
    const actorId = await currentActorId()
    return transferRepository.revert(id, actorId, nota)
  },
  async receive(id: string, lines: null | Array<{ lineaId: string; cantidadBase: number }>): Promise<TransferRecord> {
    const actorId = await currentActorId()
    return transferRepository.receive(id, lines, actorId)
  },
  async cancel(id: string, nota?: string): Promise<TransferRecord> {
    const actorId = await currentActorId()
    return transferRepository.cancel(id, actorId, nota)
  },
}
