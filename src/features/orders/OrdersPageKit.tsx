import { useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { LegacyBlock } from '../../components/LegacyBlock'
import { etiquetasCobro, type EstadoCobroPedido } from '../../domain/orders/cobroPedido'
import { SEGMENTOS_PEDIDO } from '../../domain/orders/segmentoPedido'
import { EmptyState, SelectField } from '../../ui'
import { PedidosView, type SummaryTab } from '../../ui/pedidos/PedidosView'
import { statusLabel } from '../shared/FeatureShell'
import { ResumenDocumentosPedido } from './detalle/PedidoAdjuntos'
import { OrdersPage, type BandejaPedidos } from './OrdersPage'
import { toOrderRecord } from './pedidosKitMappers'

const estados = ['draft', 'confirmed', 'awaiting_stock', 'reserved', 'preparing', 'ready', 'dispatched', 'delivered', 'cancelled']
const cobrosFiltro: EstadoCobroPedido[] = ['pagado', 'parcial', 'por_verificar', 'pendiente', 'revisar', 'cancelado', 'sin_partida', 'sin_pendiente', 'no_aplica', 'no_disponible']

const textoVacio = (b: BandejaPedidos) => {
  if (b.status === 'loading') return 'Cargando pedidos'
  if (b.status === 'error') return 'No se pudieron cargar'
  if (b.paymentFilter !== 'all' && !b.cobrosCargados) return 'Consultando cobros…'
  return 'No hay pedidos con estos filtros'
}

function BandejaKit({ bandeja: b }: { bandeja: BandejaPedidos }) {
  const [summaryTab, setSummaryTab] = useState<SummaryTab>('overview')
  const listo = b.status === 'ready'
  const orders = listo ? b.filas.map(({ order, total }) => toOrderRecord({
    order, total, cobro: b.getCobro(order.id), resumen: b.resumenes.get(Number(order.id)),
    versiones: b.versionCounts[order.id], adjuntos: b.conteosAdjuntos[order.id] ?? 0, readOnly: b.readOnly,
  })) : []
  const elegido = listo ? b.filas.find(({ order }) => order.id === b.seleccionada)?.order : undefined
  const adjuntar = (id: string) => {
    const fila = b.filas.find(({ order }) => order.id === id)
    if (fila) b.adjuntar(fila.order)
  }

  return <PedidosView
    tab={b.segmento === 'todos' ? 'all' : b.segmento}
    onTab={(tab) => b.cambiarSegmento(tab in SEGMENTOS_PEDIDO ? tab as keyof typeof SEGMENTOS_PEDIDO : 'todos')}
    syncLabel={b.cobrosActualizados ? `Consultado ${b.cobrosActualizados.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}` : ''}
    onRefresh={b.refreshCobros}
    orders={orders}
    metrics={{
      orders: listo ? b.totalPedidos : '—',
      withIssues: listo && b.conAvisosActivo ? b.conAvisos : '—',
      onlineToVerify: listo && b.porVerificar !== null ? b.porVerificar : '—',
    }}
    verifyMetric={{ label: 'Pagos por verificar', onClick: () => b.setPaymentFilter('por_verificar') }}
    filters={{ search: b.query, status: b.filter, payment: b.paymentFilter, sort: b.orden, onlyIssues: b.soloAvisos }}
    onFilters={(patch) => {
      if (patch.search !== undefined) b.setQuery(patch.search)
      if (patch.status !== undefined) b.setFilter(patch.status as BandejaPedidos['filter'])
      if (patch.payment !== undefined) b.setPaymentFilter(patch.payment as BandejaPedidos['paymentFilter'])
      if (patch.sort !== undefined) b.setOrden(patch.sort)
      if (patch.onlyIssues !== undefined && b.conAvisosActivo) b.setSoloAvisos(patch.onlyIssues)
    }}
    statusOptions={[{ value: 'all', label: 'Estado' }, ...estados.map((value) => ({ value, label: statusLabel[value] }))]}
    paymentOptions={[{ value: 'all', label: 'Cobro' }, ...cobrosFiltro.map((value) => ({ value, label: etiquetasCobro[value] }))]}
    sortOptions={Object.entries(b.ordenes).map(([value, label]) => ({ value, label }))}
    showIssuesFilter={b.conAvisosActivo}
    extraFilters={<SelectField autoWidth aria-label="Filtrar por canal comercial" value={b.channelFilter} onChange={(e) => b.setChannelFilter(e.target.value)}
      options={[{ value: 'all', label: 'Canal comercial' }, ...Object.entries(b.canales).map(([value, label]) => ({ value, label }))]} />}
    rowLabel={(order) => `Resumen rápido del pedido ${order.number}`}
    emptyState={<EmptyState icon={ClipboardList} title={textoVacio(b)} />}
    selectedId={elegido?.id}
    onSelect={b.seleccionar}
    summaryTab={summaryTab}
    onSummaryTab={setSummaryTab}
    summaryDocuments={elegido && <LegacyBlock bare><ResumenDocumentosPedido key={elegido.id} pedidoId={elegido.id} canal={elegido.channel} revision={b.revisionAdjuntos} /></LegacyBlock>}
    onOpenDetail={b.abrir}
    onAttach={adjuntar}
    onReviewIssues={b.abrir}
  />
}

/**
 * Pedidos con la bandeja del kit de interfaz. La lógica y las ventanas del pedido (detalle,
 * anticipo, adjuntos, anulación, edición) siguen siendo las de OrdersPage.
 */
export function OrdersPageKit(props: { notify: (message: string) => void; canDispatch?: boolean; readOnly?: boolean }) {
  return <OrdersPage {...props} Bandeja={BandejaKit} />
}
