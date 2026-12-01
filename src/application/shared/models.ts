import type { SalesChannel } from '../../domain/common/types'

export type UiStatus = 'idle' | 'loading' | 'error' | 'success'
export type QuoteWorkflowStatus = 'draft' | 'sent' | 'negotiating' | 'approved' | 'rejected' | 'expired' | 'converted'
export type OrderWorkflowStatus = 'draft' | 'confirmed' | 'awaiting_stock' | 'reserved' | 'preparing' | 'ready' | 'dispatched' | 'delivered' | 'cancelled'

export interface WorkflowLine {
  id: string
  productId: string
  name: string
  sku: string
  quantity: number
  /** Cantidad despachada acumulada, expresada en la presentación de la línea. */
  dispatchedQuantity?: number
  unitPriceCents: number
  discountBasisPoints: number
  // Optional Supabase-backed extensions (all optional so mock consumers are unaffected):
  listPriceCents?: number
  isCustomItem?: boolean
  // Solo ítems personalizados; null/undefined en filas históricas (no se inventa 'UNIDAD').
  unitOfMeasure?: string
  note?: string
  sourceLocation?: 'Tienda' | 'Almacén'
  priceOverridden?: boolean
  modifiedBy?: string
  modifiedAt?: string
  // Presentation (item 3): quantity is always expressed in the currently selected
  // presentation's unit; factorUnidadBase (default 1 = base unit) converts it to base
  // units for stock validation and for cantidad_base when no presentacionId is set.
  presentacionId?: number
  presentacionNombre?: string
  factorUnidadBase?: number
  cantidadPresentacion?: number
  // Ronda 10 — TAREA 1: catalog-line-only "print name" mask (backed by cotizacion_linea/
  // pedido_linea.descripcion, same column es_personalizado items already used). `name`
  // always stays the real catalog product name — never overwritten — so despacho/picking
  // views and the editor keep showing it regardless of this field. Irrelevant when
  // isCustomItem is true (there, `name` already IS the free-text descripcion).
  maskName?: string
  // Brief S-I Tarea 3: estado real de pedido_linea (Supabase mode únicamente — mock queda
  // undefined, sin líneas RECHAZADO/CAMBIADA/RETIRADA que distinguir). Las acciones que
  // producen estos tres estados se disparan desde Almacén (brief aparte); acá es de solo
  // lectura, para dar tratamiento visual distinto a una línea activa.
  // Brief S-PC: decisión de UI "comprar el faltante" (nunca se persiste en la cotización).
  comprarFaltante?: boolean
  // Brief S-PC: cantidad en unidades base que se manda a Compras; transitoria, solo al enviar.
  cantidadPorComprar?: number
  lineStatus?: 'POR_DESPACHAR' | 'DESPACHADA' | 'PENDIENTE' | 'COMPRADO_DIRECTO' | 'ESPECIAL' | 'POR_COMPRAR' | 'RECHAZADO' | 'CAMBIADA' | 'RETIRADA'
  // Brief: cuando lineStatus === 'CAMBIADA', esto trae un resumen de la línea que
  // la reemplazó (pedido_linea.reemplazada_por_id, ya con FK propia — PostgREST
  // la resuelve anidada sin nada especial del lado de la query).
  replacedByName?: string
  replacedByQuantity?: number
}

