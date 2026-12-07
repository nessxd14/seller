import { Building2, Pencil, Phone, Plus, Receipt, Trash2, UserRound, UsersRound } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { CustomerRecord } from '../../application/shared/models'
import { authSessionProvider, customerService } from '../../infrastructure/services'
import { formatMoney, money } from '../../domain/common/money'
import { FeatureShell, FeatureState, FeatureToolbar } from '../shared/FeatureShell'
import { SellerTray, SellerTrayPreview, SellerTrayRow } from '../shared/SellerTray'
import { useTraySelection } from '../shared/useTraySelection'
import { Modal } from '../../components/Modal'
import { SaldoBadge } from '../../components/SaldoBadge'
import { NumberField } from '../../components/NumberField'
import { consultarSaldos, verificarClienteEnHermes, type SaldoClienteLote } from '../../infrastructure/hermes/client'
import { featureFlags } from '../../config/featureFlags'
import { eliminarCliente, puedeEliminarseCliente } from '../../infrastructure/supabase/CustomerAdmin.supabase'
import { decidirEliminacionCliente as decidirEliminacionClientePura, type DeleteClienteDecision as DeleteClienteDecisionPura } from '../../domain/customers/deletionDecision'
import { coincideBusqueda } from '../../domain/customers/textSearch'
import { requiereConfirmacion } from '../../domain/customers/duplicateWarning'
import { customerRepository } from '../../infrastructure/supabase/CustomerRepository.supabase'
import type { ClienteSimilar } from '../../infrastructure/supabase/CustomerSimilarity.supabase'
import { DuplicateCustomerPanel } from '../../components/DuplicateCustomerPanel'

const customerTypeLabel: Record<CustomerRecord['type'], string> = { retail: 'Minorista', wholesale: 'Mayorista', institutional: 'Institución / Gobierno', corporate: 'Corporativo' }

const usualChannelLabel: Record<string, string> = { retail: 'Retail', mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }

// Brief S11 Bloque B4: puede_eliminarse_cliente (lado Cation) -> verificar Hermes ->
// eliminar_cliente. Orden estricto, no se puede saltear — si el puente de Hermes falla o
// no responde, se bloquea igual (decisión de Ness: más seguro no borrar que borrar algo
// que estaba en Hermes). La decisión en sí (domain/customers/deletionDecision.ts) es pura
// y testeable sin red; esto solo orquesta las dos llamadas async y le agrega el estado
// transitorio "loading" que el modal necesita mientras esas llamadas resuelven.
type DeleteClienteDecision = { kind: 'loading' } | DeleteClienteDecisionPura

async function decidirEliminacionCliente(clienteId: number): Promise<DeleteClienteDecision> {
  const local = await puedeEliminarseCliente(clienteId)
  if (!local.existe || !local.puedeBorrarse) return decidirEliminacionClientePura(local, null)
  const hermes = await verificarClienteEnHermes(clienteId)
  return decidirEliminacionClientePura(local, hermes.estado)
}

function DeleteClienteModal({ customerName, decision, onClose, onConfirm }: { customerName: string; decision: DeleteClienteDecision; onClose: () => void; onConfirm: (motivo: string) => void | Promise<void> }) {
  const [motivo, setMotivo] = useState('')
  const [saving, setSaving] = useState(false)
  if (decision.kind === 'loading') return <Modal title="Eliminar cliente" subtitle={customerName} onClose={onClose}><div className="modal-body"><FeatureState type="loading" text="Verificando si se puede eliminar" /></div></Modal>
  if (decision.kind === 'blocked') return <Modal title="No se puede eliminar" subtitle={customerName} onClose={onClose}>
    <div className="modal-body"><p>{decision.reason}</p></div>
    <footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cerrar</button></footer>
  </Modal>
  const valid = motivo.trim().length > 0
  const submit = async () => { setSaving(true); try { await onConfirm(motivo.trim()) } finally { setSaving(false) } }
  return <Modal title="Eliminar cliente" subtitle={customerName} onClose={onClose}>
    <div className="modal-body form-grid">
      <p className="full">Se va a eliminar a {customerName}. No tiene ventas, pedidos, cotizaciones ni movimientos de caja, y no existe en Hermes. Esta acción no se puede deshacer.</p>
      <label className="full">Motivo<textarea rows={3} autoFocus placeholder="Ej. cliente duplicado" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
    </div>
    <footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button><button className="danger-button" disabled={!valid || saving} onClick={() => void submit()}>{saving ? 'Eliminando...' : 'Eliminar cliente'}</button></footer>
  </Modal>
}

