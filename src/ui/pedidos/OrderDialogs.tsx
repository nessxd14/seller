import { useRef, useState } from 'react'
import {
  ArrowRight, Check, Clock3, Coins, FileText, FolderOpen, Image, Inbox, List, MessageSquare, Paperclip, Plus, Printer, Save, Trash2, TriangleAlert, Upload, FilePenLine, X,
} from 'lucide-react'
import { Dialog } from '../primitives/Dialog'
import { Button } from '../primitives/Button'
import { Badge, DataPair, EmptyState } from '../primitives/Display'
import { Control, GroupedSelect, Segmented, SelectField, TextInput } from '../primitives/Inputs'
import { money, plural } from '../format'
import { FormPair } from '../shared/Forms'
import { StatusTiles } from '../shared/Tray'
import { ChannelBadge } from './PedidosView'
import { DOCUMENT_TYPES, type OnlineOrder, type OrderDocument, type OrderRecord } from './types'
import s from './Pedidos.module.css'

/* ============================ Detalle completo ============================ */
export type DetailTab = 'items' | 'timeline' | 'payments' | 'documents'
export interface OrderDetailDialogProps {
  order?: OrderRecord
  onClose: () => void
  tab: DetailTab
  onTab: (t: DetailTab) => void
  onPrint: () => void
  onComment: () => void
  onAttach: () => void
  onEdit: () => void
  onReviewIssue: (issue: string) => void
}
const ISSUE_TEXT: Record<string, string> = {
  'Sustitución': '2 cajas de marcador azul se sustituyeron por marcador negro.',
  'Sin cubrir': '30 unidades de cartulina blanca quedaron sin cubrir.',
}

export function OrderDetailDialog(p: OrderDetailDialogProps) {
  const o = p.order
  const balance = o && o.total != null && o.status !== 'Cancelado' ? Math.max(0, o.total - o.paid) : null
  return (
    <Dialog open={Boolean(o)} onClose={p.onClose} xl title={o?.customer ?? ''} subtitle={o?.id}
      headerActions={<>
        <Button icon={Printer} onClick={p.onPrint}>Imprimir</Button>
        <Button icon={MessageSquare} onClick={p.onComment}>Comentar</Button>
        <Button variant="soft" icon={Paperclip} onClick={p.onAttach}>Adjuntar</Button>
        <Button icon={FilePenLine} onClick={p.onEdit}>Editar</Button>
      </>}>
      {o && <>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}><ChannelBadge channel={o.channel} /><Badge>{o.condition}</Badge>{o.version && <Badge>Versión {o.version}</Badge>}</div>
        {(o.quote || o.subject) && <div className={s.detailMeta}>{o.quote && <span>Cotización de origen · {o.quote}</span>}{o.subject && <span>Asunto · {o.subject}</span>}</div>}
        {o.request && (
          <section className={s.request} aria-label="Datos de la solicitud"><h4>Datos de la solicitud</h4>
            <StatusTiles tiles={[{ label: 'Unidad solicitante', value: o.request.unit ?? '—' }, { label: 'Responsable de la solicitud', value: o.request.responsible ?? '—' }, ...(o.request.nit ? [{ label: 'NIT', value: o.request.nit }] : [])]} /></section>
        )}
        <StatusTiles columns={4} tiles={[
          { label: 'Comercial', value: o.status === 'Cancelado' ? 'Cerrado' : 'Abierto' },
          { label: 'Surtido', value: `${o.picked[0]} de ${o.picked[1]} líneas`, progress: o.picked[1] ? o.picked[0] / o.picked[1] : 0 },
          { label: 'Cobro', value: o.payment.label, progress: o.total ? o.paid / o.total : undefined, tone: 'green' },
          { label: 'Devolución', value: 'Ninguna' },
        ]} />
        <Segmented label="Detalle del pedido" value={p.tab} onChange={p.onTab} items={[
          { key: 'items', label: 'Ítems', icon: List }, { key: 'timeline', label: 'Línea de tiempo', icon: Clock3 },
          { key: 'payments', label: 'Pagos', icon: Coins }, { key: 'documents', label: 'Documentos', icon: Paperclip, count: o.documents.length },
        ]} />
        <div className={s.detail}>
          <div style={{ display: 'grid', gap: 8 }}>
            {p.tab === 'items' && <>
              {o.issues.map((i) => <p key={i} className={s.issue}><TriangleAlert aria-hidden /><strong>{i}</strong> · {ISSUE_TEXT[i] ?? 'Revisa la línea afectada.'}<ArrowRight aria-hidden /><button type="button" onClick={() => p.onReviewIssue(i)}>Revisar</button></p>)}
              <h4>Ítems del pedido</h4>
              <ul className={s.items}>{o.lines.map((l) => <li key={l.key}><span><strong>{l.name}</strong><small>{l.detail}</small></span><strong className="sx-num">{money(l.amount)}</strong></li>)}</ul>
            </>}
            {p.tab === 'timeline' && <ul className={s.activity}>{o.activity.map((a) => <li key={a.text}>{a.text}<small>{a.at}</small></li>)}</ul>}
            {p.tab === 'payments' && (o.payments.length
              ? <ul className={s.items}>{o.payments.map((x) => <li key={x.key}><span><strong>{x.method}</strong><small>{x.at}</small></span><strong className="sx-num">{money(x.amount)}</strong></li>)}</ul>
              : <EmptyState icon={Coins} title="Sin pagos registrados" />)}
            {p.tab === 'documents' && <DocumentList docs={o.documents} />}
          </div>
          {o.total != null && (
            <div className={s.money}>
              <div><small>Saldo pendiente</small><strong className="sx-num">{balance == null ? '—' : money(balance)}</strong></div>
              <div><span><small>Total del pedido</small><strong className="sx-num">{money(o.total)}</strong></span><span><small>Pagado</small><strong className="sx-num">{money(o.paid)}</strong></span></div>
            </div>
          )}
        </div>
      </>}
    </Dialog>
  )
}