export interface QuoteDraft {
  id: string
  /** Versión leída al abrir el documento; evita sobrescribir otra edición. */
  version?: number
  number: string
  customerId: string
  customerName: string
  channel: Extract<SalesChannel, 'mayoreo' | 'institucional' | 'corporativo'>
  status: QuoteWorkflowStatus
  validUntil: string
  terms: string
  notes: string
  generalDiscountCents: number
  createdAt: string
  lines: WorkflowLine[]
  // Item 3 bonus: quote-only fields backed by cotizacion.asunto/condicion_pago/fecha.
  // Optional/additive — undefined in mock mode and for older quote rows.
  asunto?: string
  // Brief S-E: dos ejes separados — conditionPago (CONTADO/CREDITO, término de pago) y
  // medioPago (cómo se paga: efectivo/QR/transferencia/SIGEP/cheque/depósito). Antes un
  // solo campo mezclaba ambos (p. ej. 'SIGEP' como si fuera una condición de pago).
  conditionPago?: 'CONTADO' | 'CREDITO'
  medioPago?: 'EFECTIVO' | 'QR' | 'TRANSFERENCIA' | 'SIGEP' | 'CHEQUE' | 'DEPOSITO'
  documentDate?: string
  // Brief S3 — cotizacion.creado_por (email). Resolver contra `perfil` para un nombre
  // legible; el email es el respaldo si no hay perfil (ver PerfilRepository.supabase.ts).
  creadoPor?: string
  // Brief S-C: solicitanteId (cliente_contacto.id) es el valor VIVO que se manda a
  // crear_cotizacion/actualizar_cotizacion — puede cambiar mientras se edita.
  // solicitanteNombre es el nombre CONGELADO (cotizacion.solicitado_por) que la base
  // guarda al momento de guardar; se muestra tal cual en listados/detalle, nunca se
  // vuelve a resolver contra cliente_contacto (si el contacto se desactivó después, el
  // documento tiene que seguir mostrando quién lo pidió en su momento).
  solicitanteId?: string
  solicitanteNombre?: string
  // Brief: total/subtotal ya calculados por la base (cotizacion.total/subtotal),
  // para que la lista no tenga que recomputarlos sumando `lines` — con el tope de
  // 1.000 filas de PostgREST, cotizaciones con líneas recortadas por la paginación
  // masiva de list() mostraban Bs 0,00 aunque el total real en la base fuera correcto.
  // Undefined en modo mock (donde `lines` siempre está completo y confiable).
  totalCents?: number
  subtotalCents?: number
}

export interface OrderView {
  id: string
  number: string
  customerId?: string
  customerName: string
  channel: Extract<SalesChannel, 'mayoreo' | 'institucional' | 'corporativo'>
  status: OrderWorkflowStatus
  createdAt: string
  sourceQuoteId?: string
  // Brief S-PC: id de cotizacion_linea → unidades base a comprar (solo en la ruta de conversión).
  porComprar?: Record<string, number>
  lines: Array<WorkflowLine & { prepared: number; allocations: { location: 'Tienda' | 'Almacén'; quantity: number }[] }>
  events: { at: string; label: string; detail: string }[]
  // Mock backend only: remembers the status a cancelled order had before anulación,
  // so restore() can return it there instead of always defaulting to 'confirmed'.
  // Supabase mode doesn't need this field — restaurar_pedido() reads estado_previo
  // straight from pedido_evento.
  previousStatus?: OrderWorkflowStatus
  // Totales del encabezado (pedido.subtotal / descuento_general / total).
  // De IDA: generalDiscountCents es lo que se manda a crear_pedido.
  // De VUELTA: los tres se leen tal cual de la fila; son la verdad, no se
  // recalculan. Quedan undefined en modo mock y en pedidos sin precios
  // (crear_pedido deja el header en NULL si ninguna línea trae precio_unitario).
  subtotalCents?: number
  generalDiscountCents?: number
  totalCents?: number
  // Brief T3: pedido.referencia es el asunto libre del vendedor (no el número — ese es
  // `number`, respaldado por pedido.numero). Ausente cuando el pedido nació de una
  // conversión de cotización — ahí referencia trae el texto automático "Cotización #<id>"
  // que no es asunto de nadie, y se resuelve en su lugar en sourceQuoteNumber.
  asunto?: string
  // Número real (COT-2026-XXXXX) de la cotización de origen, resuelto server-side a partir
  // del texto "Cotización #<id>" que crea_pedido — vía convertir_cotizacion_a_pedido — deja
  // en referencia. Ausente si el pedido no vino de una cotización.
  sourceQuoteNumber?: string
  // Brief S3 — pedido.creado_por (email, quién lo creó). Cuando sourceQuoteId no es null,
  // este mismo campo también identifica quién hizo la CONVERSIÓN (crear_pedido con
  // cotizacion_origen_id corre como el usuario que convierte, no hay un campo aparte).
  creadoPor?: string
  // Brief S-C: mismo criterio que en QuoteDraft — solicitanteId es el valor vivo (para
  // convertir_cotizacion_a_pedido/crear_pedido); solicitanteNombre es pedido.solicitado_por,
  // congelado al crear el pedido, nunca re-resuelto contra cliente_contacto.
  solicitanteId?: string
  solicitanteNombre?: string
  // Brief S-E: heredados de la cotización de origen al convertir (o mandados directo al
  // crear pedido sin pasar por cotización) — mismo par de campos que QuoteDraft.
  conditionPago?: 'CONTADO' | 'CREDITO'
  medioPago?: 'EFECTIVO' | 'QR' | 'TRANSFERENCIA' | 'SIGEP' | 'CHEQUE' | 'DEPOSITO'
  // pedido.alerta_lineas_en: se marca desde Cation cada vez que Almacén rechaza o
  // cambia una línea. pedido.alerta_lineas_vista_en: se marca cuando alguien abre
  // el pedido en Seller (marcar_pedido_atencion_vista). needsAttention es la
  // comparación de ambas, resuelta acá para no repetirla en cada consumidor.
  needsAttention?: boolean
}

