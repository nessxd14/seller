import type { ReactNode } from 'react'
import { ArrowUpRight, Eye, FilePenLine, FileText, PauseCircle, RotateCcw, ShoppingCart, Trash2, Truck, Warehouse } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, EmptyState, TotalBand } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Segmented, type SegmentedItem } from '../primitives/Inputs'
import { money, plural } from '../format'
import { KeyValues, LineItems, PreviewActions, PreviewBody, PreviewTitle, RecordList, RecordRow, SectionTitle, TrayLayout, TrayPanel } from '../shared/Tray'
import type { OperationRecord } from './types'

const ICON = { sale: ShoppingCart, quote: FileText, vtd: Warehouse, transfer: Truck }

interface TrayProps<F extends string> {
  records: OperationRecord[]
  search: string
  onSearch: (v: string) => void
  filter: F
  onFilter: (f: F) => void
  selectedId?: string
  onSelect: (id: string) => void
  onGoVenta: () => void
  /** Reemplaza el conteo de la cabecera (p. ej. mientras carga). */
  count?: string
  extraFilters?: ReactNode
  notice?: ReactNode
  emptyState?: ReactNode
  /** Hay una acción en curso. */
  busy?: boolean
}

function Preview({ record, emptyText, actions, headIcon }: { record?: OperationRecord; emptyText: string; actions: ReactNode; headIcon: typeof Eye }) {
  return (
    <TrayPanel title="Vista previa" icon={headIcon} headExtra={record?.status && <Badge dot tone={record.status.tone}>{record.status.label}</Badge>}>
      {record ? (
        <PreviewBody>
          <PreviewTitle title={record.preview.title} subtitle={record.preview.subtitle} />
          <KeyValues rows={record.preview.facts} />
          {record.preview.linesStatus ? <p role="status">{record.preview.linesStatus}</p> : record.preview.lines.length > 0 && <>
            <SectionTitle note={record.preview.linesNote}>Productos</SectionTitle>
            <LineItems label="Productos" items={record.preview.lines.map((l) => ({ ...l, amount: l.amount === undefined ? undefined : money(l.amount) }))} />
          </>}
          {!record.hideAmount && <TotalBand label={record.preview.totalLabel} value={money(record.amount)} />}
          {actions}
        </PreviewBody>
      ) : <EmptyState icon={headIcon} title="Nada para mostrar" description={emptyText} />}
    </TrayPanel>
  )
}

/* ============================ Suspendidas ============================ */
export type SuspendedFilter = 'all' | 'sale' | 'quote'
export interface SuspendidasViewProps extends TrayProps<SuspendedFilter> {
  onRestore: (id: string) => void
  onDelete: (id: string) => void
  onOpenQuote: (id: string) => void
}
const SUSPENDED_FILTERS: Array<SegmentedItem<SuspendedFilter>> = [{ key: 'all', label: 'Todas' }, { key: 'sale', label: 'Ventas' }, { key: 'quote', label: 'Cotizaciones' }]

export function SuspendidasView(p: SuspendidasViewProps) {
  const current = p.records.find((r) => r.id === p.selectedId)
  return (
    <>
      <PageHeader title="Suspendidas" description="Retoma una venta en pausa o abre una cotización en borrador."
        actions={<Button variant="primary" size="lg" onClick={p.onGoVenta}>Ir a Venta</Button>} />
      <TrayLayout side={<Preview record={current} headIcon={Eye} emptyText="Elige una operación en pausa."
        actions={current && (current.kind === 'quote'
          ? <PreviewActions end><Button variant="primary" size="lg" icon={ArrowUpRight} onClick={() => p.onOpenQuote(current.id)}>Abrir cotización</Button></PreviewActions>
          : <PreviewActions><Button size="lg" iconOnly variant="danger" icon={Trash2} aria-label="Eliminar venta suspendida" onClick={() => p.onDelete(current.id)} />
              <Button variant="primary" size="lg" icon={RotateCcw} onClick={() => p.onRestore(current.id)}>Restaurar venta</Button></PreviewActions>)} />}>
        <TrayPanel title="Operaciones en pausa" icon={PauseCircle} count={p.count ?? plural(p.records.length, 'resultado')}
          search={{ value: p.search, onChange: p.onSearch, placeholder: 'Cliente, número o canal' }}
          filters={<><Segmented label="Tipo de operación" items={SUSPENDED_FILTERS} value={p.filter} onChange={p.onFilter} />{p.extraFilters}</>}>
          {p.notice}
          <OperationList {...p} emptyTitle="Sin operaciones en pausa" emptyText="Las ventas que suspendas en Venta aparecen aquí." />
        </TrayPanel>
      </TrayLayout>
    </>
  )
}

