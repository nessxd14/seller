import type { OrderView } from '../../application/shared/models'
import { cobroConMontos, etiquetasCobro, type CobroPedido, type EstadoCobroPedido } from '../../domain/orders/cobroPedido'
import { admiteAdjuntos } from '../../domain/orders/pedidoAdjuntos'
import type { ResumenPedido } from '../../domain/orders/pedidoEdicion.types'
import type { Tone } from '../../ui/primitives/Display'
import type { OrderChannel, OrderRecord } from '../../ui/pedidos/types'
import { condicionPagoLabel, statusChipClass, statusLabel } from '../shared/FeatureShell'

const canales: Record<string, OrderChannel> = { mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }
const tonos = { ok: 'green', pending: 'amber', problem: 'red' } as const

/** Color del estado de cobro en la bandeja: semáforo pagado / parcial / por pagar. */
export const tonoCobro: Record<EstadoCobroPedido, Tone> = {
  pagado: 'green', sin_pendiente: 'green',
  parcial: 'amber',
  pendiente: 'red', revisar: 'red',
  por_verificar: 'violet',
  sin_partida: 'neutral', no_aplica: 'neutral', cancelado: 'neutral', no_disponible: 'neutral',
}
const surtido = { DESPACHADO: 'Despachado', PARCIAL: 'Despacho parcial', SIN_DESPACHAR: 'Por despachar' } as const

export interface FilaPedidoKit {
  order: OrderView
  /** Total en centavos. */
  total: number
  cobro: CobroPedido | null
  resumen?: ResumenPedido
  /** Versiones contadas aparte, para cuando no hay resumen. */
  versiones?: number
  adjuntos: number
  readOnly: boolean
}

/** Pedido de la lista → registro de la bandeja del kit. La lista no trae líneas ni pagos. */
export function toOrderRecord({ order, total, cobro, resumen, versiones, adjuntos, readOnly }: FilaPedidoKit): OrderRecord {
  const version = resumen?.version ?? versiones ?? 1
  const avisos = resumen?.avisos ?? []
  const porRevisar = order.status !== 'cancelled' && !!order.needsAttention
  const saldo = cobroConMontos(cobro)
  const admite = admiteAdjuntos(order.channel)
  const cobroLabel = cobro ? etiquetasCobro[cobro.estado] : 'Consultando cobro…'
  const fecha = new Date(order.createdAt)
  const tiles = [
    { label: 'Estado', value: statusLabel[order.status] },
    { label: 'Cobro', value: cobroLabel },
    ...(resumen ? [{ label: 'Surtido', value: surtido[resumen.estado_surtido] }] : []),
    { label: 'Fecha', value: fecha.toLocaleDateString('es-BO') },
    ...(order.solicitanteNombre ? [{ label: 'Solicitante', value: order.solicitanteNombre }] : []),
    ...(order.asunto ? [{ label: 'Asunto', value: order.asunto }] : []),
  ]

  return {
    id: order.id,
    number: order.number,
    customer: order.customerName,
    channel: canales[order.channel] ?? 'Tienda',
    condition: order.conditionPago ? condicionPagoLabel[order.conditionPago] : '',
    status: statusLabel[order.status],
    statusTone: tonos[statusChipClass(order.status)],
    date: fecha.toLocaleDateString('es-BO', { day: 'numeric', month: 'short' }) + (version > 1 ? ` · v${version}` : ''),
    version: version > 1 ? version : undefined,
    total,
    paid: saldo?.aplicadoCents ?? 0,
    payment: { label: cobroLabel, tone: cobro ? tonoCobro[cobro.estado] : 'neutral' },
    picked: [0, 0],
    issues: avisos,
    warning: porRevisar
      ? { label: 'Por revisar', title: 'Almacén rechazó o cambió un ítem — sin revisar' }
      : avisos.length ? { label: `${avisos.length} ${avisos.length === 1 ? 'aviso' : 'avisos'}` } : undefined,
    amounts: saldo
      ? { label: 'Saldo pendiente confirmado', value: saldo.porCobrarCents, detail: [{ label: 'Total del pedido', value: total }, { label: 'Pagado', value: saldo.aplicadoCents }] }
      : { label: 'Total del pedido', value: total, detail: [] },
    tiles,
    lines: [],
    activity: [],
    payments: [],
    documents: [],
    documentCount: adjuntos,
    canAttach: admite,
    attachLabel: `${readOnly ? 'Ver' : 'Adjuntar'} documentos del pedido ${order.number}`,
    canAttachFromSummary: admite && (readOnly || order.status !== 'cancelled'),
  }
}