export interface CustomerRecord {
  id: string
  name: string
  type: 'retail' | 'wholesale' | 'institutional' | 'corporate'
  document: string
  phone: string
  email: string
  address: string
  usualChannel: SalesChannel
  paymentTerms: string
  /** Solo modo mock. En Supabase el saldo real viene de Hermes, no de Cation. */
  creditLimitCents?: number
  pendingBalanceCents?: number
  // Optional Supabase-backed extensions (all optional so mock consumers/seeds are
  // unaffected). origin: cliente.origen ('shopify' rows come from
  // scripts/bootstrap_clientes.mjs; everything else is 'manual'). businessName/city:
  // cliente.razon_social/ciudad.
  origin?: 'shopify' | 'manual'
  businessName?: string
  city?: string
  // Brief S-H: tope de la institución (cliente.tope_autorizado) — solo aplica a
  // institutional/corporate (resolver_tope/evaluar_tope ni se llaman para retail/mayorista).
  // Bs, no centavos — mismo criterio que ContactoCliente.tope (brief S-C/S-G), no el de
  // creditLimitCents. undefined/null = sin tope, nunca 0.
  topeAutorizado?: number
}

// Traslados Almacén <-> Tienda (Parte 1). Mirrors solicitud_traslado/solicitud_traslado_linea
// closely rather than forcing it into the generic Versioned/CRUD repository shape — like
// SaleRepository/CashRepository, transfers are RPC-driven (create/receive/cancel actions,
// no optimistic-edit "save" verb) and solicitud_traslado has no version column.
// Brief J: DEVOLUCION added to the DB enum by 2026-07-30_traslado_devolucion_enum.sql
// (verified applied against production before adding this — see motivo_traslado in pg_enum).
export type TransferMotivo = 'VENTA_DIRECTA' | 'REPOSICION' | 'DEVOLUCION'
export type TransferEstado = 'SOLICITADO' | 'EN_TRANSITO' | 'RECIBIDO' | 'RECHAZADO' | 'CANCELADO'

export interface TransferLine {
  id: string
  productId: string
  name: string
  sku: string
  presentacionId?: number
  presentacionNombre?: string
  cantidadPresentacion?: number
  cantidadBase: number
  cantidadDespachada?: number
  cantidadRecibida?: number
  nota?: string
    estado?: 'POR_DESPACHAR' | 'DESPACHADA' | 'RECHAZADO' | 'CAMBIADA' | 'RETIRADA'
    reemplazadaPorId?: string
}

export interface TransferRecord {
  id: string
  motivo: TransferMotivo
  estado: TransferEstado
  sucursalOrigenId: number
  sucursalDestinoId: number
  // Número correlativo real (TRA-2026-XXXXX), respaldado por solicitud_traslado.numero —
  // asignado por trigger al insertar, inmutable. Distinto de `referencia` (el asunto libre
  // del vendedor): nunca usar uno como identificador del otro.
  numero: string
  referencia?: string
  nota?: string
  solicitadoPor: string
  solicitadoEn: string
  despachadoPor?: string
  despachadoEn?: string
  recibidoPor?: string
  recibidoEn?: string
  creadoEn: string
  // Brief K: solo tiene valor mientras estado === 'EN_TRANSITO' y la ventana de reversión
  // de 30 min (fijada por despachar_traslado, ver 2026-07-30_traslado_reversion.sql) sigue
  // abierta. Nunca hardcodear los 30 min en el frontend — se calcula contra esto.
  reversibleHasta?: string
    tandaDeId?: string
    numeroTanda?: number
    resultadoDespacho?: TransferDispatchResult
  lines: TransferLine[]
}

  export interface TransferDispatchLine {
    lineaId: string
    accion: 'DESPACHAR' | 'RECHAZAR' | 'FALTANTE'
    cantidadBase?: number
  }
  export interface TransferDispatchResult {
    estado: TransferEstado
    cantidad_despachada: number
    bloqueadas_por_stock?: Array<{ linea_id: number | string; pedido: number; disponible: number }>
    parciales?: Array<{ linea_id: number | string; pedido: number; despachado: number; saldo: number }>
    omitidas?: Array<{ linea_id: number | string }>
    rechazadas?: Array<{ linea_id: number | string }>
    tanda_faltante_id?: number | string | null
  }

