import { ClipboardList, ExternalLink, Paperclip } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { OrderView } from '../../../application/shared/models'
import { CobroPedidoBadge } from '../../../components/CobroPedidoBadge'
import { Modal } from '../../../components/Modal'
import { formatMoney, money } from '../../../domain/common/money'
import type { CobroPedido } from '../../../domain/orders/cobroPedido'
import type { ResumenPedido } from '../../../domain/orders/pedidoEdicion.types'
import { condicionPagoLabel, statusChipClass, statusLabel } from '../../shared/FeatureShell'
import { ResumenDocumentosPedido } from './PedidoAdjuntos'

const vistas = [
  { id: 'resumen', label: 'Resumen rápido', Icon: ClipboardList },
  { id: 'documentos', label: 'Documentos', Icon: Paperclip },
] as const

type Vista = (typeof vistas)[number]['id']

const estadosSurtido = {
  DESPACHADO: 'Despachado',
  PARCIAL: 'Despacho parcial',
  SIN_DESPACHAR: 'Por despachar',
} as const

export function PedidoResumenModal({ pedido, total, canal, cobro, resumen, revision, readOnly, onClose, onAbrir, onAdjuntar }: {
  pedido: OrderView
  total: number
  canal: string
  cobro: CobroPedido | null
  resumen?: ResumenPedido
  revision: number
  readOnly: boolean
  onClose: () => void
  onAbrir: () => void
  onAdjuntar?: () => void
}) {
  const prefijo = useId()
  const [vista, setVista] = useState<Vista>('resumen')
  const tabs = useRef<HTMLDivElement>(null)
  const adjuntar = !readOnly && pedido.status !== 'cancelled'
  const puedeVerAdjuntos = onAdjuntar && (readOnly || adjuntar)

  return <Modal side title={`Resumen del pedido ${pedido.number}`} subtitle={pedido.customerName} className="pedido-resumen-modal" onClose={onClose}>
    <div className="modal-body">
      <div ref={tabs} className="pedido-resumen-tabs" data-vista={vista} role="tablist" aria-label="Vistas del pedido" onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const siguiente = event.key === 'Home' ? 'resumen' : event.key === 'End' ? 'documentos' : vista === 'resumen' ? 'documentos' : 'resumen'
        setVista(siguiente)
        tabs.current?.querySelector<HTMLButtonElement>(`[data-vista="${siguiente}"]`)?.focus()
      }}>
        {vistas.map(({ id, label, Icon }) => <button
          key={id} id={`${prefijo}-${id}`} data-vista={id} type="button" role="tab"
          aria-controls={`${prefijo}-contenido`} aria-selected={vista === id} tabIndex={vista === id ? 0 : -1}
          onClick={() => setVista(id)}
        ><Icon size={16} aria-hidden />{label}</button>)}
      </div>
      <div id={`${prefijo}-contenido`} role="tabpanel" aria-labelledby={`${prefijo}-${vista}`} tabIndex={0}>
        {vista === 'resumen' ? <div className="pedido-resumen-datos">
          <div className="pedido-resumen-total"><span>Total del pedido</span><strong>{formatMoney(money(total))}</strong></div>
          <dl>
            <div><dt>Estado</dt><dd><span className={`status-chip ${statusChipClass(pedido.status)}`}>{statusLabel[pedido.status]}</span></dd></div>
            <div><dt>Cobro</dt><dd><CobroPedidoBadge cobro={cobro} /></dd></div>
            <div><dt>Canal</dt><dd>{canal}</dd></div>
            <div><dt>Fecha</dt><dd>{new Date(pedido.createdAt).toLocaleDateString('es-BO')}</dd></div>
            {pedido.conditionPago && <div><dt>Condición de pago</dt><dd>{condicionPagoLabel[pedido.conditionPago]}</dd></div>}
            {pedido.solicitanteNombre && <div><dt>Solicitante</dt><dd>{pedido.solicitanteNombre}</dd></div>}
            {resumen && <div><dt>Surtido</dt><dd>{estadosSurtido[resumen.estado_surtido]}</dd></div>}
            {resumen && resumen.avisos.length > 0 && <div><dt>Avisos de almacén</dt><dd>{resumen.avisos.length}</dd></div>}
            {pedido.asunto && <div className="pedido-resumen-asunto"><dt>Asunto</dt><dd>{pedido.asunto}</dd></div>}
          </dl>
        </div> : <ResumenDocumentosPedido pedidoId={pedido.id} canal={pedido.channel} revision={revision} />}
      </div>
    </div>
    <footer className="modal-actions pedido-resumen-actions">
      {vista === 'documentos' && puedeVerAdjuntos && <button className="secondary-button" onClick={onAdjuntar}>
        <Paperclip size={16} aria-hidden />{adjuntar ? 'Adjuntar documentos' : 'Ver adjuntos'}
      </button>}
      <button className="primary-button" onClick={onAbrir}><ExternalLink size={16} aria-hidden />Abrir pedido completo</button>
    </footer>
  </Modal>
}
