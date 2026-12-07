import { LoaderCircle, Warehouse } from 'lucide-react'
import { Button, EmptyState, Notice } from '../../ui'
import { VentaDirectaView, type VtdAction } from '../../ui/venta-directa/VentaDirectaView'
import { CobrarVtdKit } from './CobrarVtdKit'
import { VentaDirectaPage, type BandejaVtd } from './VentaDirectaPage'
import { opcionesEntrega, toVtdSale } from './vtdKitMappers'

const textoVacio = (b: BandejaVtd) => {
  if (b.busqueda.trim() || b.filtros.payment || b.filtros.delivery || b.filtros.shortage) return 'No encontramos ventas directas'
  return b.turno === 'actual' ? 'No hay ventas directas abiertas en este turno' : 'No hay cobros pendientes de otros turnos'
}

function BandejaKit({ bandeja: b }: { bandeja: BandejaVtd }) {
  const sales = b.visibles.map((fila) => {
    const sale = toVtdSale({ id: fila.id, venta: fila.venta, anterior: fila.cobroAnterior, info: b.info.get(fila.id) })
    return fila.id === b.seleccionada ? { ...sale, actions: b.acciones } : sale
  })
  const acciones: Record<VtdAction, () => void> = {
    pay: b.cobrar, adjust: b.ajustar, delivery: b.consultarEntrega, later: b.pagoPosterior,
    reject: b.rechazar, cancel: b.anular, ticket: b.verTicket,
  }

  return <>
    {b.error && <Notice tone="amber"><span role="alert">{b.error}</span> <Button size="sm" disabled={b.refrescando} onClick={b.actualizar}>Reintentar</Button></Notice>}
    <VentaDirectaView
      sales={sales}
      scope={b.turno === 'actual' ? 'current' : 'previous'}
      onScope={(scope) => b.cambiarTurno(scope === 'current' ? 'actual' : 'otros')}
      counts={{ current: b.cuentas.actual, previous: b.cuentas.otros }}
      metrics={b.metricas
        ? { open: b.metricas.abiertas, toCollect: b.metricas.porCobrarCents, toCollectCount: b.metricas.porCobrar, shortages: b.metricas.faltantes }
        : { open: '—', toCollect: null, toCollectCount: 0, shortages: '—' }}
      search={b.busqueda}
      onSearch={b.buscar}
      payment={b.filtros.payment}
      onPayment={(payment) => b.filtrar({ payment })}
      delivery={b.filtros.delivery}
      onDelivery={(delivery) => b.filtrar({ delivery })}
      deliveryOptions={[{ value: '', label: 'Entrega' }, ...opcionesEntrega]}
      onlyShortage={b.filtros.shortage}
      onOnlyShortage={(shortage) => b.filtrar({ shortage })}
      selectedId={b.seleccionada}
      onSelect={b.seleccionar}
      onAction={(_id, action) => acciones[action]()}
      onRefresh={b.actualizar}
      refreshing={b.refrescando}
      busy={b.ocupada}
      syncLabel=""
      shiftLabel="Turno de caja actual"
      emptyState={!b.metricas
        ? (b.error ? <EmptyState icon={Warehouse} title="La bandeja no se pudo cargar" /> : <EmptyState icon={LoaderCircle} title="Cargando ventas directas" />)
        : <EmptyState icon={Warehouse} title={textoVacio(b)} />}
    />
  </>
}

/**
 * Venta Directa con la bandeja y el cobro del kit de interfaz. La lógica, el ajuste, el
 * rechazo, la anulación, el pago posterior y el ticket siguen siendo los de VentaDirectaPage.
 */
export function VentaDirectaPageKit({ notify }: { notify: (message: string) => void }) {
  return <VentaDirectaPage notify={notify} Bandeja={BandejaKit} ModalCobro={CobrarVtdKit} />
}