// Venta Directa de Almacén (VTD) — Brief VTD. Una `venta` (no un `pedido`, ver B2 del
// brief): abrir_venta la crea ABIERTA sin tocar el Kardex; completar_venta la cierra
// (recién ahí baja stock); ajustar_venta_abierta solo reduce cantidades; anular_venta la
// cancela devolviendo lo cobrado. `modo` lo resuelve el backend según haya pagos o no —
// nunca recalcularlo en el cliente (brief 2.2).
export type VtdModo = 'PRECOBRADO' | 'POSTCOBRADO'
export type VtdEstado = 'ABIERTA' | 'COMPLETADA' | 'ANULADA'

export interface VtdLine {
  id: string
  productId: string
  name: string
  sku: string
  presentacionId?: number
  presentacionNombre?: string
  // Siempre en unidad de PRESENTACIÓN (bultos) — el almacenero cuenta bultos, nunca
  // unidades base (brief 2.3, el mismo bug que ya costó un descuadre en completar_venta).
  cantidadPresentacion: number
  precioUnitarioCents: number
}

export interface VentaDirectaRecord {
  id: string
  // B1: serie propia VTD-2026-NNNNN (venta.numero), asignada por abrir_venta. venta.id
  // crudo nunca se muestra como identificador — es justamente lo que B1 resolvió.
  numero: string
  estado: VtdEstado
  modo: VtdModo
  ubicacionId: number
  sesionCajaId: string
  customerId?: string
  customerName?: string
  subtotalCents: number
  discountCents: number
  totalCents: number
  paidCents: number
  // Brief Caja VTD: false solo para VTD históricos (existían antes de la migración
  // 2026-09-28_caja_cobro_vtd.sql sin pago) — nunca regularizados, nunca "POR COBRAR".
  // true para todo VTD nuevo, sin importar si ya se cobró.
  cobroExigible: boolean
  // Brief Caja VTD obligatorio: el VTD se entrega sin cobrar con motivo y contacto explícitos
  // (marcar_vtd_pago_posterior). Es la única excepción al "cobrar antes de entregar".
  pagoPosterior: boolean
  pagoPosteriorMotivo?: string
  pagoPosteriorContacto?: string
  creadoPor?: string
  creadoEn: string
  completadoEn?: string
  lines: VtdLine[]
}

// Brief Caja VTD — fila de v_vtd_por_cobrar: VTD exigible, no anulado, sin pago.
export interface VtdPorCobrar {
  ventaId: string
  numero: string | null
  estado: 'ABIERTA' | 'COMPLETADA'
  clienteId?: string
  clienteNombre?: string
  totalBs: number
  pagoPosterior: boolean
  pagoPosteriorMotivo?: string
  pagoPosteriorContacto?: string
  creadoPor?: string
  creadoEn: string
  sesionCreacionId?: string
}

// Brief Caja VTD — resultado de la RPC cobrar_vtd.
export interface CobrarVtdResultado {
  reintento: boolean
  sesionCajaId: string
  ventas: { ventaId: string; numero: string | null; totalBs: number; estado: string }[]
  totalBs: number
  cambioBs: number
  pendienteVerificacion: boolean
}

// Brief S1 — borrador_operacion. Guardado explícito ("tipo Instagram"), distinto del
// autosave silencioso de useBorrador.ts y de la suspensión de venta retail
// (infrastructure/local/suspendedSales.ts): este vive en el servidor (sobrevive a un F5
// y es visible solo para su autor vía RLS), tiene una bandeja navegable propia, y expira
// a las 24 h de renovadas — el backend ya resuelve renovación (trigger trg_borrador_touch)
// y barrido (7 días); el cliente NUNCA calcula expira_en.
export type BorradorOperacionTipo = 'VENTA' | 'VENTA_DIRECTA' | 'TRASLADO' | 'COTIZACION'

export interface BorradorOperacionRecord {
  id: string
  tipo: BorradorOperacionTipo
  sucursalId?: number
  titulo?: string
  // Foto del momento de guardar — sin normalizar, sin validar. Su forma depende de
  // `tipo` (ver domain/sales/borradorContenido.ts) y hay que revalidarla contra la base
  // al retomar (productos borrados, precios cambiados), nunca restaurarla a ciegas.
  contenido: unknown
  creadoEn: string
  actualizadoEn: string
  expiraEn: string
}

