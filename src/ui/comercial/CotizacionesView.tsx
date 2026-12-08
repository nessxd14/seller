import type { ReactNode } from 'react'
import { ArrowUpRight, Check, ChevronLeft, FilePenLine, FileText, Package, Plus, Trash2, TriangleAlert, Users } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, EmptyState, Surface, SurfaceHead, TotalBand } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Control, SearchField, SelectField, TextInput, type Option } from '../primitives/Inputs'
import { money, plural } from '../format'
import { FormPair, FormSection } from '../shared/Forms'
import { KeyValues, RecordList, RecordRow, TrayPanel } from '../shared/Tray'
import type { OperationRecord, QuoteEditorValue, QuoteLine } from './types'
import s from './Comercial.module.css'

/* ============================ Bandeja ============================ */
export type QuoteRecord = Pick<OperationRecord, 'id' | 'title' | 'subtitle' | 'amount' | 'status'> & { warning?: string }

export interface CotizacionesViewProps {
  records: QuoteRecord[]
  search: string
  onSearch: (v: string) => void
  status: string
  onStatus: (v: string) => void
  statusOptions: Option[]
  onOpen: (id: string) => void
  onNew: () => void
  headerExtra?: ReactNode
  /** Reemplaza el conteo de la cabecera (p. ej. mientras carga). */
  count?: string
  extraFilters?: ReactNode
  rowActions?: (record: QuoteRecord) => ReactNode
  rowLabel?: (record: QuoteRecord) => string
  emptyState?: ReactNode
  /** Sin permiso para crear. */
  readOnly?: boolean
}

export function CotizacionesView(p: CotizacionesViewProps) {
  return (
    <>
      {p.headerExtra && <div className={s.editorHead} style={{ justifyContent: 'end', marginBottom: 6 }}>{p.headerExtra}</div>}
      <PageHeader title="Cotizaciones" description="Prepara una cotización y pásala a Pedido con sus datos de solicitud."
        actions={!p.readOnly && <Button variant="primary" size="lg" icon={Plus} onClick={p.onNew}>Nueva cotización</Button>} />
      <TrayPanel title="Bandeja" icon={FileText} count={p.count ?? plural(p.records.length, 'cotización', 'cotizaciones')}
        search={{ value: p.search, onChange: p.onSearch, placeholder: 'Número, cliente, asunto o unidad solicitante' }}
        filters={<><span style={{ flex: 1 }} /><SelectField autoWidth aria-label="Estado" options={p.statusOptions} value={p.status} onChange={(e) => p.onStatus(e.target.value)} />{p.extraFilters}</>}>
        {p.records.length
          ? <RecordList label="Cotizaciones">{p.records.map((r) => (
              <RecordRow key={r.id} icon={FileText} title={r.title} subtitle={r.subtitle} value={money(r.amount)} label={p.rowLabel?.(r)} actions={p.rowActions?.(r)}
                meta={<>{r.warning && <Badge compact tone="amber" icon={TriangleAlert}>{r.warning}</Badge>}{r.status && <Badge dot compact tone={r.status.tone}>{r.status.label}</Badge>}</>} onSelect={() => p.onOpen(r.id)} />))}</RecordList>
          : p.emptyState ?? <EmptyState icon={FileText} title="Sin cotizaciones" description="Crea la primera con «Nueva cotización»." />}
      </TrayPanel>
    </>
  )
}

/* ============================ Editor ============================ */
export interface QuoteEditorProps {
  value: QuoteEditorValue
  onChange: (patch: Partial<QuoteEditorValue>) => void
  /** Solo lectura (convertida o emitida). */
  readOnly?: boolean
  channelOptions: Option[]
  clientSearch: string
  onClientSearch: (v: string) => void
  clientResults: Array<{ id: string; name: string; detail: string }>
  onPickClient: (id: string) => void
  onClearClient: () => void
  onNewClient: () => void
  productSearch: string
  onProductSearch: (v: string) => void
  productResults: Array<{ id: string; name: string; detail: string; price: number }>
  onAddProduct: (id: string) => void
  onLineQuantity: (key: string, qty: number) => void
  onRemoveLine: (key: string) => void
  onBack: () => void
  onSaveDraft: () => void
  onIssue: () => void
  /** Convertida: muestra «Ver pedido». */
  onViewOrder?: () => void
  headerExtra?: ReactNode
  error?: string
}

const lineTotal = (l: QuoteLine) => l.price * l.quantity

