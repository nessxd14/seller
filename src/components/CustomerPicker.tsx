import { Check, CircleUserRound, Search, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { customerService } from '../infrastructure/services'
import { featureFlags } from '../config/featureFlags'
import type { CustomerRecord } from '../application/shared/models'
import { usePos } from '../context/PosContext'
import { requiereConfirmacion } from '../domain/customers/duplicateWarning'
import type { ClienteSimilar } from '../infrastructure/supabase/CustomerSimilarity.supabase'
import { DuplicateCustomerPanel } from './DuplicateCustomerPanel'
import { Modal } from './Modal'
import d from './sale/KitDialogs.module.css'
import k from './CustomerPicker.module.css'

const emptyForm = { name: '', businessName: '', document: '', phone: '', email: '' }

/**
 * TAREA 4 — inline (not modal) customer picker for the cart. Search-first: most sales
 * are to an existing customer, so the search box is the very first thing shown, not a
 * blank "new customer" form. Mirrors DraftOrderEditor's 250ms product-search debounce
 * convention for the customer query.
 */
// Channel display-name lookup — mirrors CartPanel.tsx's existing channelNames constant
// exactly (kept as a local duplicate rather than importing it, since CartPanel imports
// this component, not the other way around — see report for why this wasn't hoisted).
const channelNames = { retail: 'Retail', mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }
// Brief's exact announcement copy pattern: "Canal cambiado a Mayoreo (cliente mayorista)" —
// the parenthetical names the CUSTOMER TYPE, not the channel again.
const customerTypeLabel = (channel: 'retail' | 'mayoreo' | 'institucional' | 'corporativo') =>
  ({ retail: 'cliente minorista', mayoreo: 'cliente mayorista', institucional: 'cliente institución / gobierno', corporativo: 'cliente corporativo' })[channel]

export function CustomerPicker({ channel, notify }: { channel: 'retail' | 'mayoreo' | 'institucional' | 'corporativo'; notify?: (message: string) => void }) {
  const { customer, selectCustomer, setChannel } = usePos()
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CustomerRecord[]>([])
  const [searching, setSearching] = useState(false)
  const [creating, setCreating] = useState<{ id?: string } & typeof emptyForm | null>(null)
  const [editingBase, setEditingBase] = useState<CustomerRecord | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [duplicadoDoc, setDuplicadoDoc] = useState<CustomerRecord | null>(null)
  const [candidatosSimilares, setCandidatosSimilares] = useState<ClienteSimilar[]>([])
  const rootRef = useRef<HTMLDivElement>(null)

  const closeAll = () => { setExpanded(false); setCreating(null); setEditingBase(null); setQuery(''); setError(''); setDuplicadoDoc(null); setCandidatosSimilares([]) }


  useEffect(() => {
    if (!expanded || creating) return
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mirrors DraftOrderEditor's debounced search: the loading flag must flip the instant the query changes, before the debounce timer resolves
    setSearching(true)
    const handle = setTimeout(() => {
      void customerService.list({ query, page: { page: 1, pageSize: 10 } }).then((list) => { if (!cancelled) { setResults(list); setSearching(false) } })
    }, 280)
    return () => { cancelled = true; clearTimeout(handle) }
  }, [expanded, creating, query])

  // TAREA B — "channel follows the customer": picking a customer auto-sets the active
  // channel to their usualChannel (a smart default, not a lock — the seller can still
  // change it manually afterward). Guarded so we don't re-announce/re-trigger when the
  // customer's channel already matches what's active.
  const pick = (record: CustomerRecord) => {
    selectCustomer({ id: record.id, name: record.name, documento: record.document || undefined })
    if (record.usualChannel !== channel) {
      setChannel(record.usualChannel)
      notify?.(`Canal cambiado a ${channelNames[record.usualChannel]} (${customerTypeLabel(record.usualChannel)})`)
    }
    closeAll()
  }
  // "Cliente de mostrador" is the normal baseline, not a surprising change — reset the
  // channel back to retail silently (no announcement), same non-duplicate-trigger guard.
  const pickCounter = () => {
    selectCustomer(null)
    if (channel !== 'retail') setChannel('retail')
    closeAll()
  }

  const startNew = () => { setEditingBase(null); setCreating({ ...emptyForm }) }
  const startEdit = () => {
    if (!customer?.id) { startNew(); return }
    void customerService.list({ query: customer.name, page: { page: 1, pageSize: 10 } }).then((list) => {
      const existing = list.find((c) => c.id === customer.id)
      setEditingBase(existing ?? null)
      setCreating(existing
        ? { id: existing.id, name: existing.name, businessName: existing.businessName ?? '', document: existing.document, phone: existing.phone, email: existing.email }
        : { id: customer.id, name: customer.name, businessName: '', document: customer.documento ?? '', phone: '', email: '' })
    })
  }

  // Brief T2 Tarea 1: `!creating.id` es la señal correcta de "es alta nueva" — no el
  // formato del id (ver comentario de más abajo sobre el sentinel vacío/UUID). startNew()
  // nunca setea id; startEdit() siempre lo setea (del registro existente o de customer.id),
  // incluso en el caso borde donde editingBase queda null porque la búsqueda no lo encontró.
  const isNewCustomer = !creating?.id
  const formType: CustomerRecord['type'] = editingBase?.type
    ?? ({ retail: 'retail', mayoreo: 'wholesale', institucional: 'institutional', corporativo: 'corporate' } as const)[channel]
  const requiereNit = formType === 'institutional'

  const confirmCreate = async () => {
    if (!creating || !creating.name.trim()) { setError('El nombre es obligatorio'); return }
    if (requiereNit && !creating.document.trim()) { setError('El NIT es obligatorio para una institución.'); return }
    if (isNewCustomer && requiereConfirmacion(candidatosSimilares) && !confirm('Se encontraron clientes parecidos. ¿Crear uno nuevo de todos modos?')) return
    setSaving(true)
    setError('')
    setDuplicadoDoc(null)
    try {
      // Editing an existing customer: merge onto the record we read back, preserving
      // fields this small form doesn't expose (type, address, etc.) instead of
      // clobbering them. A genuinely new customer gets a fresh record with sane
      // defaults — id is the Supabase "not yet persisted" empty-string sentinel
      // (see QuoteRepository.supabase.ts's save-with-empty-id convention) in Supabase
      // mode, or a client-generated id in mock mode (LocalStorageRepository has no
      // server round trip to mint one).
      const record: CustomerRecord = editingBase
        ? { ...editingBase, name: creating.name.trim(), businessName: creating.businessName.trim() || undefined, document: creating.document.trim(), phone: creating.phone.trim(), email: creating.email.trim() }
        : {
            id: creating.id ?? (featureFlags.supabase ? '' : crypto.randomUUID()),
            name: creating.name.trim(),
            type: formType,
            document: creating.document.trim(),
            phone: creating.phone.trim(),
            email: creating.email.trim(),
            address: '',
            usualChannel: channel,
            paymentTerms: 'Contado',
            creditLimitCents: 0,
            pendingBalanceCents: 0,
            businessName: creating.businessName.trim() || undefined,
          }
      const saved = await customerService.save(record)
      selectCustomer({ id: saved.id, name: saved.name, documento: saved.document || undefined })
      closeAll()
    } catch (err) {
      const pgError = err as { code?: string; message?: string }
      if (pgError?.code === '23505' && featureFlags.supabase) {
        const doc = creating.document.trim()
        const matches = await customerService.list({ query: doc, page: { page: 1, pageSize: 5 } })
        const existing = matches.find((c) => c.id !== editingBase?.id && c.document.trim().toUpperCase() === doc.toUpperCase())
        setDuplicadoDoc(existing ?? null)
        setError('Ya existe un cliente con ese documento')
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo guardar el cliente')
      }
    } finally {
      setSaving(false)
    }
  }

  const label = customer ? (customer.name) : 'Cliente de mostrador'
  const sub = customer?.documento ? customer.documento : undefined
  const requiresCustomer = channel !== 'retail' && !customer

  const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
  const tab = creating ? 'new' : 'search'
  return <div ref={rootRef}>
    <button type="button" className={`${k.trigger} ${customer ? '' : k.empty} ${requiresCustomer ? k.required : ''}`} aria-haspopup="dialog" aria-expanded={expanded} onClick={() => setExpanded(true)}>
      <span className={k.icon}>{customer ? <CircleUserRound aria-hidden /> : <UserPlus aria-hidden />}</span>
      <span className={k.text}><small>Cliente{requiresCustomer ? ' · obligatorio' : ''}</small><b>{customer ? `${label}${sub ? ` · ${sub}` : ''}` : requiresCustomer ? 'Selecciona un cliente' : 'Agregar cliente'}</b></span>
    </button>
    {expanded && <Modal title="Cliente de la venta" titleIcon={CircleUserRound} subtitle="Busca por nombre o NIT, o registra uno nuevo" onClose={closeAll} className={d.modal}>
      <div style={{ padding: '0 24px 12px', borderBottom: '1px solid #eef2f8' }}>
        <div role="tablist" aria-label="Cliente" className={d.seg} style={{ padding: 3, borderRadius: 11 }}>
          <button type="button" role="tab" aria-selected={tab === 'search'} aria-pressed={tab === 'search'} style={{ flex: 1, height: 34, fontSize: 13 }} onClick={() => { setCreating(null); setEditingBase(null); setError('') }}>Buscar cliente</button>
          <button type="button" role="tab" aria-selected={tab === 'new'} aria-pressed={tab === 'new'} style={{ flex: 1, height: 34, fontSize: 13 }} onClick={() => { if (!creating) startNew() }}>{creating?.id ? 'Editar cliente' : 'Nuevo cliente'}</button>
        </div>
      </div>
      <div className={d.body} style={{ minHeight: 360 }}>
        {creating ? <>
          <div className={d.two}>
            <label className={d.field} style={{ gridColumn: '1 / -1' }}>Nombre<input value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} autoFocus /></label>
            <label className={d.field} style={{ gridColumn: '1 / -1' }}>Razón social<input placeholder="Como sale en la factura" value={creating.businessName} onChange={(e) => setCreating({ ...creating, businessName: e.target.value })} /></label>
            <label className={d.field}>{requiereNit ? 'NIT *' : 'NIT / Documento'}<input required={requiereNit} aria-required={requiereNit} value={creating.document} onChange={(e) => setCreating({ ...creating, document: e.target.value })} /></label>
            <label className={d.field}>Teléfono<input placeholder="7xx xxxxx" value={creating.phone} onChange={(e) => setCreating({ ...creating, phone: e.target.value })} /></label>
            <label className={d.field} style={{ gridColumn: '1 / -1' }}><span>Email <span className={d.opt}>opcional</span></span><input placeholder="correo@ejemplo.com" value={creating.email} onChange={(e) => setCreating({ ...creating, email: e.target.value })} /></label>
          </div>
          {requiereNit && <p className={`${d.note} ${d.noteBlue}`} style={{ margin: 0 }}>Cliente institucional: el NIT es obligatorio.</p>}
          {isNewCustomer && featureFlags.supabase && (
            <div className="app-shell pos-root seller-shell module-mode" data-seller-legacy=""><DuplicateCustomerPanel nombre={creating.name} documento={creating.document} onCandidatesChange={setCandidatosSimilares} onUseCustomer={(candidate) => { selectCustomer({ id: String(candidate.id), name: candidate.nombre, documento: candidate.documento ?? undefined }); closeAll() }} /></div>
          )}
          {error && <div className={`${d.note} ${d.noteRed}`} role="alert">
            <span>{error}</span>
            {duplicadoDoc && <button type="button" className={d.link} onClick={() => { selectCustomer({ id: duplicadoDoc.id, name: duplicadoDoc.name, documento: duplicadoDoc.document || undefined }); closeAll() }}>Usar a {duplicadoDoc.name}</button>}
          </div>}
        </> : <>
          <label className={d.search}><Search aria-hidden /><input aria-label="Buscar cliente" placeholder="Buscar por nombre o NIT…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus /></label>
          {searching
            ? <p className={d.muted} style={{ fontSize: 12.5 }}>Buscando…</p>
            : results.length
              ? results.map((record) => <button type="button" key={record.id} className={d.result} aria-pressed={record.id === customer?.id} onClick={() => pick(record)}>
                  <span className={`${d.avatar} ${record.id === customer?.id ? d.avatarOn : ''}`}>{initialsOf(record.name)}</span>
                  <span style={{ flex: 1, minWidth: 0 }}><b>{record.name}</b><small>{[record.businessName, record.document ? `NIT ${record.document}` : ''].filter(Boolean).join(' · ') || 'Sin NIT registrado'}</small></span>
                  <span className={d.pill} style={{ background: '#edf4ff', color: '#194cae' }}>{channelNames[record.usualChannel]}</span>
                </button>)
              : <p className={d.muted} style={{ fontSize: 12.5 }}>Sin resultados{query ? ` para "${query}"` : ''}.</p>}
          <button type="button" className={d.dashed} onClick={startNew}>+ {query ? `No está en la lista: registrar «${query}»` : 'Registrar un cliente nuevo'}</button>
          {customer?.id && <button type="button" className={d.link} style={{ alignSelf: 'flex-start' }} onClick={startEdit}>Editar cliente actual</button>}
        </>}
      </div>
      <footer className={d.foot}>
        <button type="button" className={d.btn} onClick={pickCounter}>Cliente de mostrador</button>
        {creating
          ? <button type="button" className={d.primary} disabled={saving} onClick={() => void confirmCreate()}><Check aria-hidden />{saving ? 'Guardando…' : creating.id ? 'Guardar cliente' : 'Registrar y usar'}</button>
          : <button type="button" className={d.primary} onClick={closeAll}><Check aria-hidden />Listo</button>}
      </footer>
    </Modal>}
  </div>
}