export interface CashSessionRecord {
  id: string
  register: string
  openedAt: string
  openingCents: number
  status: 'open' | 'closed'
  movements: { id: string; type: 'income' | 'expense'; method: 'cash' | 'qr' | 'transfer'; amountCents: number; note: string; at: string }[]
  countedCents?: number
  closedAt?: string
  // Optional Supabase-backed extension: cerrar_caja's computed difference (contado -
  // esperado), persisted on sesion_caja.diferencia. Undefined in mock mode.
  differenceCents?: number
}

// Brief Caja-1 — turno de cajero (abrir_turno/cerrar_turno/resumen_turno, ver
// db/migrations/2026-09-27_caja_turno_cajero.sql). Reemplaza CashSessionRecord SOLO en
// el camino Supabase de CashPage; el modo mock sigue con el flujo simple de arriba —
// ver comentario al tope de CashPage.tsx.
export type TurnoEstado = 'ABIERTA' | 'CERRADA' | 'EN_REVISION'

// Bs, no centavos — el resto del módulo de caja (registrar_venta, PaymentModal, etc.)
// ya trabaja en centavos, pero denominaciones/apertura/cierre de turno son montos
// enteros o con un solo decimal (la moneda de 0.5 Bs) que se escriben tal cual en el
// formulario de conteo — convertir a centavos acá solo agregaría redondeos sin aportar
// nada, ya que _total_denominaciones tampoco los usa.
export type Denominaciones = Record<string, number>

// Arqueos periódicos (2026-11-13_caja_arqueos_periodicos.sql). Para el cajero la base
// NUNCA manda contado/esperado/diferencia/denominaciones: son opcionales y solo existen
// para gerente/admin (conteo ciego).
export type ArqueoEstado = 'PROGRAMADO' | 'CUMPLIDO' | 'CUMPLIDO_TARDE' | 'VENCIDO' | 'CANCELADO'

export interface ArqueoProgramado {
  numero: number
  programadoEn: string
  venceEn: string
  estado: ArqueoEstado
  respondidoEn?: string
  contadoBs?: number
  esperadoBs?: number
  diferenciaBs?: number
  denominaciones?: Denominaciones
}

export interface TurnoSesion {
  id: string
  cajaId: number
  cajaNombre: string
  estado: TurnoEstado
  aperturaBs: number
  cajeroId?: string
  abiertaPor?: string
  abiertaEn: string
  cerradaPor?: string
  cerradaEn?: string
  diferenciaRelevoBs?: number | null
}

export interface TurnoResumen {
  saldoFavorAplicadoBs?: number
  ventasTotalBs?: number
  ventasAcreedorCantidad?: number
  aperturaBs: number
  ventasPorMetodo: Record<string, number>
  // Brief Caja VTD: desglose de `ventasPorMetodo` en mostrador (VTA) vs venta directa
  // cobrada en este turno (VTD) — ver resumen_turno en 2026-09-28_caja_cobro_vtd.sql.
  ventasRetailPorMetodo: Record<string, number>
  ventasVtdPorMetodo: Record<string, number>
  cantidadVtdCobradas: number
  // Informativo, fuera del arqueo — nunca suma a esperadoEfectivoBs.
  vtdPorCobrar: { cantidad: number; totalBs: number }
  // Cobros de anticipo en efectivo que recibió gerencia directamente: no entraron al cajón
  // de este turno (movimiento_caja.fuera_de_arqueo). Ya NO están incluidos en anticiposPorMetodo.
  cobrosFueraArqueoBs: number
  anticiposPorMetodo: Record<string, number>
  anulacionesPorMetodo: Record<string, number>
  gastosPorEstado: Record<string, number>
  remesasBs: number
  inyeccionesBs: number
  cantidadVentas: number
  pagosPendientesVerificacion: number
  pagosRechazados: { ventaId: string; numero: string | null; metodo: string; montoBs: number }[]
  diferenciaRelevoBs: number | null
  // null para cajero (blind count, oculto server-side) — nunca undefined: la ausencia
  // del dato es una señal, no un descuido de tipado.
  esperadoEfectivoBs: number | null
}

export interface TurnoTicket {
  clienteAcreedor?: boolean
  saldoFavorAplicadoBs?: number
  clienteNombre?: string
  ventaId: string
  numero: string | null
  totalBs: number
  creadoEn: string
  metodos: { metodo: string; montoBs: number; estadoVerificacion: string; ventaPagoId?: string }[]
}