export function QuoteEditorView(p: QuoteEditorProps) {
  const v = p.value
  const total = v.lines.reduce((a, l) => a + lineTotal(l), 0)
  const set = (patch: Partial<QuoteEditorValue>) => p.onChange(patch)
  return (
    <>
      {p.headerExtra && <div className={s.editorHead} style={{ justifyContent: 'end', marginBottom: 6 }}>{p.headerExtra}</div>}
      <Button className={s.back} icon={ChevronLeft} onClick={p.onBack}>Cotizaciones</Button>
      <div className={s.editorHead}>
        <h1>{v.number ?? 'Nueva cotización'}</h1>
        <Badge dot tone={v.status.tone}>{v.status.label}</Badge>
      </div>
      <div className={s.editor}>
        <div className={s.stack}>
          <Surface aria-labelledby="sx-quote-client">
            <SurfaceHead titleId="sx-quote-client" icon={Users} title="Cliente y solicitud" />
            <div className={s.body}>
              {v.client ? (
                <div className={s.clientCard}>
                  <strong>{v.client.name}</strong><small>{v.client.detail}</small>
                  {!p.readOnly && <Button size="sm" variant="ghost" onClick={p.onClearClient}>Cambiar cliente</Button>}
                </div>
              ) : (
                <>
                  <div className={s.clientSearch}>
                    <SearchField compact value={p.clientSearch} onChange={(e) => p.onClientSearch(e.target.value)} placeholder="Nombre o número de documento" aria-label="Buscar cliente" />
                    <Button size="lg" icon={Plus} onClick={p.onNewClient}>Nuevo cliente</Button>
                  </div>
                  {p.clientResults.length > 0 && (
                    <div className={s.results} role="listbox" aria-label="Clientes encontrados">
                      {p.clientResults.map((c) => <button key={c.id} type="button" role="option" aria-selected={false} className={s.result} onClick={() => p.onPickClient(c.id)}><strong>{c.name}</strong><small>{c.detail}</small></button>)}
                    </div>
                  )}
                </>
              )}
              {v.client && (
                <FormSection title="Datos de la solicitud" icon={FileText} tone="violet">
                  <FormPair>
                    <Control label="Unidad solicitante"><TextInput value={v.unit} disabled={p.readOnly} onChange={(e) => set({ unit: e.target.value })} /></Control>
                    <Control label="Responsable de la solicitud"><TextInput value={v.responsible} disabled={p.readOnly} onChange={(e) => set({ responsible: e.target.value })} /></Control>
                  </FormPair>
                </FormSection>
              )}
              <FormPair columns={4}>
                <Control label="Asunto"><TextInput value={v.subject} placeholder="Asunto de la cotización" disabled={p.readOnly} onChange={(e) => set({ subject: e.target.value })} /></Control>
                <Control label="Canal de precios"><SelectField options={p.channelOptions} value={v.channel} disabled={p.readOnly} onChange={(e) => set({ channel: e.target.value })} /></Control>
                <Control label="Condición"><SelectField options={[{ value: 'Contado', label: 'Contado' }, { value: 'Crédito', label: 'Crédito' }]} value={v.condition} disabled={p.readOnly} onChange={(e) => set({ condition: e.target.value as 'Contado' | 'Crédito' })} /></Control>
                <Control label="Válida hasta"><TextInput type="date" value={v.validUntil} disabled={p.readOnly} onChange={(e) => set({ validUntil: e.target.value })} /></Control>
              </FormPair>
            </div>
          </Surface>

          <Surface aria-labelledby="sx-quote-products">
            <SurfaceHead titleId="sx-quote-products" icon={Package} title="Productos" />
            <div className={s.body}>
              {!p.readOnly && <>
                <SearchField compact value={p.productSearch} onChange={(e) => p.onProductSearch(e.target.value)} placeholder="Producto, SKU o código" aria-label="Buscar producto" />
                {p.productResults.length > 0 && (
                  <div className={s.results} role="listbox" aria-label="Productos encontrados">
                    {p.productResults.map((r) => <button key={r.id} type="button" role="option" aria-selected={false} className={s.result} onClick={() => p.onAddProduct(r.id)}><span><strong>{r.name}</strong><br /><small>{r.detail}</small></span><strong className="sx-num">{money(r.price)}</strong></button>)}
                  </div>
                )}
              </>}
              {v.lines.length ? v.lines.map((l) => (
                <div key={l.key} className={s.qline}>
                  <span><strong>{l.name}</strong><small>{l.sku}</small></span>
                  {p.readOnly ? <span className="sx-num">{l.quantity} und.</span>
                    : <TextInput type="number" min={1} inputMode="numeric" aria-label={`Cantidad de ${l.name}`} value={l.quantity} onChange={(e) => p.onLineQuantity(l.key, Math.max(1, Number(e.target.value) || 1))} />}
                  <span className="sx-num">{money(l.price)}</span>
                  <span className={s.qlineSub}><small>Subtotal</small><br /><strong className="sx-num">{money(lineTotal(l))}</strong></span>
                  {!p.readOnly ? <Button size="sm" iconOnly variant="danger" icon={Trash2} aria-label={`Quitar ${l.name}`} onClick={() => p.onRemoveLine(l.key)} /> : <span />}
                </div>
              )) : <div className={s.emptyBox}><EmptyState icon={Package} title="Agrega el primer producto" description="Busca por nombre, SKU o código de barras." /></div>}
            </div>
          </Surface>
        </div>

        <Surface className={s.summary} aria-labelledby="sx-quote-summary">
          <SurfaceHead titleId="sx-quote-summary" icon={FileText} title="Resumen" />
          <div className={s.body}>
            <KeyValues rows={[
              ['Cliente', v.client?.name ?? 'Por seleccionar'], ['Unidad solicitante', v.unit || '—'], ['Responsable', v.responsible || '—'],
              ['Válida hasta', v.validUntil || '—'], ['Productos', plural(v.lines.length, 'línea')],
            ]} />
            <TotalBand label="Total de la cotización" value={money(total)} />
            {p.error && <p role="alert" style={{ color: 'var(--sx-red)', fontSize: 12 }}>{p.error}</p>}
            {p.onViewOrder
              ? <Button variant="primary" size="lg" icon={ArrowUpRight} onClick={p.onViewOrder}>Ver pedido</Button>
              : !p.readOnly && <>
                  <Button size="lg" icon={FilePenLine} onClick={p.onSaveDraft}>Guardar borrador</Button>
                  <Button size="lg" variant="primary" icon={Check} onClick={p.onIssue}>Emitir cotización</Button>
                </>}
          </div>
        </Surface>
      </div>
    </>
  )
}
