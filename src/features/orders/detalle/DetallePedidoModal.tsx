import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { OrderView } from '../../../application/shared/models'
import type { AccionAviso, LineaTiempo, PedidoAviso, PedidoDetalle } from '../../../domain/orders/pedidoEdicion.types'
import { cobroConMontos, type CobroPedido } from '../../../domain/orders/cobroPedido'
import { Modal } from '../../../components/Modal'
import { pedidoEditarPath } from '../../../router/appRoute'
import { navigate } from '../../../router/history'
import { pedidoEdicionService } from '../../../infrastructure/services'
import { PedidoDetalleSaldo, PedidoDetalleShell } from './PedidoDetalleShell'
import { intentoAQuery, type IntentoEdicion } from '../edicion/intento'
import { AvisosPedido } from './AvisosPedido'
import { EstadosPedido } from './EstadosPedido'
import { ItemsPedido } from './ItemsPedido'
import { LineaTiempoPedido } from './LineaTiempoPedido'
import { bs, fechaHora } from './formato'

const textoAccion: Record<AccionAviso, string> = {
  MANTENER_PRECIO: 'Se mantiene el precio del ítem.',
  RECHAZAR_SUSTITUTO: 'Sustituto rechazado.',
}

/**
 * Detalle del pedido con la edición habilitada (feature flag edicionPedido): estados,
 * avisos de Almacén, ítems con su surtido, línea de tiempo, pagos y documentos. Los bloques
 * de pagos/documentos/pie son los de siempre; llegan armados desde OrdersPage.
 */