export interface TurnoMovimiento {
  ventaId?: string
  clienteAcreedor?: boolean
  saldoFavorAplicadoBs?: number
  id: string
  tipo: string
  subtipo?: string
  metodo: string
  montoBs: number
  detalle: string
  clienteNombre?: string
  documento?: string
  creadoEn: string
  estadoGasto?: string
  comprobantePath?: string
  fueraDeArqueo: boolean
}

export interface CajaGastoRecord {
  id: string
  sesionCajaId?: string
  montoBs: number
  motivo: string
  comprobantePath?: string
  estado: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO'
  registradoPor?: string
  registradoEn: string
  resueltoPor?: string
  resueltoEn?: string
  notaResolucion?: string
}

// Brief Caja-1 B1 — ticket post-venta: se arma desde la venta YA GUARDADA (numero +
// líneas + venta_pago), nunca desde el carrito (ver VentaTicket.tsx) — así se puede
// reimprimir después sin depender de que el carrito siga con esos datos.
export interface VentaTicketPago { metodo: string; montoBs: number; recibidoBs?: number; estadoVerificacion: string }
export interface VentaTicketLinea { id: string; nombre: string; sku: string; cantidad: number; presentacionNombre?: string; precioUnitarioBs: number; subtotalBs: number }
export interface VentaTicketRecord {
  clienteAcreedor?: boolean
  saldoFavorAplicadoBs?: number
  ventaId: string
  numero: string | null
  estado: string
  creadoEn: string
  cajaNombre?: string
  cajero?: string
  clienteNombre?: string
  clienteNit?: string
  lineas: VentaTicketLinea[]
  subtotalBs: number
  descuentoBs: number
  totalBs: number
  pagos: VentaTicketPago[]
}

// Anulación de tickets (VTA + VTD): anular_venta / solicitar_anulacion_venta y compañía. La base
// decide quién puede anular y de qué turno sale la devolución; la UI solo lo explica.
export type AnulacionSolicitudEstado = 'SOLICITADA' | 'APROBADA' | 'RECHAZADA' | 'RETIRADA'
export interface AnulacionResultado {
  ventaId: string
  estado: 'ANULADA'
  estadoPrevio?: string
  devuelto: number
  reintegroSesionId?: string
  fueraDeArqueo: boolean
  kardexRevertido?: boolean
  via?: string
  solicitudId?: string
}
export interface AnulacionSolicitudResultado { solicitudId: string; ventaId: string; numero?: string; estado: 'SOLICITADA' }
export interface AnulacionSolicitud {
  id: string
  ventaId: string
  numero: string | null
  total: number
  ventaEstado: string
  cliente?: string
  estado: AnulacionSolicitudEstado
  motivo: string
  solicitadaPor?: string
  solicitadaEn: string
  sesionSolicitudId?: string
  resueltaPor?: string
  resueltaEn?: string
  notaResolucion?: string
  reintegroMonto?: number
  reintegroSesionId?: string
  reintegroFueraDeArqueo?: boolean
  reintegroDetalle?: unknown
  sesionCobroId?: string
  sesionCobroAbierta: boolean
  cobrado: number
}

export interface CajaFaltanteRecord {
  id: string
  sesionCajaId: string
  cajeroId?: string
  origen: 'ARQUEO' | 'GASTO_RECHAZADO'
  montoBs: number
  estado: 'PENDIENTE' | 'REPUESTO' | 'CONDONADO'
  creadoEn: string
}

// Brief Caja-2 — estado del scraper BNB QR (worker_latido), consumido por B1 (retener
// el ticket QR hasta que el banco confirme) y B2 (header de Supervisión).
export interface EstadoBancoQr {
  ultimoLatido: string | null
  minutosDesde: number | null
  enLinea: boolean
}

// Brief Caja-2 B2 — un pago QR/transferencia todavía PENDIENTE de verificación, de un
// turno abierto o EN_REVISION (los cerrados sin diferencia ya no aparecen acá).
export interface PagoPorVerificar {
  ventaPagoId: string
  ventaId: string
  numero: string | null
  metodo: 'QR' | 'TRANSFERENCIA'
  montoBs: number
  creadoEn: string
  cajero?: string
}