/* ============================ Borradores ============================ */
export type DraftFilter = 'all' | 'valid' | 'expired'
export interface BorradoresViewProps extends TrayProps<DraftFilter> {
  onRetake: (id: string) => void
  onDelete: (id: string) => void
}
const DRAFT_FILTERS: Array<SegmentedItem<DraftFilter>> = [{ key: 'all', label: 'Todos' }, { key: 'valid', label: 'Vigentes' }, { key: 'expired', label: 'Vencidos' }]

export function BorradoresView(p: BorradoresViewProps) {
  const current = p.records.find((r) => r.id === p.selectedId)
  return (
    <>
      <PageHeader title="Borradores" description="Consulta tus operaciones guardadas y retómalas en Venta."
        actions={<Button variant="primary" size="lg" onClick={p.onGoVenta}>Ir a Venta</Button>} />
      <TrayLayout side={<Preview record={current} headIcon={FilePenLine} emptyText="Elige un borrador."
        actions={current && <PreviewActions>
          <Button size="lg" iconOnly variant="danger" icon={Trash2} aria-label="Eliminar borrador" disabled={p.busy} onClick={() => p.onDelete(current.id)} />
          <Button variant="primary" size="lg" icon={ShoppingCart} disabled={p.busy || current.actionDisabled} onClick={() => p.onRetake(current.id)}>Retomar borrador</Button>
        </PreviewActions>} />}>
        <TrayPanel title="Guardados" icon={FilePenLine} count={p.count ?? plural(p.records.length, 'borrador', 'borradores')}
          search={{ value: p.search, onChange: p.onSearch, placeholder: 'Título, cliente o SKU' }}
          filters={<><Segmented label="Estado del borrador" items={DRAFT_FILTERS} value={p.filter} onChange={p.onFilter} />{p.extraFilters}</>}>
          {p.notice}
          <OperationList {...p} emptyTitle="Sin borradores" emptyText="Guarda un borrador desde Venta con Mayús + clic en Suspender." />
        </TrayPanel>
      </TrayLayout>
    </>
  )
}

function OperationList({ records, selectedId, onSelect, emptyTitle, emptyText, emptyState }: { records: OperationRecord[]; selectedId?: string; onSelect: (id: string) => void; emptyTitle: string; emptyText: string; emptyState?: ReactNode }) {
  if (!records.length) return emptyState ?? <EmptyState icon={FileText} title={emptyTitle} description={emptyText} />
  return (
    <RecordList label="Operaciones">
      {records.map((r) => (
        <RecordRow key={r.id} icon={ICON[r.kind]} tone={r.kind === 'vtd' ? 'green' : 'blue'} title={r.title} subtitle={r.subtitle} value={r.hideAmount ? undefined : money(r.amount)}
          meta={r.status ? <span title={r.status.title}><Badge dot compact tone={r.status.tone}>{r.status.label}</Badge></span> : r.countLabel && <small>{r.countLabel}</small>}
          selected={r.id === selectedId} onSelect={() => onSelect(r.id)} />
      ))}
    </RecordList>
  )
}

