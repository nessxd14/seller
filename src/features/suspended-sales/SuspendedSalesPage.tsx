import { ArrowRight, FileText, PauseCircle, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { FeatureShell, FeatureState, FeatureToolbar } from '../shared/FeatureShell'
import { SellerTray, SellerTrayOptions, SellerTrayPreview, SellerTrayRow } from '../shared/SellerTray'
import { useTraySelection } from '../shared/useTraySelection'
import { ventaLineTotalCents } from '../../domain/sales/ventaPricing'
import { readSuspendedSales, removeSuspendedSale, type SuspendedSale } from '../../infrastructure/local/suspendedSales'
import { quoteService } from '../../infrastructure/services'
import { cotizacionPath } from '../../router/appRoute'
import { navigate } from '../../router/history'
import { coincideBusqueda } from '../../domain/customers/textSearch'
import { formatMoney, money } from '../../domain/common/money'
import type { QuoteDraft } from '../../application/shared/models'

export type { SuspendedSale }

const channelLabel: Record<string, string> = { retail: 'Retail', mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }

// Brief S11 Bloque C2: total de una cotización — misma fórmula que QuotationsPage (línea
// neta de descuento por línea, menos el descuento general del encabezado).
const quoteTotalCents = (quote: QuoteDraft) =>
  quote.totalCents ?? Math.max(0, quote.lines.reduce((sum, line) => sum + Math.round(line.unitPriceCents * line.quantity * (10_000 - line.discountBasisPoints) / 10_000), 0) - quote.generalDiscountCents)

type SuspendedType = 'retail' | 'cotizacion'

export interface FilaSuspendida {
  id: string
  type: SuspendedType
  channel: string
  customer: string
  totalCents: number
  date: string
  number?: string
  quoteId?: string
  sale?: SuspendedSale
}
type UnifiedRow = FilaSuspendida

/** Lo que la bandeja del kit necesita de la página: filas filtradas y las acciones de siempre. */
export interface BandejaSuspendidas {
  filas: FilaSuspendida[]
  seleccionada?: string
  seleccionar: (id: string) => void
  /** Detalle de la cotización elegida: undefined mientras se consulta, null si falló. */
  quote?: QuoteDraft | null
  estadoCotizaciones: 'loading' | 'ready' | 'error'
  query: string
  setQuery: (value: string) => void
  tipo: 'all' | SuspendedType
  setTipo: (value: 'all' | SuspendedType) => void
  irVenta: () => void
  restaurar: (sale: SuspendedSale) => void
  eliminar: (id: string) => void
  abrirCotizacion: (id: string) => void
}

/**
 * Brief S11 Bloque C2: "puede que estén manejando una venta retail y de la nada se vaya
 * la luz y puff" — pero las ventas retail suspendidas viven en localStorage (por
 * navegador: si Cristian suspende algo en la caja, Rony no lo ve desde su máquina) y una
 * cotización que puede tardar días y retomar otra persona necesita vivir en la base. Una
 * cotización en BORRADOR *es* una venta suspendida — no hace falta un mecanismo nuevo,
 * solo que esta pantalla las muestre juntas, cada una con su tipo. El corte es el estado:
 * BORRADOR aparece acá, cualquier otro (una vez que se guarda formalmente) sale de esta
 * lista — "ya cuando se guarda ahí ya pasa a ser una cotización".
 * No hacer: las ventas retail NO se mueven a la base en esta ronda (localStorage está
 * bien para su ciclo de vida corto; migrarlas es otro trabajo).
 */
export function SuspendedSalesPage({ hasCurrentCart, onRestore, onIrVenta, notify, Bandeja }: { onIrVenta: () => void; hasCurrentCart: boolean; onRestore: (sale: SuspendedSale) => void; notify: (message: string) => void; Bandeja?: ComponentType<{ bandeja: BandejaSuspendidas }> }) {
  const [sales, setSales] = useState(readSuspendedSales)
  const [quotesBorrador, setQuotesBorrador] = useState<QuoteDraft[]>([])
  const [estadoCotizaciones, setEstadoCotizaciones] = useState<'loading' | 'ready' | 'error'>('loading')
  const [query, setQuery] = useState('')
  const [detalleQuote, setDetalleQuote] = useState<{ id: string; quote: QuoteDraft | null }>()
  const [typeFilter, setTypeFilter] = useState<'all' | SuspendedType>('all')

  useEffect(() => {
    let vigente = true
    void quoteService.list().then((quotes) => {
      if (!vigente) return
      setQuotesBorrador(quotes.filter((q) => q.status === 'draft'))
      setEstadoCotizaciones('ready')
    }).catch(() => { if (vigente) setEstadoCotizaciones('error') })
    return () => { vigente = false }
  }, [])

  const rows: UnifiedRow[] = useMemo(() => [
    ...sales.map((sale): UnifiedRow => ({
      id: `retail:${sale.id}`,
      type: 'retail',
      channel: channelLabel[sale.channel] ?? sale.channel,
      customer: sale.customer,
      totalCents: Math.round(sale.total * 100),
      date: sale.date,
      sale,
    })),
    ...quotesBorrador.map((quote): UnifiedRow => ({
      id: `cotizacion:${quote.id}`,
      type: 'cotizacion',
      channel: channelLabel[quote.channel] ?? quote.channel,
      customer: quote.customerName || 'Sin cliente',
      totalCents: quoteTotalCents(quote),
      date: quote.createdAt,
      quoteId: quote.id,
      number: quote.number || `COT-${quote.id}`,
    })),
  ], [sales, quotesBorrador])

  const filtered = useMemo(() =>
    rows.filter((row) => (typeFilter === 'all' || row.type === typeFilter) && coincideBusqueda(`${row.customer} ${row.channel} ${row.number ?? ''}`, query))
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
  [rows, query, typeFilter])

  const restore = (sale: SuspendedSale) => { if (hasCurrentCart && !confirm('Hay una operación actual. ¿Deseas reemplazarla por la venta suspendida?')) return; onRestore(sale); notify('Venta suspendida restaurada') }
  const remove = (id: string) => { if (!confirm('¿Eliminar definitivamente esta venta suspendida local?')) return; removeSuspendedSale(id); setSales(readSuspendedSales()); notify('Venta suspendida eliminada') }

  const seleccion = useTraySelection(filtered)
  const actual = seleccion.active
  const quoteId = actual?.quoteId
  useEffect(() => {
    if (!quoteId) return
    let vigente = true
    void quoteService.getById(quoteId).then(
      (quote) => { if (vigente) setDetalleQuote({ id: quoteId, quote }) },
      () => { if (vigente) setDetalleQuote({ id: quoteId, quote: null }) },
    )
    return () => { vigente = false }
  }, [quoteId])
  const quote = detalleQuote?.id === quoteId ? detalleQuote?.quote : undefined
  const tipo = (row: UnifiedRow) => row.type === 'retail' ? 'Venta suspendida' : 'Cotización en borrador'

  if (Bandeja) return <Bandeja bandeja={{
    filas: filtered, seleccionada: actual?.id,
    seleccionar: (id) => { const fila = filtered.find((row) => row.id === id); if (fila) seleccion.select(fila) },
    quote, estadoCotizaciones, query, setQuery, tipo: typeFilter, setTipo: setTypeFilter,
    irVenta: onIrVenta, restaurar: restore, eliminar: remove, abrirCotizacion: (id) => navigate(cotizacionPath(id)),
  }} />

  return <FeatureShell className="suspendidas-workspace" eyebrow="BANDEJA UNIFICADA" title="Suspendidas"
    subtitle="Retoma una venta en pausa o abre una cotización en borrador."
    action={<div className="seller-tray-hero"><button type="button" className="primary-button" onClick={onIrVenta}>Ir a Venta <ArrowRight size={15} aria-hidden /></button></div>}>
    <div className="seller-tray-layout">
      <SellerTray title="Operaciones en pausa" icon={PauseCircle} count={`${filtered.length} ${filtered.length === 1 ? 'resultado' : 'resultados'}`}
        filters={<FeatureToolbar query={query} onQuery={setQuery} placeholder="Cliente, número o canal">
          <SellerTrayOptions label="Tipo de operación" value={typeFilter} options={[['all', 'Todas'], ['retail', 'Ventas'], ['cotizacion', 'Cotizaciones']]} onChange={setTypeFilter} />
        </FeatureToolbar>}>
        {typeFilter !== 'retail' && estadoCotizaciones === 'error' && <p className="line-stock-error" role="alert">No se pudieron consultar las cotizaciones guardadas.</p>}
        {typeFilter !== 'retail' && estadoCotizaciones === 'loading' && <p role="status">Consultando cotizaciones guardadas…</p>}
        {!filtered.length && (typeFilter === 'retail' || estadoCotizaciones === 'ready') && <FeatureState type={rows.length ? 'no-results' : 'empty'} text="No hay operaciones suspendidas" />}
        {filtered.length > 0 && <ul className="seller-tray-list">{filtered.map((row) => <SellerTrayRow key={row.id}
          icon={row.type === 'retail' ? PauseCircle : FileText} title={row.customer} secondary={[tipo(row), row.number ?? row.channel].join(' · ')}
          selected={row.id === actual?.id} onSelect={() => seleccion.select(row)}
          trailing={<strong>{formatMoney(money(row.totalCents))}</strong>} />)}</ul>}
      </SellerTray>
      <SellerTrayPreview title="Vista previa de la operación" icon={FileText} mobileOpen={seleccion.mobileOpen} onClose={seleccion.close}
        state={actual && <span className="seller-tray-state" data-tone="blue">{tipo(actual)}</span>}
        actions={actual && (actual.sale ? <>
          <button type="button" className="secondary-button" aria-label="Eliminar venta suspendida" onClick={() => remove(actual.sale!.id)}><Trash2 aria-hidden /></button>
          <button type="button" className="primary-button" onClick={() => restore(actual.sale!)}><RotateCcw aria-hidden /> Restaurar</button>
        </> : quoteId && <a className="primary-button" href={cotizacionPath(quoteId)} onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          navigate(cotizacionPath(quoteId))
        }}><ArrowRight aria-hidden /> Abrir cotización</a>)}>
        {actual ? <>
          <div className="seller-preview-identity"><h3>{actual.customer}</h3><p>{quote?.asunto || tipo(actual)}</p></div>
          <dl className="seller-preview-meta">
            <div><dt>Canal</dt><dd>{actual.channel}</dd></div>
            {actual.number && <div><dt>Cotización</dt><dd>{actual.number}</dd></div>}
            <div><dt>Guardado</dt><dd>{new Date(actual.date).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })}</dd></div>
          </dl>
          {actual.sale ? <section><h4>Productos · {actual.sale.cart.length}</h4><ul className="seller-preview-line-list">
            {actual.sale.cart.map((linea) => <li key={linea.id}><span><strong>{linea.nombre}</strong><small>{linea.cantidad} {linea.presentacionNombre ?? 'uds.'}</small></span><strong>{formatMoney(money(ventaLineTotalCents(linea)))}</strong></li>)}
          </ul></section> : quote ? <section><h4>Productos · {quote.lines.length}</h4><ul className="seller-preview-line-list">
            {quote.lines.map((linea) => <li key={linea.id}><span><strong>{linea.name}</strong><small>{linea.quantity} {linea.presentacionNombre ?? 'uds.'}</small></span></li>)}
          </ul></section> : <p role="status">{quote === null ? 'No se pudo cargar el detalle de la cotización.' : 'Consultando productos…'}</p>}
          <div className="seller-preview-total"><span>{actual.sale ? 'Total de la venta' : 'Total de la cotización'}</span><strong>{formatMoney(money(actual.totalCents))}</strong></div>
        </> : <p>Selecciona una operación para ver su contenido.</p>}
      </SellerTrayPreview>
    </div>
  </FeatureShell>
}