// Brief Caja-2 B2 — movimiento bancario BNB QR todavía sin vincular a ningún venta_pago.
export interface MovimientoBancoQr {
  id: string
  bancoId: string
  importeBs: number
  fechaTransaccion: string
}


// ── Piso: pedido armado en el teléfono del vendedor (guardar_pedido_vendedor) ───────────
export type PedidoVendedorEstado = 'ARMANDO' | 'ENVIADO' | 'EN_CAJA' | 'COBRADO' | 'ANULADO'
/** TIENDA: caja cobra en el carrito normal. ALMACEN: caja la cobra como venta directa (VTD) y almacén entrega. */
export type PedidoCanal = 'TIENDA' | 'ALMACEN'

export interface PedidoVendedorLinea {
  /** Cambia en CADA guardado: nunca usarlo como key de React ni para rastrear líneas locales (usar `orden`). */
  lineaId: string
  orden: number
  productoId: number | null
  nombre: string
  sku: string | null
  presentacionId: number | null
  presentacion: string | null
  esBase: boolean
  factor: number
  esPersonalizado: boolean
  unidadMedida: string | null
  cantidad: number
  precioLista: number | null
  /** Piso de precio (lista − 10 %) solo para líneas base con precio de catálogo; null en paquetes, sin precio y personalizados. */
  precioMinimo: number | null
  precioUnitario: number
  subtotal: number
  resultado: string | null
  cantidadFinal: number | null
  precioFinal: number | null
  motivoCaja: string | null
}

export interface PedidoVendedorRecord {
  pedidoId: string
  codigo: string
  numeroDia: number
  fecha: string
  estado: PedidoVendedorEstado
  canal: PedidoCanal
  vendedor: string
  nota: string | null
  total: number
  enviadoEn: string | null
  tomadoPor: string | null
  ventaNumero: string | null
  /** Estado de la venta (VTD) ya cobrada; null mientras no se cobra. */
  ventaEstado?: string | null
  /** Solo canal ALMACEN: la VTD ya se completó (almacén entregó). null si todavía no hay venta o es de tienda. */
  entregado?: boolean | null
  entregadoEn?: string | null
  anuladoOrigen: string | null
  anuladoMotivo: string | null
  reintento: boolean
  lineas: PedidoVendedorLinea[]
}

/** Una venta en la cuenta del vendedor / reponedor (mi_cuenta_vendedor). Sin costos ni márgenes. */
export interface MiCuentaPedido {
  pedidoId: string
  numeroDia: number
  fecha: string
  estado: PedidoVendedorEstado
  canal: PedidoCanal
  /** La VTD cobrada se anuló: ya no suma a la parte. */
  ventaAnulada?: boolean
  totalEnviado: number
  cobradoEn: string | null
  /** Solo si está cobrada: lo que anotó el vendedor, al precio final de caja. */
  parte: number | null
  /** Solo si está cobrada: lo que caja sumó encima. */
  agregadoCaja: number | null
  preciosCorregidos: number
  lineasQuitadas: number
  anuladoOrigen: string | null
  anuladoMotivo: string | null
}

export interface MiCuentaVendedor {
  desde: string
  hasta: string
  parte: number
  cobradas: number
  porCobrar: number
  guardadas: number
  anuladas: number
  pedidos: MiCuentaPedido[]
  /** Ventas de caja que son suyas («Es mía» o asignadas por caja). 0 / [] si la base aún no lo devuelve. */
  reclamadas: number
  reclamadoTotal: number
  reclamos: MiCuentaReclamo[]
}

/** Venta de caja reclamada por quien llama (mi_cuenta_vendedor). Sin cajero ni cliente. */
export interface MiCuentaReclamo {
  ventaId: number
  numero: string
  total: number
  estado: string
  completadoEn: string | null
  origen: 'RECLAMO' | 'CAJA'
  producto: string | null
  nProductos: number
}

/** Línea tal como se envía a guardar_pedido_vendedor (p_lineas). */
export type PedidoVendedorLineaInput =
  | { productoId: number; presentacionId?: number | null; cantidad: number; precioUnitario?: number }
  | { esPersonalizado: true; descripcion: string; unidadMedida: string; cantidad: number; precioUnitario: number }

// ── Caja: pedido de vendedor en la cola y su cobro (cobrar_pedido_vendedor) ───────────
export interface PedidoVendedorEnCola {
  pedidoId: string
  codigo: string
  numeroDia: number
  estado: 'ENVIADO' | 'EN_CAJA'
  canal: PedidoCanal
  vendedor: string
  enviadoEn: string | null
  total: number
  lineas: number
  tomadoPor: string | null
  sesionCajaId: string | null
}

