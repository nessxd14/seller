import { FileText } from 'lucide-react'
import type { ComponentProps } from 'react'
import { EmptyState, Notice } from '../../ui'
import { SuspendidasView, type SuspendedFilter } from '../../ui/comercial/OperationTrays'
import { SuspendedSalesPage, type BandejaSuspendidas } from './SuspendedSalesPage'
import { toSuspendidaRecord } from './suspendidasKitMappers'

const filtros = { all: 'all', retail: 'sale', cotizacion: 'quote' } as const
const tipos = { all: 'all', sale: 'retail', quote: 'cotizacion' } as const

function BandejaKit({ bandeja: b }: { bandeja: BandejaSuspendidas }) {
  const records = b.filas.map((fila) => toSuspendidaRecord(fila, fila.id === b.seleccionada ? b.quote : undefined))
  const conCotizaciones = b.tipo !== 'retail'
  const consultando = conCotizaciones && b.estadoCotizaciones === 'loading'
  const actual = b.filas.find((fila) => fila.id === b.seleccionada)

  return <SuspendidasView
    records={records}
    search={b.query}
    onSearch={b.setQuery}
    filter={filtros[b.tipo]}
    onFilter={(filter: SuspendedFilter) => b.setTipo(tipos[filter])}
    selectedId={b.seleccionada}
    onSelect={b.seleccionar}
    onGoVenta={b.irVenta}
    onRestore={() => { if (actual?.sale) b.restaurar(actual.sale) }}
    onDelete={() => { if (actual?.sale) b.eliminar(actual.sale.id) }}
    onOpenQuote={() => { if (actual?.quoteId) b.abrirCotizacion(actual.quoteId) }}
    notice={conCotizaciones && b.estadoCotizaciones === 'error'
      ? <Notice tone="amber"><span role="alert">No se pudieron consultar las cotizaciones guardadas.</span></Notice>
      : consultando ? <Notice><span role="status">Consultando cotizaciones guardadas…</span></Notice> : undefined}
    emptyState={b.tipo === 'retail' || b.estadoCotizaciones === 'ready' ? <EmptyState icon={FileText} title="No hay operaciones suspendidas" /> : <></>}
  />
}

/** Suspendidas con las vistas del kit de interfaz; la lógica sigue en SuspendedSalesPage. */
export function SuspendedSalesPageKit(props: Omit<ComponentProps<typeof SuspendedSalesPage>, 'Bandeja'>) {
  return <SuspendedSalesPage {...props} Bandeja={BandejaKit} />
}
