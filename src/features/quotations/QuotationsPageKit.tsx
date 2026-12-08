import { Copy, Eye, FileText, LoaderCircle, ShoppingCart, X } from 'lucide-react'
import type { ComponentProps } from 'react'
import type { QuoteWorkflowStatus } from '../../application/shared/models'
import { Button, EmptyState, SelectField, TextInput } from '../../ui'
import { CotizacionesView } from '../../ui/comercial/CotizacionesView'
import { statusLabel } from '../shared/FeatureShell'
import { toQuoteRecord } from './cotizacionesKitMappers'
import { QuotationsPage, type BandejaCotizaciones } from './QuotationsPage'

function BandejaKit({ bandeja: b }: { bandeja: BandejaCotizaciones }) {
  const records = b.status === 'ready' ? b.filas.map(({ quote, total }) => toQuoteRecord(quote, total)) : []
  const filtrando = Boolean(b.query || b.filter !== 'all' || b.fecha)

  return <CotizacionesView
    records={records}
    search={b.query}
    onSearch={b.setQuery}
    status={b.filter}
    onStatus={(value) => b.setFilter(value as 'all' | QuoteWorkflowStatus)}
    statusOptions={[{ value: 'all', label: 'Todos los estados' }, ...b.estados.map((value) => ({ value, label: statusLabel[value] }))]}
    onOpen={b.abrir}
    onNew={b.crear}
    readOnly={b.readOnly}
    count={b.status === 'ready' ? undefined : ''}
    rowLabel={(record) => `Ver cotización ${b.filas.find(({ quote }) => quote.id === record.id)?.quote.number ?? record.id}`}
    extraFilters={<>
      <span style={{ width: 170, flex: 'none' }}><TextInput type="date" aria-label="Fecha del documento" title="Fecha del documento" value={b.fecha} onChange={(e) => b.setFecha(e.target.value)} /></span>
      <SelectField autoWidth aria-label="Ordenar cotizaciones" value={b.orden} onChange={(e) => b.setOrden(e.target.value)}
        options={Object.entries(b.ordenes).map(([value, label]) => ({ value, label }))} />
      {filtrando && <Button size="lg" icon={X} onClick={b.limpiar}>Limpiar filtros</Button>}
    </>}
    rowActions={(record) => {
      const quote = b.filas.find((fila) => fila.quote.id === record.id)?.quote
      if (!quote) return null
      const accion = (label: string, icon: ComponentProps<typeof Button>['icon'], onClick: () => void, title: string, disabled = false) =>
        <Button size="sm" iconOnly icon={icon} aria-label={label} title={title} disabled={disabled} onClick={onClick} />
      return <>
        {accion(`Vista previa de ${quote.number}`, b.previsualizando === quote.id ? LoaderCircle : Eye, () => b.previsualizar(quote.id), 'Vista previa / exportar', b.previsualizando === quote.id)}
        {!b.readOnly && accion(`Duplicar ${quote.number}`, b.duplicando === quote.id ? LoaderCircle : Copy, () => b.duplicar(quote.id), 'Duplicar', b.duplicando !== null)}
        {!b.readOnly && quote.status === 'approved' && accion(`Convertir ${quote.number} en pedido`, ShoppingCart, () => b.abrir(quote.id), 'Convertir en pedido')}
      </>
    }}
    emptyState={<EmptyState icon={FileText} title={b.status === 'loading' ? 'Cargando cotizaciones' : b.status === 'error' ? 'No se pudieron cargar' : 'No hay cotizaciones'} />}
  />
}

/**
 * Cotizaciones con la bandeja del kit de interfaz. El editor (DraftOrderEditor), la vista
 * previa A4 y la conversión a pedido siguen siendo los de QuotationsPage.
 */
export function QuotationsPageKit(props: Omit<ComponentProps<typeof QuotationsPage>, 'Bandeja'>) {
  return <QuotationsPage {...props} Bandeja={BandejaKit} />
}