export function DetallePedidoModal({ order, detalle, notify, onRecargar, onClose, onImprimir, onAdjuntar, cobro, pagos, documentos, pie }: {
  order: OrderView
  detalle: PedidoDetalle
  notify: (mensaje: string) => void
  onRecargar: () => Promise<void>
  onClose: () => void
  onImprimir: () => void
  onAdjuntar?: () => void
  cobro: CobroPedido | null
  pagos: ReactNode
  documentos: ReactNode
  pie: ReactNode
}) {
  const { pedido, estados, permisos, items, avisos, cuenta } = detalle
  const [tiempo, setTiempo] = useState<LineaTiempo | null>(null)
  const [tiempoCargando, setTiempoCargando] = useState(true)
  const [tiempoError, setTiempoError] = useState(false)
  const [enfocarComentario, setEnfocarComentario] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [rechazando, setRechazando] = useState<PedidoAviso | null>(null)

  const cargarTiempo = useCallback(async () => {
    try { setTiempo(await pedidoEdicionService.lineaTiempo(pedido.id)); setTiempoError(false) } catch { setTiempoError(true) } finally { setTiempoCargando(false) }
  }, [pedido.id])
  // La versión del pedido cambia con cada edición / aviso resuelto: la línea de tiempo se vuelve a pedir.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial y recarga cuando cambia la versión del pedido
    void cargarTiempo()
  }, [cargarTiempo, pedido.version])

  const resolver = async (aviso: PedidoAviso, accion: AccionAviso) => {
    setOcupado(true)
    try {
      await pedidoEdicionService.resolverAviso(aviso.id, accion)
      await onRecargar()
      notify(textoAccion[accion])
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo resolver el aviso')
    } finally { setOcupado(false); setRechazando(null) }
  }
  const editarDesdeAviso = (intento: IntentoEdicion) => navigate(`${pedidoEditarPath(String(pedido.id))}${intentoAQuery(intento)}`)
  const comentar = async (texto: string) => {
    try { await pedidoEdicionService.comentar(pedido.id, texto); await cargarTiempo() } catch (error) { notify(error instanceof Error ? error.message : 'No se pudo enviar el comentario'); throw error }
  }

  const subtotal = pedido.subtotal ?? items.filter((item) => item.estado === 'VIGENTE').reduce((suma, item) => suma + item.subtotal, 0)
  const montos = cobroConMontos(cobro)
  const cuentaVigente = cuenta.tiene_cuenta !== false && cuenta.sincronizada && estados.comercial !== 'CANCELADO'
  const saldo = montos?.porCobrarCents ?? (cuentaVigente ? Math.round(cuenta.saldo * 100) : undefined)
  const pagado = montos?.aplicadoCents ?? Math.round((cuentaVigente ? cuenta.pagado : estados.pagado) * 100)
  const documento = {
    ...order, number: pedido.numero, customerName: pedido.cliente_nombre,
    conditionPago: pedido.condicion_pago ?? undefined, creadoPor: pedido.creado_por ?? order.creadoPor,
    sourceQuoteId: pedido.cotizacion_origen_id != null ? String(pedido.cotizacion_origen_id) : order.sourceQuoteId,
    sourceQuoteNumber: pedido.cotizacion_origen_numero ?? order.sourceQuoteNumber,
    asunto: order.asunto ?? (pedido.referencia?.startsWith('Cotización #') ? undefined : pedido.referencia ?? undefined),
  }

  return <>
    <PedidoDetalleShell order={documento} version={pedido.version} revisarTotales={estados.items_cuadran === false}
      onClose={onClose} onImprimir={onImprimir} onComentar={() => setEnfocarComentario((n) => n + 1)}
      onAdjuntar={onAdjuntar} onEditar={permisos.puede_editar ? () => navigate(pedidoEditarPath(String(pedido.id))) : undefined}
      motivoNoEditable={permisos.motivo_no_editable} pie={pie}
      estados={<EstadosPedido estados={estados} total={pedido.total} />}
      resumen={<PedidoDetalleSaldo total={Math.round(pedido.total * 100)} pagado={pagado} pendiente={saldo} enRevision={montos?.enRevisionCents}>
        <details className="pedido-detalle-desglose">
          <summary>Desglose del pedido</summary>
          <dl className="ped-resumen">
            <div><dt>Subtotal</dt><dd>{bs(subtotal)}</dd></div>
            <div><dt>Descuento general</dt><dd>{bs(pedido.descuento_general)}</dd></div>
            {cuenta.tiene_cuenta !== false && <div><dt>Partida en Hermes</dt><dd>{bs(cuenta.partida_total)}</dd></div>}
          </dl>
          {cuenta.tiene_cuenta !== false && (cuenta.sincronizada
            ? <p className="ped-sync ped-sync-ok"><i aria-hidden />Partida al día</p>
            : <p className="ped-sync ped-sync-aviso"><i aria-hidden />Partida desfasada</p>)}
        </details>
        {tiempo?.eventos[0] && <div className="pedido-detalle-actividad">
          <h3>Última actividad</h3>
          <p>{tiempo.eventos[0].titulo}</p>
          <small>{fechaHora(tiempo.eventos[0].creado_en)}</small>
        </div>}
      </PedidoDetalleSaldo>}
      paneles={{
        items: <>
          <AvisosPedido avisos={avisos} items={items} ocupado={ocupado} puedeEditar={permisos.puede_editar}
            onResolver={(aviso, accion) => accion === 'RECHAZAR_SUSTITUTO' ? setRechazando(aviso) : void resolver(aviso, accion)} onEditar={editarDesdeAviso} />
          <h3>Ítems del pedido</h3>
          <ItemsPedido items={items} />
        </>,
        tiempo: <><h3>Actividad del pedido</h3><LineaTiempoPedido pedidoId={pedido.id} datos={tiempo} cargando={tiempoCargando} error={tiempoError}
          enfocarComentario={enfocarComentario} onComentar={comentar} /></>,
        pagos: <div className="ped-pagos">{pagos}</div>,
        documentos: <div className="ped-documentos">{documentos}</div>,
      }} />
    {rechazando && <Modal title="Rechazar sustituto" subtitle={pedido.numero} onClose={() => setRechazando(null)} className="commercial-modal">
      <div className="modal-body"><p>Almacén tendrá que dejar de surtir el sustituto y el ítem volverá a quedar sin cubrir en esa parte. ¿Rechazarlo?</p></div>
      <footer className="modal-actions"><button type="button" className="secondary-button" onClick={() => setRechazando(null)}>Cancelar</button><button type="button" className="danger-button" disabled={ocupado} onClick={() => void resolver(rechazando, 'RECHAZAR_SUSTITUTO')}>Rechazar sustituto</button></footer>
    </Modal>}
  </>
}