type ConsultaSaldos = { mapa: Map<number, SaldoClienteLote> | null } | null

function EstadoCuenta({ customer, saldos }: { customer: CustomerRecord; saldos: ConsultaSaldos }) {
  const saldo = saldos?.mapa?.get(Number(customer.id))
  let etiqueta = 'Al día'
  let tono = 'green'
  if (featureFlags.supabase && (customer.type === 'retail' || !saldo)) {
    etiqueta = customer.type === 'retail' ? 'Seguimiento en Seller' : !saldos ? 'Consultando' : !saldos.mapa ? 'No disponible' : 'Sin cuenta'
    tono = 'neutral'
  } else {
    const monto = featureFlags.supabase ? saldo?.saldoProvisional ?? 0 : customer.pendingBalanceCents ?? 0
    if (monto > 0) { etiqueta = 'Pendiente'; tono = 'amber' }
    if (monto < 0) { etiqueta = 'Saldo a favor'; tono = 'green' }
    if (monto === 0 && saldo && saldo.saldoConfirmado !== saldo.saldoProvisional) { etiqueta = 'En revisión'; tono = 'blue' }
  }
  return <span className="seller-tray-state" data-tone={tono}>{etiqueta}</span>
}

export function CustomersPage({ notify, onVerHistorialPagos }: { notify: (message: string) => void; onVerHistorialPagos?: (customer: CustomerRecord) => void }) {
  const [customers, setCustomers] = useState<CustomerRecord[]>([])
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [editing, setEditing] = useState<CustomerRecord | null>(null)
  // Brief T2 Tarea 1: "nuevo" no se infiere del shape del id (formatos distintos entre
  // Supabase/mock, ver comentario en CustomerPicker.tsx) — cada llamador de setEditing ya
  // sabe si viene de "Nuevo cliente" o de "Editar", así que se pasa explícito.
  const [editingIsNew, setEditingIsNew] = useState(false)
  // Tres estados en una sola variable, para que el tipo obligue a distinguirlos:
  //   null            → todavía no se consultó
  //   { mapa: null }  → se consultó y el puente falló
  //   { mapa: Map }   → datos reales; un id ausente del Map es "sin cuenta en Hermes"
  // Con dos booleanos separados hacía falta un setState sincrónico dentro del
  // efecto (react-hooks/set-state-in-effect) para marcar "cargando".
  const [saldoRevision, setSaldoRevision] = useState(0)
  useEffect(() => { const update = () => setSaldoRevision(n => n+1); window.addEventListener('saldo-cliente-actualizado', update); return () => window.removeEventListener('saldo-cliente-actualizado', update) }, [])
  const [saldos, setSaldos] = useState<ConsultaSaldos>(null)
  const [deleteTarget, setDeleteTarget] = useState<CustomerRecord | null>(null)
  const [deleteDecision, setDeleteDecision] = useState<DeleteClienteDecision>({ kind: 'loading' })
  const load = () => customerService.list().then((rows) => { setCustomers(rows); setStatus('ready') }).catch(() => setStatus('error'))
  useEffect(() => { void load() }, [])
  useEffect(() => {
    if (!featureFlags.supabase || !customers.length) return
    const ids = customers.filter(c => c.type !== 'retail').map((c) => Number(c.id)).filter(Number.isFinite)
    if (!ids.length) return
    let cancelado = false
    void consultarSaldos(ids).then((mapa) => { if (!cancelado) setSaldos({ mapa }) })
    return () => { cancelado = true }
  }, [customers, saldoRevision])
  const filtered = useMemo(() => customers.filter((customer) => (!typeFilter || customer.type === typeFilter) && coincideBusqueda([customer.name, customer.businessName, customer.document, customer.email, customer.phone, customer.city].filter(Boolean).join(' '), query)), [customers, query, typeFilter])
  const seleccion = useTraySelection(filtered)
  const selected = seleccion.active
  const create = () => { setEditingIsNew(true); setEditing({ id: crypto.randomUUID(), name: '', type: 'wholesale', document: '', phone: '', email: '', address: '', usualChannel: 'mayoreo', paymentTerms: 'Contado', creditLimitCents: 0, pendingBalanceCents: 0 }) }
  const save = async (customer: CustomerRecord) => { await customerService.save(customer); setEditing(null); await load(); notify('Cliente guardado') }
  const selectedSaldo = selected ? saldos?.mapa?.get(Number(selected.id)) : undefined
  const openDeleteCheck = async (customer: CustomerRecord) => {
    setDeleteTarget(customer)
    setDeleteDecision({ kind: 'loading' })
    const numId = Number(customer.id)
    if (!Number.isFinite(numId)) { setDeleteDecision({ kind: 'blocked', reason: 'Cliente inválido' }); return }
    setDeleteDecision(await decidirEliminacionCliente(numId))
  }
  const confirmDeleteCustomer = async (motivo: string) => {
    if (!deleteTarget) return
    const actorSession = await authSessionProvider.getSession()
    const actor = actorSession?.user.email ?? actorSession?.user.name ?? 'pos'
    try {
      await eliminarCliente(Number(deleteTarget.id), motivo, actor)
      setDeleteTarget(null)
      seleccion.close()
      await load()
      notify(`Cliente ${deleteTarget.name} eliminado`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo eliminar el cliente')
    }
  }
  const saldoBase = featureFlags.supabase ? selectedSaldo?.saldoConfirmado : selected?.pendingBalanceCents
  const saldoCentavos = saldoBase == null ? undefined : featureFlags.supabase ? Math.round(saldoBase * 100) : saldoBase
  return <FeatureShell className="customers-page" eyebrow="RELACIONES COMERCIALES" title="Clientes"
    subtitle="Consulta sus documentos, datos de contacto y estado de cuenta."
    action={<div className="seller-tray-hero"><button className="primary-button" onClick={create}><Plus /> Nuevo cliente</button></div>}>
    <div className="seller-tray-layout">
      <SellerTray title="Directorio" icon={UsersRound} count={status === 'ready' ? `${filtered.length} ${filtered.length === 1 ? 'cliente' : 'clientes'}` : undefined}
        filters={<FeatureToolbar query={query} onQuery={setQuery} placeholder="Nombre, documento, teléfono o correo">
          <select aria-label="Tipo de cliente" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">Todos los tipos</option>{Object.entries(customerTypeLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          {(query || typeFilter) && <button type="button" className="secondary-button" onClick={() => { setQuery(''); setTypeFilter('') }}>Limpiar filtros</button>}
        </FeatureToolbar>}>
        {status === 'loading' ? <FeatureState type="skeleton" text="Cargando clientes" /> : status === 'error' ? <>
          <FeatureState type="error" text="No se pudieron cargar los clientes" /><button className="secondary-button" onClick={() => { setStatus('loading'); void load() }}>Reintentar</button>
        </> : !filtered.length ? <FeatureState type={customers.length ? 'no-results' : 'empty'} text={customers.length ? 'No encontramos coincidencias' : 'Tu directorio está listo para el primer cliente'} />
          : <ul className="seller-tray-list">{filtered.map((customer) => <SellerTrayRow key={customer.id} title={customer.name}
            icon={customer.type === 'institutional' || customer.type === 'corporate' ? Building2 : UserRound}
            secondary={[customerTypeLabel[customer.type], customer.document && (customer.type === 'institutional' ? `NIT ${customer.document}` : customer.document)].filter(Boolean).join(' · ')}
            selected={selected?.id === customer.id} onSelect={() => seleccion.select(customer)}
            trailing={<EstadoCuenta customer={customer} saldos={saldos} />} />)}</ul>}
      </SellerTray>
      <SellerTrayPreview title="Ficha del cliente" icon={UserRound} mobileOpen={seleccion.mobileOpen} onClose={seleccion.close}
        state={selected && <EstadoCuenta customer={selected} saldos={saldos} />}
        actions={selected && <>
          {onVerHistorialPagos && selected.type !== 'retail' && <button className="secondary-button" onClick={() => onVerHistorialPagos(selected)}><Receipt /> Historial de pagos</button>}
          {featureFlags.supabase && <button className="secondary-button" aria-label="Eliminar cliente" onClick={() => void openDeleteCheck(selected)}><Trash2 /></button>}
          <button className="primary-button" onClick={() => { setEditingIsNew(false); setEditing(selected); seleccion.close() }}><Pencil /> Editar ficha</button>
        </>}>
        {selected ? <>
          <div className="seller-preview-identity"><h3>{selected.name}</h3>
            <p>{[customerTypeLabel[selected.type], selected.paymentTerms, selected.origin === 'shopify' ? 'Shopify' : 'Manual'].filter(Boolean).join(' · ')}</p>
          </div>
          <dl className="seller-preview-meta">
            {selected.businessName && <div><dt>Razón social</dt><dd>{selected.businessName}</dd></div>}
            <div><dt>{selected.type === 'institutional' ? 'NIT' : 'Documento / NIT'}</dt><dd>{selected.document || '—'}</dd></div>
            <div><dt>Canal habitual</dt><dd>{usualChannelLabel[selected.usualChannel] ?? selected.usualChannel}</dd></div>
            <div><dt>Teléfono</dt><dd>{selected.phone || '—'}</dd></div>
            <div><dt>Correo</dt><dd>{selected.email || '—'}</dd></div>
            <div><dt>Ciudad</dt><dd>{selected.city || '—'}</dd></div>
            {selected.address && <div><dt>Dirección</dt><dd>{selected.address}</dd></div>}
            {selected.topeAutorizado != null && <div><dt>Tope autorizado</dt><dd>{formatMoney(money(Math.round(selected.topeAutorizado * 100)))}</dd></div>}
          </dl>
          <section className="seller-customer-account"><h4>Estado de cuenta</h4>
            {featureFlags.supabase && selected.type === 'retail' ? <p>Seguimiento en Seller.</p>
              : saldoCentavos === undefined && featureFlags.supabase ? <p>{!saldos ? 'Consultando…' : !saldos.mapa ? 'No disponible' : 'Sin cuenta en Hermes'}.</p>
                : <div className="seller-customer-balance">
                  <div><small>Saldo pendiente confirmado</small><strong>{formatMoney(money(Math.max(0, saldoCentavos ?? 0)))}</strong></div>
                  <div><small>Saldo a favor confirmado</small><strong>{formatMoney(money(Math.max(0, -(saldoCentavos ?? 0))))}</strong></div>
                </div>}
            {selectedSaldo?.limiteCredito != null && <p>Límite de crédito de {formatMoney(money(Math.round(selectedSaldo.limiteCredito * 100)))}.</p>}
            {!featureFlags.supabase && selected.creditLimitCents != null && <p>Límite de crédito de {formatMoney(money(selected.creditLimitCents))}.</p>}
            {featureFlags.supabase && selected.type !== 'retail' && <SaldoBadge clienteId={selected.id} />}
          </section>
        </> : <p>Selecciona un cliente para ver su ficha.</p>}
      </SellerTrayPreview>
    </div>
    {editing && <CustomerEditor customer={editing} isNew={editingIsNew} onClose={() => setEditing(null)} onSave={save} onGoToCustomer={(c) => {
      setEditing(null)
      setQuery('')
      setTypeFilter('')
      setCustomers((current) => current.some(({ id }) => id === c.id) ? current : [...current, c])
      seleccion.select(c)
    }} />}
    {deleteTarget && <DeleteClienteModal customerName={deleteTarget.name} decision={deleteDecision} onClose={() => setDeleteTarget(null)} onConfirm={confirmDeleteCustomer} />}
  </FeatureShell>
}

// Brief T2 Tarea 1: 23505 (unique_violation) de uq_cliente_documento — buscar cuál es el
// cliente que ya tiene ese documento para poder linkearlo, en vez de mostrar el error
// crudo de Postgres.
async function buscarClientePorDocumento(documento: string, excludeId: string): Promise<CustomerRecord | null> {
  const doc = documento.trim()
  if (!doc) return null
  const candidatos = await customerService.list({ query: doc, page: { page: 1, pageSize: 5 } })
  return candidatos.find((c) => c.id !== excludeId && c.document.trim().toUpperCase() === doc.toUpperCase()) ?? null
}

function CustomerEditor({ customer, isNew, onClose, onSave, onGoToCustomer }: { customer: CustomerRecord; isNew: boolean; onClose: () => void; onSave: (value: CustomerRecord) => void | Promise<void>; onGoToCustomer: (customer: CustomerRecord) => void }) {
  const [value, setValue] = useState(customer)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [duplicado, setDuplicado] = useState<CustomerRecord | null>(null)
  const [candidatosSimilares, setCandidatosSimilares] = useState<ClienteSimilar[]>([])
  const documentoFaltante = !value.document.trim()
  const requiereNit = value.type === 'institutional'
  const requiereTope = value.type === 'institutional' || value.type === 'corporate'

  const usarCandidato = async (candidate: ClienteSimilar) => {
    const full = await customerRepository.getById(String(candidate.id))
    onGoToCustomer(full ?? { ...value, id: String(candidate.id), name: candidate.nombre, document: candidate.documento ?? '', businessName: candidate.razonSocial ?? undefined })
  }

  const submit = async () => {
    if (saving || !value.name.trim()) return
    if (requiereNit && documentoFaltante) { setError('El NIT es obligatorio para una institución.'); return }
    if (isNew && requiereConfirmacion(candidatosSimilares) && !confirm('Se encontraron clientes parecidos. ¿Crear uno nuevo de todos modos?')) return
    setSaving(true)
    setError('')
    setDuplicado(null)
    try {
      await onSave({ ...value, name: value.name.trim(), document: value.document.trim() })
    } catch (err) {
      const pgError = err as { code?: string; message?: string }
      if (pgError?.code === '23505') {
        const existing = await buscarClientePorDocumento(value.document, value.id)
        setDuplicado(existing)
        setError('Ya existe un cliente con ese documento')
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo guardar el cliente')
      }
    } finally {
      setSaving(false)
    }
  }

  return <Modal title={isNew ? 'Nuevo cliente' : 'Editar cliente'} subtitle="Completa sus datos para agilizar cotizaciones, pedidos y ventas." className="commercial-modal customer-modal" onClose={() => { if (!saving) onClose() }} wide><form id="customer-editor" className="modal-body customer-editor" onSubmit={(e) => { e.preventDefault(); void submit() }}>
    <section className="commercial-section"><div className="commercial-section-heading"><span className="section-icon"><UserRound /></span><div><h3>Identificación</h3><p>{requiereNit ? 'El nombre y el NIT son obligatorios para instituciones.' : 'El nombre es obligatorio. Puedes completar el documento después.'}</p></div><span className="section-step">01</span></div><div className="form-grid">
    <label>Nombre del cliente *<input required autoFocus autoComplete="name" placeholder="Nombre completo o institución" value={value.name} onChange={(e) => setValue({...value,name:e.target.value})} /></label>
    <label>Tipo<select value={value.type} onChange={(e)=>setValue({...value,type:e.target.value as CustomerRecord['type']})}><option value="retail">Retail</option><option value="wholesale">Mayorista</option><option value="institutional">Institución / Gobierno</option><option value="corporate">Corporativo</option></select></label>
    <label>Razón social<input value={value.businessName ?? ''} onChange={(e)=>setValue({...value,businessName:e.target.value})}/></label>
    <label>{requiereNit ? 'NIT *' : 'Documento / NIT'}<input required={requiereNit} value={value.document} onChange={(e)=>setValue({...value,document:e.target.value})}/></label>
    </div></section><section className="commercial-section"><div className="commercial-section-heading"><span className="section-icon"><Phone /></span><div><h3>Contacto y ubicación</h3><p>Datos que te ayudan a coordinar cada entrega.</p></div><span className="section-step">02</span></div><div className="form-grid"><label>Teléfono<input type="tel" autoComplete="tel" value={value.phone} onChange={(e)=>setValue({...value,phone:e.target.value})}/></label>
    <label>Correo<input type="email" value={value.email} onChange={(e)=>setValue({...value,email:e.target.value})}/></label>
    <label>Ciudad<input value={value.city ?? ''} onChange={(e)=>setValue({...value,city:e.target.value})}/></label>
    <label className="full">Dirección<input value={value.address} onChange={(e)=>setValue({...value,address:e.target.value})}/></label>
</div></section><section className="commercial-section"><div className="commercial-section-heading"><span className="section-icon"><Building2 /></span><div><h3>Condiciones comerciales</h3><p>Define cómo trabajas habitualmente con este cliente.</p></div><span className="section-step">03</span></div><div className="form-grid">
    <label>Canal habitual<select value={value.usualChannel} onChange={(e)=>setValue({...value,usualChannel:e.target.value as CustomerRecord['usualChannel']})}><option value="retail">Retail</option><option value="mayoreo">Mayoreo</option><option value="institucional">Institucional</option><option value="corporativo">Corporativo</option></select></label>
    <label>Condiciones de pago<input value={value.paymentTerms} onChange={(e)=>setValue({...value,paymentTerms:e.target.value})}/></label>
    {!featureFlags.supabase && <label>Límite de crédito (Bs)<NumberField min={0} value={(value.creditLimitCents ?? 0)/100} onCommit={(bs)=>setValue({...value,creditLimitCents:Math.round(bs*100)})}/></label>}
    {/* Brief S-H: solo institucional/corporativo — mismo criterio que SolicitanteField para
        decidir si tiene sentido mostrarlo (resolver_tope/evaluar_tope ni se llaman para
        retail/mayorista). Input numérico plano, no NumberField: acá "vacío" es un estado
        válido y distinto de 0 (sin tope vs. tope cero), y NumberField no representa eso. */}
    {requiereTope && (
      <label>Tope autorizado (Bs)
        <input type="number" min="0" step="0.01" placeholder="Sin tope" value={value.topeAutorizado ?? ''} onChange={(e)=>setValue({...value,topeAutorizado:e.target.value===''?undefined:Number(e.target.value)})}/>
        <small className="field-required-hint">Opcional. Vacío = sin tope.</small>
      </label>
    )}
    </div></section>
    {!requiereNit && documentoFaltante && <p className="full field-required-hint">Este cliente no tiene documento cargado — puedes completarlo más adelante.</p>}
    {isNew && featureFlags.supabase && (
      <div className="full">
        <DuplicateCustomerPanel nombre={value.name} documento={value.document} onCandidatesChange={setCandidatosSimilares} onUseCustomer={(candidate) => void usarCandidato(candidate)} />
      </div>
    )}
    {error && <div className="full field-error" role="alert">
      <p>{error}</p>
      {duplicado && <button type="button" className="field-error-link" onClick={() => onGoToCustomer(duplicado)}>Ver a {duplicado.name}</button>}
    </div>}
  </form><footer className="modal-actions"><span className="form-footer-hint">* Campo obligatorio</span><button className="secondary-button" disabled={saving} onClick={onClose}>Cancelar</button><button form="customer-editor" type="submit" className="primary-button" disabled={!value.name.trim() || saving}>{saving ? 'Guardando…' : 'Guardar cliente'}</button></footer></Modal>
}
