import { Clock3, Coins, FilePenLine, List, MessageSquare, Paperclip, Printer } from 'lucide-react'
import { useId, useRef, useState, type ReactNode } from 'react'
import type { OrderView } from '../../../application/shared/models'
import { Modal } from '../../../components/Modal'
import { AutoriaBadge } from '../../../components/AutoriaBadge'
import { formatMoney, money } from '../../../domain/common/money'
import { cotizacionPath } from '../../../router/appRoute'
import { navigate } from '../../../router/history'
import { condicionPagoLabel } from '../../shared/FeatureShell'
import './pedido-detalle.css'

const tabs = [
  { id: 'items', label: 'Ítems', Icon: List },
  { id: 'tiempo', label: 'Línea de tiempo', Icon: Clock3 },
  { id: 'pagos', label: 'Pagos', Icon: Coins },
  { id: 'documentos', label: 'Documentos', Icon: Paperclip },
] as const
export type PestanaDetalle = (typeof tabs)[number]['id']

export function pestanaDesdeUrl(search: string): PestanaDetalle {
  const tab = new URLSearchParams(search).get('tab')
  return tab === 'linea-tiempo' ? 'tiempo' : tab === 'pagos' ? 'pagos' : tab === 'documentos' ? 'documentos' : 'items'
}

const channelLabels: Record<string, string> = {
  retail: 'Retail', mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo',
}

export function PedidoDetalleSaldo({ total, pagado, pendiente, enRevision, children }: {
  total: number
  pagado?: number
  pendiente?: number
  enRevision?: number
  children?: ReactNode
}) {
  return <aside className="pedido-detalle-resumen" aria-label="Resumen de importes">
    <div className="pedido-detalle-saldo">
      <dl className="pedido-detalle-saldo-principal">
        <dt>{pendiente === undefined ? 'Total del pedido' : 'Saldo pendiente'}</dt>
        <dd>{formatMoney(money(pendiente ?? total))}</dd>
      </dl>
      {(pendiente !== undefined || pagado !== undefined) && <dl className="pedido-detalle-saldo-montos">
        {pendiente !== undefined && <div><dt>Total del pedido</dt><dd>{formatMoney(money(total))}</dd></div>}
        {pagado !== undefined && <div><dt>Pagado</dt><dd>{formatMoney(money(pagado))}</dd></div>}
      </dl>}
      {enRevision != null && enRevision > 0 && <dl className="pedido-detalle-en-revision"><dt>En revisión</dt><dd>{formatMoney(money(enRevision))}</dd></dl>}
    </div>
    {children}
  </aside>
}

export function PedidoDetalleShell({ order, version, revisarTotales, estados, resumen, paneles, pie, motivoNoEditable, onClose, onImprimir, onComentar, onAdjuntar, onEditar }: {
  order: OrderView
  version?: number
  revisarTotales?: boolean
  estados: ReactNode
  resumen: ReactNode
  paneles: Record<PestanaDetalle, ReactNode>
  pie: ReactNode
  motivoNoEditable?: string | null
  onClose: () => void
  onImprimir: () => void
  onComentar?: () => void
  onAdjuntar?: () => void
  onEditar?: () => void
}) {
  const prefijo = useId()
  const tablist = useRef<HTMLDivElement>(null)
  const [vista, setVista] = useState(() => pestanaDesdeUrl(window.location.search))
  const heading = <div className="pedido-detalle-cabecera">
    <div className="pedido-detalle-identidad">
      <small>{order.number}</small>
      <h2>{order.customerName}</h2>
      <div className="pedido-detalle-etiquetas">
        <span className={`pedidos-canal-chip ${order.channel}`}>{channelLabels[order.channel]}</span>
        {order.conditionPago && <span className="pedidos-meta-chip">{condicionPagoLabel[order.conditionPago]}</span>}
        {version !== undefined && <span className="pedidos-meta-chip">Versión {version}</span>}
        {revisarTotales && <span className="ped-chip ped-chip-amber">Revisar totales</span>}
      </div>
    </div>
    <div className="pedido-detalle-acciones">
      <button type="button" className="ped-btn ped-btn-suave" onClick={onImprimir}><Printer aria-hidden /> Imprimir</button>
      {onComentar && <button type="button" className="ped-btn ped-btn-suave" onClick={() => { setVista('tiempo'); onComentar() }}><MessageSquare aria-hidden /> Comentar</button>}
      {onAdjuntar && <button type="button" className="ped-btn ped-btn-suave pedido-detalle-adjuntar" onClick={onAdjuntar}><Paperclip aria-hidden /> Adjuntar</button>}
      {onEditar && <button type="button" className="ped-btn ped-btn-suave" aria-label="Editar pedido" onClick={onEditar}><FilePenLine aria-hidden /> Editar</button>}
    </div>
  </div>
  const origen = order.sourceQuoteId ? cotizacionPath(order.sourceQuoteId) : undefined

  return <Modal title={`Pedido ${order.number}`} headerContent={heading} onClose={onClose} wide className="commercial-modal pedido-detalle-modal">
    <div className="modal-body pedido-detalle-cuerpo">
      <div className="pedido-detalle-datos">
        {origen && <a href={origen} className="autoria-source-link" onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          navigate(origen)
        }}>Cotización de origen{order.sourceQuoteNumber && ` · ${order.sourceQuoteNumber}`}</a>}
        <AutoriaBadge label={origen ? 'Convertido por' : 'Creado por'} email={order.creadoPor} />
        {order.asunto && <p className="pedido-detalle-asunto"><b>Asunto</b> · {order.asunto}</p>}
        {motivoNoEditable && !onEditar && <p className="pedido-detalle-asunto">{motivoNoEditable}</p>}
      </div>
      {order.solicitanteNombre && <section className="pedido-detalle-solicitud" aria-label="Datos de la solicitud">
        <h3>Datos de la solicitud</h3>
        <dl><div><dt>Responsable de la solicitud</dt><dd>{order.solicitanteNombre}</dd></div></dl>
      </section>}
      {estados}
      <div ref={tablist} className="pedido-detalle-tabs" role="tablist" aria-label="Secciones del pedido" onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const current = tabs.findIndex(({ id }) => id === vista)
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
          (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
        const next = tabs[index].id
        setVista(next)
        tablist.current?.querySelector<HTMLButtonElement>(`[data-vista="${next}"]`)?.focus()
      }}>
        {tabs.map(({ id, Icon, label }) => <button key={id} type="button" role="tab" id={prefijo + '-' + id}
          data-vista={id} aria-controls={prefijo + '-panel-' + id} aria-selected={vista === id} tabIndex={vista === id ? 0 : -1}
          onClick={() => setVista(id)}><Icon size={16} aria-hidden /> {label}</button>)}
      </div>
      <div className="pedido-detalle-contenido">
        {tabs.map(({ id }) => <section key={id} id={prefijo + '-panel-' + id}
          role="tabpanel" aria-labelledby={prefijo + '-' + id} hidden={vista !== id} tabIndex={0} className="pedido-detalle-seccion">
          {vista === id && paneles[id]}
        </section>)}
        {resumen}
      </div>
    </div>
    {pie}
  </Modal>
}