/** Línea de p_lineas de cobrar_pedido_vendedor (mismo formato que registrar_venta + pedido_linea_id / verificada / motivo_descuento). */
export interface PedidoCobroLineaPayload {
  producto_id?: number
  presentacion_id?: number
  cantidad_base?: number
  cantidad_presentacion?: number
  precio_unitario: number
  sucursal_origen_id?: number
  es_personalizado?: true
  descripcion?: string
  unidad_medida?: string
  pedido_linea_id?: number
  verificada?: true
  motivo_descuento?: string
}
export interface PedidoCobroQuitadaPayload { pedido_linea_id: number; motivo?: string }

export interface PedidoVendedorCobroInput {
  pedidoId: string
  lineas: PedidoCobroLineaPayload[]
  quitadas: PedidoCobroQuitadaPayload[]
  pagos: Array<{ method: 'cash' | 'qr' | 'transfer'; amountCents: number; receivedCents?: number }>
  sesionCajaId: string
}

/** cobrar_pedido_vendedor_vtd: cobra el pedido de canal ALMACEN y abre la VTD en la misma transacción. */
export interface PedidoVendedorCobroVtdInput {
  pedidoId: string
  lineas: PedidoCobroLineaPayload[]
  quitadas: PedidoCobroQuitadaPayload[]
  /** Obligatorio: la venta de almacén se paga en el momento. */
  pagos: Array<{ method: 'cash' | 'qr' | 'transfer'; amountCents: number }>
  sesionCajaId: string
  ubicacionId: number
  clienteId?: string | null
}

export interface PedidoVendedorCobroResultado {
  ventaId: string
  numero: string | null
  subtotal: number
  descuentoTotal: number
  total: number
  reintento: boolean
  pedidos: string[]
}

// ── Cambio de método de pago (solicitud del cajero, la resuelven Ness / gerente) ─────────
export type MetodoCambiable = 'EFECTIVO' | 'QR' | 'TRANSFERENCIA'
export type CambioMetodoMotivo = 'QR_MARCADO_EFECTIVO' | 'EFECTIVO_MARCADO_QR' | 'CLIENTE_CAMBIO' | 'OTRO'
export type CambioMetodoEstado = 'SOLICITADA' | 'APROBADA' | 'RECHAZADA' | 'RETIRADA'
export type BancoHint =
  | { tipo: 'QR_ENCONTRADO'; importe: number; fecha: string; bancoId?: string }
  | { tipo: 'SIN_QR_EN_BANCO' }
  | { tipo: 'NO_ENCONTRADO' }
export interface CambioMetodoSolicitud {
  id: string
  ventaId: string
  numero: string | null
  cliente?: string
  ventaPagoId: string
  sesionCajaId: string
  sesionEstado: string
  metodoAnterior: MetodoCambiable
  metodoNuevo: MetodoCambiable
  montoBs: number
  motivoTipo: CambioMetodoMotivo
  detalle: string
  estado: CambioMetodoEstado
  solicitadoPor?: string
  solicitadoEn: string
  resueltoPor?: string
  resueltoEn?: string
  notaResolucion?: string
  cobroEn?: string
  /** Solo en SOLICITADA. */
  bancoHint?: BancoHint
}
export interface CambioMetodoSolicitudNueva { ventaPagoId: string; metodoNuevo: MetodoCambiable; motivoTipo: CambioMetodoMotivo; detalle: string }
export interface CambioMetodoSolicitudResultado { solicitudId: string; ventaId: string; numero?: string; estado: 'SOLICITADA' }

// ── QR del banco (modo estático): lectura de pagos digitales y movimientos del banco ───────────
/** Una línea de venta_pago por QR o transferencia, con lo que hace falta para clasificar su comprobación. */
export interface PagoDigital {
  ventaPagoId: string
  ventaId: string
  numero: string | null
  metodo: 'QR' | 'TRANSFERENCIA'
  montoBs: number
  creadoEn: string
  estadoVerificacion: string
  verificadoEn?: string
  verificadoPor?: string
  referencia?: string
  cajero?: string
}
/** Movimiento del banco del periodo, vinculado o no a un pago. */
export interface MovimientoBancoPeriodo {
  id: string
  bancoId: string
  importeBs: number
  fechaTransaccion: string
  ventaPagoId: string | null
  vinculadoEn?: string
  vinculadoPor?: string
}
