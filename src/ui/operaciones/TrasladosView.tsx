import { useState, type ReactNode } from 'react'
import { ArrowLeftRight, ArrowRight, ArrowUpRight, Check, ChevronRight, Package, PackageCheck, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, EmptyState, Notice } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Dialog } from '../primitives/Dialog'
import { Control, SearchField, Segmented, SelectField, TextInput, type Option } from '../primitives/Inputs'
import { plural } from '../format'
import { FormPair, TextArea } from '../shared/Forms'
import { PreviewActions, PreviewBody, RecordList, RecordRow, SectionTitle, TrayLayout, TrayPanel } from '../shared/Tray'
import { TRANSFER_STATUS, type TransferRecord } from './types'
import s from './Operaciones.module.css'

export type TransferFilter = 'all' | 'pending' | 'transit' | 'closed'
export interface TrasladosViewProps {
  records: TransferRecord[]
  search: string
  onSearch: (v: string) => void
  filter: TransferFilter
  onFilter: (f: TransferFilter) => void
  selectedId?: string
  onSelect: (id: string) => void
  /** Sin esto no se ofrece «Nueva solicitud». */
  onNew?: () => void
  /** Por despachar → «Registrar salida»; En tránsito → «Confirmar recepción». */
  onAdvance?: (id: string) => void
  onCancel?: (id: string) => void
  /** Reemplaza avanzar/cancelar: el detalle se trabaja en otra ventana. */
  onOpen?: (id: string) => void
  onRefresh?: () => void
  refreshDisabled?: boolean
  searchPlaceholder?: string
  count?: string
  notice?: ReactNode
  emptyState?: ReactNode
}

export function TrasladosView(p: TrasladosViewProps) {
  const r = p.records.find((x) => x.id === p.selectedId)
  return (
    <>
      <PageHeader title="Traslados" description="Solicita mercadería y sigue el despacho y la recepción entre ubicaciones."
        actions={<>
          {p.onRefresh && <Button size="lg" icon={RefreshCw} disabled={p.refreshDisabled} onClick={p.onRefresh}>Actualizar</Button>}
          {p.onNew && <Button variant="primary" size="lg" icon={Plus} onClick={p.onNew}>Nueva solicitud</Button>}
        </>} />
      {p.notice}
      <TrayLayout side={
        <TrayPanel title="Detalle del traslado" icon={ArrowLeftRight} headExtra={r && <Badge dot tone={TRANSFER_STATUS[r.status].tone}>{r.statusLabel ?? TRANSFER_STATUS[r.status].label}</Badge>}>
          {r ? (
            <PreviewBody>
              <div><small>{r.number ?? r.id} · {r.reason}</small><h3>{r.subject}</h3></div>
              <div className={s.route}>
                <div><small>Origen</small><strong>{r.from}</strong></div><ChevronRight aria-hidden /><div><small>Destino</small><strong>{r.to}</strong></div>
              </div>
              {r.note && <Notice>{r.note}</Notice>}
              {r.lines.length > 0 && <SectionTitle note={plural(r.lines.length, 'línea')}>Productos</SectionTitle>}
              <div>{r.lines.map((l) => (
                <div key={l.key} className={s.tline}>
                  <span><strong>{l.name}</strong><small>{l.sku}</small></span>
                  <span><small>Solicitado</small><strong className="sx-num">{l.requestedLabel ?? l.requested}</strong></span>
                  {l.atOrigin === undefined ? <span /> : <span><small>En origen</small><strong className="sx-num">{l.atOrigin}</strong></span>}
                </div>
              ))}</div>
              <SectionTitle>Seguimiento</SectionTitle>
              <ol className={s.timeline}>{r.timeline.map((t) => <li key={t.label}><span>{t.label}</span><small>{t.at}</small></li>)}</ol>
              {r.footnotes?.map((note) => <p key={note}>{note}</p>)}
              {p.onOpen && <PreviewActions end><Button size="lg" variant="primary" icon={ArrowRight} onClick={() => p.onOpen?.(r.id)}>Abrir traslado</Button></PreviewActions>}
              {!p.onOpen && (r.status === 'pending' || r.status === 'transit') && (
                <PreviewActions>
                  {r.status === 'pending' ? <Button size="lg" variant="danger" icon={X} onClick={() => p.onCancel?.(r.id)}>Cancelar solicitud</Button> : <span />}
                  <Button size="lg" variant="primary" icon={r.status === 'pending' ? ArrowUpRight : PackageCheck} onClick={() => p.onAdvance?.(r.id)}>
                    {r.status === 'pending' ? 'Registrar salida' : 'Confirmar recepción'}
                  </Button>
                </PreviewActions>
              )}
            </PreviewBody>
          ) : <EmptyState icon={ArrowLeftRight} title="Elige una solicitud" />}
        </TrayPanel>
      }>
        <TrayPanel title="Solicitudes" icon={ArrowLeftRight} count={p.count ?? plural(p.records.length, 'resultado')}
          search={{ value: p.search, onChange: p.onSearch, placeholder: p.searchPlaceholder ?? 'Número, asunto, ubicación o producto' }}
          filters={<Segmented label="Estado" value={p.filter} onChange={p.onFilter}
            items={[{ key: 'all', label: 'Todos' }, { key: 'pending', label: 'Por despachar' }, { key: 'transit', label: 'En tránsito' }, { key: 'closed', label: 'Cerrados' }]} />}>
          {p.records.length
            ? <RecordList label="Solicitudes de traslado">{p.records.map((x) => (
                <RecordRow key={x.id} icon={ArrowLeftRight} title={x.subject} subtitle={`${x.number ?? x.id} · ${x.from} → ${x.to}`}
                  meta={<><Badge dot compact tone={TRANSFER_STATUS[x.status].tone}>{x.statusLabel ?? TRANSFER_STATUS[x.status].label}</Badge>{x.lines.length > 0 && <small>{plural(x.lines.length, 'línea')}</small>}</>}
                  selected={x.id === p.selectedId} onSelect={() => p.onSelect(x.id)} />))}</RecordList>
            : p.emptyState ?? <EmptyState icon={ArrowLeftRight} title="Sin traslados para este filtro" />}
        </TrayPanel>
      </TrayLayout>
    </>
  )
}