function DocumentList({ docs }: { docs: OrderDocument[] }) {
  if (!docs.length) return <EmptyState icon={Paperclip} title="Sin documentos" description="Adjunta la orden de compra, el acta o la factura." />
  const groups = DOCUMENT_TYPES.map((g) => ({ ...g, docs: docs.filter((d) => g.types.some((t) => t === d.type || t.startsWith(d.type))) })).filter((g) => g.docs.length)
  return <div className={s.docs}>{groups.map((g) => (
    <section key={g.group} className={s.category}><h4>{g.group}</h4>
      {g.docs.map((d) => <div key={d.key} className={s.doc}>{d.isImage ? <Image aria-hidden /> : <FileText aria-hidden />}<span><strong>{d.type}</strong><small>{d.name} · {d.size}{d.reference ? ` · ${d.reference}` : ''}</small></span></div>)}
    </section>
  ))}</div>
}

/* ============================ Documentos ============================ */
export interface PendingFile { key: string; name: string; size: string }
export interface StagedDocument { key: string; type: string; reference: string; files: PendingFile[] }
export interface OrderDocumentsDialogProps {
  order?: OrderRecord
  onClose: () => void
  /** Guarda todo lo preparado: proceso de compra + documentos. */
  onSave: (process: string, docs: StagedDocument[]) => void
  /** Valida y describe archivos elegidos (tamaño, tipo). Devuelve error o los archivos. */
  readFiles: (files: File[]) => { error?: string; files: PendingFile[] }
  sampleFile: () => PendingFile
}
export function OrderDocumentsDialog(p: OrderDocumentsDialogProps) {
  return p.order ? <DocumentsForm key={p.order.id} {...p} order={p.order} /> : null
}
function DocumentsForm(p: OrderDocumentsDialogProps & { order: OrderRecord }) {
  const [tab, setTab] = useState<'attach' | 'saved'>('attach')
  const [process, setProcess] = useState(p.order.process ?? '')
  const [type, setType] = useState('')
  const [reference, setReference] = useState('')
  const [files, setFiles] = useState<PendingFile[]>([])
  const [queue, setQueue] = useState<StagedDocument[]>([])
  const [error, setError] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  const add = (picked: PendingFile[]) => { setFiles([...files, ...picked]); setError(undefined) }
  const stage = (): StagedDocument[] | undefined => {
    if (!files.length) return queue
    if (!type) { setError('Elige el tipo de documento.'); return undefined }
    const next = [...queue, { key: crypto.randomUUID(), type, reference, files }]
    setQueue(next); setFiles([]); setType(''); setReference('')
    return next
  }
  const pendingCount = queue.length + (files.length ? 1 : 0)
  return (
    <Dialog open onClose={p.onClose} wide title="Documentos del pedido" subtitle={`${p.order.id} · ${p.order.customer}`} icon={FolderOpen} tone="blue" error={error}
      onSubmit={() => { const all = stage(); if (all && all.length) p.onSave(process, all) }}
      footerStart={<span className={s.hint}>{files.length ? plural(files.length, 'archivo') + ' en este documento' : 'Selecciona los archivos del pedido'}</span>}
      footer={<>
        <Button size="lg" icon={X} onClick={p.onClose}>Cerrar</Button>
        <Button size="lg" icon={Plus} disabled={!files.length} onClick={() => stage()}>Añadir otro documento</Button>
        <Button size="lg" type="submit" variant="primary" icon={Save} disabled={!pendingCount}>Guardar todo</Button>
      </>}>
      <Segmented label="Documentos" value={tab} onChange={setTab} items={[{ key: 'attach', label: 'Adjuntar documentos', icon: Paperclip }, { key: 'saved', label: 'Documentos cargados', icon: FolderOpen, count: p.order.documents.length }]} />
      {tab === 'saved' ? <DocumentList docs={p.order.documents} /> : (
        <div className={s.docsGrid}>
          <div style={{ display: 'grid', gap: 10 }}>
            <Control label="Título del proceso de compra" large><TextInput value={process} onChange={(e) => setProcess(e.target.value)} /></Control>
            <FormPair>
              <Control label="Tipo de documento" large>
                <GroupedSelect value={type} placeholder="Seleccionar tipo de documento" onChange={(e) => { setType(e.target.value); setError(undefined) }}
                  groups={DOCUMENT_TYPES.map((g) => ({ label: g.group, options: g.types }))} />
              </Control>
              <Control label="Nombre o referencia (opcional)" large><TextInput value={reference} placeholder="Ej. OC 145/2026" onChange={(e) => setReference(e.target.value)} /></Control>
            </FormPair>
            <p className={s.hint}>Elige las fotos o el PDF que pertenezcan al mismo documento.</p>
            <div className={s.drop}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const r = p.readFiles([...e.dataTransfer.files]); if (r.error) setError(r.error); else add(r.files) }}>
              <span className={s.dropIcon}><Upload aria-hidden /></span>
              <strong>Arrastra tus archivos aquí</strong><small>PDF, imágenes o fotos · Hasta 10 MB por archivo guardado</small>
              <div>
                <Button icon={FolderOpen} onClick={() => input.current?.click()}>Seleccionar archivos</Button>
                <Button icon={FileText} onClick={() => add([p.sampleFile()])}>Usar ejemplo</Button>
              </div>
              <input ref={input} type="file" multiple accept="application/pdf,image/*" hidden
                onChange={(e) => { const r = p.readFiles([...(e.target.files ?? [])]); if (r.error) setError(r.error); else add(r.files); e.target.value = '' }} />
            </div>
            {files.map((f) => <div key={f.key} className={s.file}><FileText aria-hidden width={15} /><span>{f.name}<small>{f.size}</small></span><Button size="sm" iconOnly variant="danger" icon={Trash2} aria-label={`Quitar ${f.name}`} onClick={() => setFiles(files.filter((x) => x.key !== f.key))} /></div>)}
          </div>
          <section className={s.queue} aria-label="Por guardar">
            <header><span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Inbox aria-hidden width={16} />Por guardar</span><Badge tone="violet">{plural(queue.length, 'documento')}</Badge></header>
            {queue.length ? queue.map((d) => (
              <div key={d.key} className={s.file}><FileText aria-hidden width={15} /><span><strong>{d.type}</strong><small>{plural(d.files.length, 'archivo')}{d.reference ? ' · ' + d.reference : ''}</small></span>
                <Button size="sm" iconOnly variant="danger" icon={Trash2} aria-label={`Quitar ${d.type}`} onClick={() => setQueue(queue.filter((x) => x.key !== d.key))} /></div>
            )) : <div className={s.queueEmpty}><FileText aria-hidden width={18} /><strong>La bandeja está vacía</strong><span>Los archivos que agregues aparecerán aquí.</span></div>}
          </section>
        </div>
      )}
    </Dialog>
  )
}

/* ============================ Acciones ============================ */
export type OrderActionKind = 'advance' | 'edit' | 'resolve' | 'verify'
export interface OrderActionDialogProps {
  kind?: OrderActionKind
  order?: OrderRecord
  online?: OnlineOrder
  issue?: string
  onClose: () => void
  onConfirm: (values: Record<string, string>) => void
}
const TITLES: Record<OrderActionKind, [string, typeof Coins, string]> = {
  advance: ['Registrar anticipo', Coins, 'Confirmar anticipo'],
  edit: ['Editar pedido', FilePenLine, 'Guardar cambios'],
  resolve: ['Revisar aviso de almacén', TriangleAlert, 'Guardar decisión'],
  verify: ['Verificar pago', Coins, 'Confirmar pago'],
}
export function OrderActionDialog(p: OrderActionDialogProps) {
  return p.kind ? <ActionForm key={p.kind + (p.order?.id ?? p.online?.id)} {...p} kind={p.kind} /> : null
}
function ActionForm(p: OrderActionDialogProps & { kind: OrderActionKind }) {
  const [title, icon, confirm] = TITLES[p.kind]
  const o = p.order
  const balance = o && o.total != null ? Math.max(0, o.total - o.paid) : 0
  const choices = p.issue === 'Sustitución' ? ['Mantener precio', 'Ponerle precio propio', 'Rechazar sustituto'] : ['Cobrar solo lo entregado', 'Mandar a compra', 'Reemplazar con otro producto']
  const [v, setV] = useState<Record<string, string>>({
    method: 'Efectivo', destination: 'En el cajón del turno', reason: choices[0],
    subject: o?.subject ?? '', unit: o?.request?.unit ?? '', responsible: o?.request?.responsible ?? '',
  })
  const [error, setError] = useState<string>()
  const set = (k: string, value: string) => { setV({ ...v, [k]: value }); setError(undefined) }
  const submit = () => {
    if (p.kind === 'advance') {
      const cents = Math.round(Number(v.amount || 0) * 100)
      if (cents <= 0) return setError('Ingresa el monto.')
      if (cents > balance) return setError('El monto supera el saldo pendiente.')
    }
    if (p.kind === 'verify' && v.checked !== 'yes') return setError('Confirma que revisaste el comprobante.')
    if (p.kind === 'edit' && o?.channel === 'Institucional' && (!v.unit.trim() || !v.responsible.trim())) return setError('Completa la unidad y el responsable de la solicitud.')
    p.onConfirm(v)
  }
  const ref = o ? `${o.id} · ${o.customer}` : p.online ? `${p.online.id} · ${p.online.customer}` : ''
  return (
    <Dialog open onClose={p.onClose} title={title} subtitle={ref} icon={icon} onSubmit={submit} error={error}
      footer={<><Button size="lg" icon={X} onClick={p.onClose}>Cancelar</Button><Button size="lg" type="submit" variant="primary" icon={Check}>{confirm}</Button></>}>
      {p.kind === 'advance' && <>
        <p className={s.hint}>Saldo pendiente · <strong className="sx-num">{money(balance)}</strong></p>
        <Control label="Monto (Bs)" large><TextInput type="number" inputMode="decimal" min="0.01" step="0.01" value={v.amount ?? ''} onChange={(e) => set('amount', e.target.value)} data-autofocus /></Control>
        <Control label="Método de pago" large><SelectField options={['Efectivo', 'QR', 'Depósito', 'Transferencia', 'SIGEP', 'Cheque'].map((x) => ({ value: x, label: x }))} value={v.method} onChange={(e) => set('method', e.target.value)} /></Control>
        <Control label="Destino del dinero" large><SelectField options={['En el cajón del turno', 'Fuera del arqueo'].map((x) => ({ value: x, label: x }))} value={v.destination} onChange={(e) => set('destination', e.target.value)} /></Control>
      </>}
      {p.kind === 'edit' && <>
        <Control label="Asunto del pedido" large><TextInput value={v.subject} maxLength={160} onChange={(e) => set('subject', e.target.value)} /></Control>
        <section className={s.request}><h4>Datos de la solicitud</h4>
          <FormPair>
            <Control label="Unidad solicitante" large><TextInput value={v.unit} onChange={(e) => set('unit', e.target.value)} /></Control>
            <Control label="Responsable de la solicitud" large><TextInput value={v.responsible} onChange={(e) => set('responsible', e.target.value)} /></Control>
          </FormPair>
        </section>
      </>}
      {p.kind === 'resolve' && <Control label={p.issue ?? 'Decisión'} large><SelectField options={choices.map((x) => ({ value: x, label: x }))} value={v.reason} onChange={(e) => set('reason', e.target.value)} /></Control>}
      {p.kind === 'verify' && p.online?.proof && <>
        <div className={s.proofBox}><Image aria-hidden />Comprobante QR simulado</div>
        <dl className={s.docs} style={{ gridTemplateColumns: '1fr 1fr' }}>
          {[['Monto del pedido', money(p.online.total)], ['Monto recibido', money(p.online.proof.total)], ['Hora', p.online.proof.time], ['Medio de pago', p.online.proof.bank]].map(([k, val]) => <div key={k} className={s.doc}><DataPair label={k} value={val} /></div>)}
        </dl>
        <FormPair>
          <Control label="NIT / CI (opcional)" large><TextInput inputMode="numeric" value={v.taxId ?? ''} onChange={(e) => set('taxId', e.target.value)} /></Control>
          <Control label="Razón social (opcional)" large><TextInput value={v.legalName ?? ''} onChange={(e) => set('legalName', e.target.value)} /></Control>
        </FormPair>
        <label className={s.check}><input type="checkbox" checked={v.checked === 'yes'} onChange={(e) => set('checked', e.target.checked ? 'yes' : '')} />Revisé los datos del comprobante</label>
      </>}
    </Dialog>
  )
}