/* ============================ Nueva solicitud ============================ */
export interface TransferDraft { from: string; to: string; reason: string; reference: string; subject: string; note: string; lines: Array<{ key: string; name: string; sku: string; quantity: number; atOrigin: number }> }
export interface TransferRequestDialogProps {
  open: boolean
  onClose: () => void
  locations: Option[]
  reasons: Option[]
  /** Busca productos con el stock del origen elegido. */
  search: (query: string, from: string) => Array<{ key: string; name: string; sku: string; atOrigin: number }>
  onCreate: (draft: TransferDraft) => void
}
export function TransferRequestDialog(p: TransferRequestDialogProps) {
  return p.open ? <TransferRequestForm {...p} /> : null
}
function TransferRequestForm(p: TransferRequestDialogProps) {
  const [d, setD] = useState<TransferDraft>({ from: p.locations[0].value, to: p.locations[1]?.value ?? '', reason: p.reasons[0].value, reference: '', subject: '', note: '', lines: [] })
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string>()
  const set = (patch: Partial<TransferDraft>) => { setD({ ...d, ...patch }); setError(undefined) }
  const results = query.trim() ? p.search(query, d.from) : []
  const submit = () => {
    if (d.from === d.to) return setError('El origen y el destino deben ser distintos.')
    if (!d.subject.trim()) return setError('Escribe el asunto.')
    if (!d.lines.length) return setError('Agrega al menos un producto.')
    p.onCreate(d)
  }
  return (
    <Dialog open onClose={p.onClose} title="Nueva solicitud" subtitle="Traslado entre ubicaciones" icon={ArrowLeftRight} onSubmit={submit} error={error}
      footer={<><Button size="lg" icon={X} onClick={p.onClose}>Cancelar</Button><Button size="lg" type="submit" variant="primary" icon={Check}>Crear solicitud</Button></>}>
      <FormPair>
        <Control label="Origen" large><SelectField options={p.locations} value={d.from} onChange={(e) => set({ from: e.target.value })} /></Control>
        <Control label="Destino" large><SelectField options={p.locations} value={d.to} onChange={(e) => set({ to: e.target.value })} /></Control>
        <Control label="Motivo" large><SelectField options={p.reasons} value={d.reason} onChange={(e) => set({ reason: e.target.value })} /></Control>
        <Control label="Referencia (opcional)" large><TextInput value={d.reference} placeholder="Ej. VTD-0147" onChange={(e) => set({ reference: e.target.value })} /></Control>
      </FormPair>
      <Control label="Asunto" large><TextInput value={d.subject} placeholder="Ej. Reposición para mostrador" data-autofocus onChange={(e) => set({ subject: e.target.value })} /></Control>
      <SearchField compact value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Producto, SKU o código" aria-label="Buscar producto" />
      {results.length > 0 && <div className={s.draftLines}>{results.map((r) => (
        <Button key={r.key} spread onClick={() => { set({ lines: [...d.lines.filter((l) => l.key !== r.key), { ...r, quantity: (d.lines.find((l) => l.key === r.key)?.quantity ?? 0) + 1 }] }); setQuery('') }}
          trailing={<small>{r.atOrigin} en origen</small>}>{r.name}</Button>))}</div>}
      {d.lines.length ? <div className={s.draftLines}>{d.lines.map((l) => (
        <div key={l.key} className={s.draftLine}>
          <span><strong>{l.name}</strong><small>{l.sku} · {l.atOrigin} en origen</small></span>
          <TextInput type="number" min={1} inputMode="numeric" aria-label={`Cantidad de ${l.name}`} value={l.quantity} onChange={(e) => set({ lines: d.lines.map((x) => (x.key === l.key ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x)) })} />
          <Button size="sm" iconOnly variant="danger" icon={Trash2} aria-label={`Quitar ${l.name}`} onClick={() => set({ lines: d.lines.filter((x) => x.key !== l.key) })} />
        </div>
      ))}</div> : <EmptyState icon={Package} title="Agrega productos a la solicitud" />}
      <Control label="Nota (opcional)" large><TextArea value={d.note} placeholder="Indicaciones para la entrega" onChange={(e) => set({ note: e.target.value })} /></Control>
    </Dialog>
  )
}
