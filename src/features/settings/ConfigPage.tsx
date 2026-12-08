import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { Printer, RefreshCw, Search, ShieldCheck, Store, User } from 'lucide-react'
import { configService } from '../../infrastructure/services'
import { loadEmpresaConfig } from '../../config/empresaStore'
import type { CajaSummary, EmpresaConfig, SucursalSummary, UserSummary } from '../../application/ports/configRepository'
import { FeatureShell, FeatureState } from '../shared/FeatureShell'
import { PRINT_FORMAT_STORAGE_KEY, readDefaultPrintFormat, type PrintFormat } from '../../components/printFormat'
import { DOC_PRINT_FORMAT_STORAGE_KEY, readDefaultDocPrintFormat, type DocPrintFormat } from '../../components/docPrintFormat'
import { featureFlags } from '../../config/featureFlags'
import { pendienteSyncHermesRepository, type PendienteSyncHermes } from '../../infrastructure/supabase/PendienteSyncHermesRepository'
import { pendienteSyncHermesPagoRepository, type PendienteSyncHermesPago } from '../../infrastructure/supabase/PendienteSyncHermesPagoRepository'
import { registrarCargoSaldo, registrarPago } from '../../infrastructure/hermes/client'
import { useImageUpload, type ImageUploadOptions } from './useImageUpload'

const emptyEmpresa: EmpresaConfig = { razonSocial: '', nit: '', direccion: '', ciudad: '', telefono: '', email: '', pieDocumento: '', selloUrl: '', firmaUrl: '', firmaNombre: '', firmaCargo: '' }
const moneyBs = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const sections = [
  { id: 'empresa', label: 'Empresa', icon: Store },
  { id: 'usuarios', label: 'Usuarios', icon: User },
  { id: 'operacion', label: 'Sucursales y caja', icon: ShieldCheck },
  { id: 'impresion', label: 'Impresión', icon: Printer },
  { id: 'hermes', label: 'Sincronización Hermes', icon: RefreshCw },
] as const

export type SettingsSection = (typeof sections)[number]['id']

/** Lo que otra presentación necesita para dibujar la configuración sin repetir su lógica. */
export interface BandejaConfig {
  canEdit: boolean
  notify: (message: string) => void
  secciones: SettingsSection[]
  section: SettingsSection
  setSection: (section: SettingsSection) => void
  empresa: EmpresaConfig
  setEmpresa: (empresa: EmpresaConfig) => void
  empresaStatus: 'loading' | 'ready' | 'error'
  saving: boolean
  guardar: () => void
  /** El sello y la firma viven en Supabase Storage. */
  conFirma: boolean
  usuarios: UserSummary[]
  totalUsuarios: number
  usersStatus: 'loading' | 'ready' | 'error'
  userQuery: string
  setUserQuery: (value: string) => void
  sucursales: SucursalSummary[]
  cajas: CajaSummary[]
  printFormat: PrintFormat
  changeFormat: (value: PrintFormat) => void
  docPrintFormat: DocPrintFormat
  changeDocFormat: (value: DocPrintFormat) => void
  /** Colas de reintento con Hermes, solo en la sección correspondiente. */
  sync: ReactNode
}

export function ConfigPage({ notify, canEdit, Bandeja }: { notify: (message: string) => void; canEdit: boolean; Bandeja?: ComponentType<{ bandeja: BandejaConfig }> }) {
  const [section, setSection] = useState<SettingsSection>('empresa')
  const [userQuery, setUserQuery] = useState('')
  const [empresa, setEmpresa] = useState<EmpresaConfig>(emptyEmpresa)
  const [empresaStatus, setEmpresaStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [saving, setSaving] = useState(false)
  const [users, setUsers] = useState<UserSummary[]>([])
  const [usersStatus, setUsersStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [sucursales, setSucursales] = useState<SucursalSummary[]>([])
  const [cajas, setCajas] = useState<CajaSummary[]>([])
  const [printFormat, setPrintFormat] = useState<PrintFormat>(readDefaultPrintFormat)
  // Brief "Correcciones de impresión" Parte 3: default de rollo/carta para cotización y
  // nota de entrega — universo de documentos separado del ticket de venta de arriba.
  const [docPrintFormat, setDocPrintFormat] = useState<DocPrintFormat>(readDefaultDocPrintFormat)

  useEffect(() => {
    void configService.getEmpresaConfig().then((value) => { setEmpresa(value); setEmpresaStatus('ready') }).catch(() => setEmpresaStatus('error'))
    void configService.listUsers().then((value) => { setUsers(value); setUsersStatus('ready') }).catch(() => setUsersStatus('error'))
    void configService.listSucursales().then(setSucursales)
    void configService.listCajas().then(setCajas)
  }, [])

  const saveEmpresa = async () => {
    setSaving(true)
    try {
      const saved = await configService.saveEmpresaConfig(empresa)
      setEmpresa(saved)
      // Refresh the shared print-time store in place so any print preview opened
      // right after this save shows the new data without a page reload.
      await loadEmpresaConfig()
      notify('Datos de la empresa guardados')
    } catch {
      notify('No se pudo guardar. Intenta nuevamente')
    } finally {
      setSaving(false)
    }
  }

  const changeFormat = (value: PrintFormat) => { setPrintFormat(value); localStorage.setItem(PRINT_FORMAT_STORAGE_KEY, value) }
  const changeDocFormat = (value: DocPrintFormat) => { setDocPrintFormat(value); localStorage.setItem(DOC_PRINT_FORMAT_STORAGE_KEY, value) }

  const normalizedQuery = userQuery.trim().toLocaleLowerCase('es')
  const visibleUsers = users.filter((user) => [user.nombre, user.email, user.rol]
    .some((value) => value?.toLocaleLowerCase('es').includes(normalizedQuery)))
  const visibleSections = sections.filter(({ id }) => id !== 'hermes' || featureFlags.supabase)
  const sync = section === 'hermes' && featureFlags.supabase && <>
    <HermesSyncSection notify={notify} canEdit={canEdit} />
    <HermesPagosSyncSection notify={notify} canEdit={canEdit} />
  </>

  if (Bandeja) {
    return <Bandeja bandeja={{
      canEdit, notify, secciones: visibleSections.map(({ id }) => id), section, setSection,
      empresa, setEmpresa, empresaStatus, saving,
      guardar: () => { if (canEdit && !saving && empresa.razonSocial.trim()) void saveEmpresa() },
      conFirma: featureFlags.supabase,
      usuarios: visibleUsers, totalUsuarios: users.length, usersStatus, userQuery, setUserQuery,
      sucursales, cajas, printFormat, changeFormat, docPrintFormat, changeDocFormat, sync,
    }} />
  }

  return <FeatureShell className="settings-workspace" eyebrow="SISTEMA" title="Configuración" subtitle="Datos de la empresa, usuarios y preferencias de impresión">
    <div className="seller-settings-layout">
      <nav className="seller-settings-nav" aria-label="Secciones de configuración">
        {visibleSections.map(({ id, label, icon: Icon }) => <button
          type="button" key={id} aria-current={section === id ? 'true' : undefined} onClick={() => setSection(id)}
        ><Icon size={17} aria-hidden="true" />{label}</button>)}
      </nav>
      <div className="seller-settings-content">
        {section === 'empresa' && <div className="seller-settings-split">
          <form className="settings-section" aria-labelledby="settings-company-title" onSubmit={(event) => {
            event.preventDefault()
            if (canEdit && !saving && empresa.razonSocial.trim()) void saveEmpresa()
          }}>
            <header><Store size={16} /><h2 id="settings-company-title">Datos de la empresa</h2><p>Aparecen en tickets, cotizaciones, pedidos y notas de entrega</p></header>
            {!canEdit && <p className="settings-note">Solo un administrador puede editar los datos de la empresa.</p>}
            {empresaStatus === 'loading' ? <FeatureState type="loading" text="Cargando datos de la empresa" /> : empresaStatus === 'error' ? <FeatureState type="error" text="No se pudieron cargar los datos de la empresa" /> : <>
              <div className="modal-body form-grid">
                <label>Razón social<input required disabled={!canEdit} value={empresa.razonSocial} onChange={(e) => setEmpresa({ ...empresa, razonSocial: e.target.value })} /></label>
                <label>NIT<input disabled={!canEdit} value={empresa.nit} onChange={(e) => setEmpresa({ ...empresa, nit: e.target.value })} /></label>
                <label>Dirección<input disabled={!canEdit} value={empresa.direccion} onChange={(e) => setEmpresa({ ...empresa, direccion: e.target.value })} /></label>
                <label>Ciudad<input disabled={!canEdit} value={empresa.ciudad} onChange={(e) => setEmpresa({ ...empresa, ciudad: e.target.value })} /></label>
                <label>Teléfono<input disabled={!canEdit} value={empresa.telefono} onChange={(e) => setEmpresa({ ...empresa, telefono: e.target.value })} /></label>
                <label>Email<input type="email" disabled={!canEdit} value={empresa.email} onChange={(e) => setEmpresa({ ...empresa, email: e.target.value })} /></label>
                <label className="full">Pie de documento<textarea disabled={!canEdit} value={empresa.pieDocumento} onChange={(e) => setEmpresa({ ...empresa, pieDocumento: e.target.value })} /></label>
              </div>
              {featureFlags.supabase && <div className="modal-body form-grid">
                <label>Nombre de quien firma<input disabled={!canEdit} value={empresa.firmaNombre} placeholder="Ej. Rony Argana" onChange={(e) => setEmpresa({ ...empresa, firmaNombre: e.target.value })} /></label>
                <label>Cargo<input disabled={!canEdit} value={empresa.firmaCargo} placeholder="Ej. Gerente Comercial" onChange={(e) => setEmpresa({ ...empresa, firmaCargo: e.target.value })} /></label>
                <ImageUploadField
                  label="Sello"
                  hint="PNG con fondo transparente — un JPG con fondo blanco tapa el texto del documento."
                  url={empresa.selloUrl}
                  disabled={!canEdit}
                  onUploaded={(url) => setEmpresa({ ...empresa, selloUrl: url })}
                  notify={notify}
                />
                <ImageUploadField
                  label="Firma"
                  hint="PNG con fondo transparente, igual que el sello."
                  url={empresa.firmaUrl}
                  disabled={!canEdit}
                  onUploaded={(url) => setEmpresa({ ...empresa, firmaUrl: url })}
                  notify={notify}
                />
              </div>}
              {canEdit && <div className="settings-actions"><button type="submit" className="primary-button" disabled={saving || !empresa.razonSocial.trim()}>{saving ? 'Guardando...' : 'Guardar cambios'}</button></div>}
            </>}
          </form>
          {empresaStatus === 'ready' && <CompanyPreview empresa={empresa} format={printFormat} />}
        </div>}
        {section === 'usuarios' &&
          <section className="settings-section" aria-labelledby="settings-users-title">
            <header><User size={16} /><h2 id="settings-users-title">Usuarios</h2><p>Solo lectura — la creación y edición de usuarios se gestiona fuera del POS</p></header>
            {usersStatus === 'ready' && users.length > 0 && <label className="settings-user-search">
              <Search aria-hidden="true" size={17} />
              <input type="search" aria-label="Buscar usuario" placeholder="Nombre, correo o rol" value={userQuery} onChange={(event) => setUserQuery(event.target.value)} />
            </label>}
            {usersStatus === 'loading' ? <FeatureState type="loading" text="Cargando usuarios" /> : usersStatus === 'error' ? <FeatureState type="error" text="No se pudieron cargar los usuarios" /> : !users.length ? <FeatureState type="empty" text="No hay usuarios" /> : !visibleUsers.length ? <FeatureState type="no-results" text="No encontramos usuarios" /> : <div className="feature-table settings-users-table">
              <div className="table-head"><span>Nombre</span><span>Email</span><span>Rol</span><span>Estado</span></div>
              {visibleUsers.map((user) => <article key={user.id}><span>{user.nombre}</span><span>{user.email || '—'}</span><span>{user.rol}</span><span className={`status-chip ${user.activo ? 'ok' : 'problem'}`}>{user.activo ? 'Activo' : 'Inactivo'}</span></article>)}
            </div>}
          </section>}
        {section === 'operacion' &&
          <section className="settings-section" aria-labelledby="settings-operations-title">
            <header><ShieldCheck size={16} /><h2 id="settings-operations-title">Sucursales y caja</h2><p>Configuración operativa actual</p></header>
            <div className="settings-sucursales">
              {sucursales.map((sucursal) => <div key={sucursal.id} className="settings-sucursal-card"><strong>{sucursal.nombre}</strong><span>Sucursal #{sucursal.id}</span></div>)}
            </div>
            {cajas.map((caja) => <div key={caja.id} className="settings-caja-row"><span>{caja.nombre}</span><span className={`status-chip ${caja.activa ? 'ok' : 'problem'}`}>{caja.activa ? 'Activa' : 'Inactiva'}</span></div>)}
            {!sucursales.length && !cajas.length && <FeatureState type="empty" text="No hay sucursales ni cajas disponibles" />}
          </section>}
        {section === 'impresion' && <div className="seller-settings-split">
          <section className="settings-section" aria-labelledby="settings-print-title">
            <header><Printer size={16} /><h2 id="settings-print-title">Impresión</h2><p>Las preferencias se guardan en este dispositivo.</p></header>
            <fieldset className="settings-print-options">
              <legend>Formato predeterminado del ticket</legend>
              <div className="settings-print-format">
                <label><input type="radio" name="print-format" checked={printFormat === 'ticket-58'} onChange={() => changeFormat('ticket-58')} /> Térmico 58 mm</label>
                <label><input type="radio" name="print-format" checked={printFormat === 'ticket-80'} onChange={() => changeFormat('ticket-80')} /> Térmico 80 mm</label>
              </div>
              <p>También puedes cambiar el ancho para una impresión desde su vista previa.</p>
            </fieldset>
            <fieldset className="settings-print-options">
              <legend>Cotizaciones y notas de entrega</legend>
              <div className="settings-print-format">
                <label><input type="radio" name="doc-print-format" checked={docPrintFormat === 'carta'} onChange={() => changeDocFormat('carta')} /> Carta</label>
                <label><input type="radio" name="doc-print-format" checked={docPrintFormat === 'rollo-80'} onChange={() => changeDocFormat('rollo-80')} /> Rollo 80 mm</label>
              </div>
              <p>Los pedidos siempre se imprimen en carta.</p>
            </fieldset>
          </section>
          {empresaStatus === 'ready' && <CompanyPreview empresa={empresa} format={printFormat} />}
        </div>}
        {sync}
      </div>
    </div>
  </FeatureShell>
}

function CompanyPreview({ empresa, format }: { empresa: EmpresaConfig; format: PrintFormat }) {
  return <aside className="settings-section settings-ticket-preview" aria-labelledby="settings-preview-title">
    <header><Printer size={16} /><h2 id="settings-preview-title">Vista previa del ticket</h2></header>
    <div className="settings-ticket-stage">
      <div className="settings-ticket-paper" data-format={format}>
        <strong>{empresa.razonSocial || 'Razón social'}</strong>
        {empresa.nit && <span>NIT {empresa.nit}</span>}
        {empresa.direccion && <span>{empresa.direccion}</span>}
        {empresa.ciudad && <span>{empresa.ciudad}</span>}
        {empresa.telefono && <span>{empresa.telefono}</span>}
        {empresa.pieDocumento && <p>{empresa.pieDocumento}</p>}
      </div>
      <small>{format === 'ticket-58' ? '58 mm' : '80 mm'}</small>
    </div>
  </aside>
}

function HermesSyncSection({ notify, canEdit }: { notify: (message: string) => void; canEdit: boolean }) {
  const [pendientes, setPendientes] = useState<PendienteSyncHermes[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [retryingId, setRetryingId] = useState<string | null>(null)

  const fetchPendientes = () => pendienteSyncHermesRepository.listPendientes().then((value) => { setPendientes(value); setStatus('ready') }).catch(() => setStatus('error'))
  const load = () => { setStatus('loading'); void fetchPendientes() }
  useEffect(() => { void fetchPendientes() }, [])

  const retry = async (pendiente: PendienteSyncHermes) => {
    setRetryingId(pendiente.id)
    try {
      await registrarCargoSaldo({ clienteId: Number(pendiente.clienteId), monto: pendiente.monto, ventaId: pendiente.ventaId, usuarioPos: pendiente.usuarioPos ?? 'config' })
      await pendienteSyncHermesRepository.marcarSincronizado(pendiente.id)
      notify(`Venta #${pendiente.ventaId} sincronizada con Hermes`)
      load()
    } catch (err) {
      await pendienteSyncHermesRepository.registrarFallo({
        ventaId: pendiente.ventaId,
        clienteId: pendiente.clienteId,
        monto: pendiente.monto,
        usuarioPos: pendiente.usuarioPos ?? 'config',
        error: err instanceof Error ? err.message : 'No se pudo registrar el cargo en Hermes',
      })
      notify('No se pudo sincronizar. Se mantiene en la cola de reintentos')
      load()
    } finally {
      setRetryingId(null)
    }
  }

  return <section className="settings-section">
    <header><RefreshCw size={16} /><h2>Sincronización con Hermes</h2><p>Cargos a saldo a favor que no se pudieron registrar en Hermes al momento de la venta</p></header>
    {status === 'loading' ? <FeatureState type="loading" text="Cargando pendientes" /> : status === 'error' ? <FeatureState type="error" text="No se pudieron cargar los pendientes" /> : !pendientes.length ? <FeatureState type="empty" text="No hay sincronizaciones pendientes" /> : <div className="hermes-pendientes-list">
      {pendientes.map((p) => <div key={p.id} className="hermes-pendiente-row">
        <div className="hermes-pendiente-info">
          <strong>Venta #{p.ventaId} · Bs {moneyBs(p.monto)}</strong>
          <small>{p.intentos} intento{p.intentos === 1 ? '' : 's'}{p.ultimoIntento ? ` · último ${new Date(p.ultimoIntento).toLocaleString('es-BO')}` : ''}</small>
          {p.ultimoError && <span className="hermes-pendiente-error">{p.ultimoError}</span>}
        </div>
        {canEdit && <button className="secondary-button" disabled={retryingId === p.id} onClick={() => void retry(p)}>{retryingId === p.id ? 'Reintentando...' : 'Reintentar'}</button>}
      </div>)}
    </div>}
  </section>
}

function HermesPagosSyncSection({ notify, canEdit }: { notify: (message: string) => void; canEdit: boolean }) {
  const [pendientes, setPendientes] = useState<PendienteSyncHermesPago[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [retryingId, setRetryingId] = useState<string | null>(null)

  const fetchPendientes = () => pendienteSyncHermesPagoRepository.listPendientes().then((value) => { setPendientes(value); setStatus('ready') }).catch(() => setStatus('error'))
  const load = () => { setStatus('loading'); void fetchPendientes() }
  useEffect(() => { void fetchPendientes() }, [])

  const retry = async (pendiente: PendienteSyncHermesPago) => {
    setRetryingId(pendiente.id)
    try {
      await registrarPago({
        clienteId: Number(pendiente.clienteId),
        monto: pendiente.monto,
        medio: pendiente.metodo,
        pedidoId: pendiente.pedidoId,
        movimientoCajaId: pendiente.movimientoCajaId,
        usuarioPos: pendiente.usuarioPos ?? 'config',
      })
      await pendienteSyncHermesPagoRepository.marcarSincronizado(pendiente.id)
      notify(`Pago del movimiento #${pendiente.movimientoCajaId} sincronizado con Hermes`)
      load()
    } catch (err) {
      await pendienteSyncHermesPagoRepository.registrarFallo({
        movimientoCajaId: pendiente.movimientoCajaId,
        clienteId: pendiente.clienteId,
        pedidoId: pendiente.pedidoId,
        monto: pendiente.monto,
        metodo: pendiente.metodo,
        usuarioPos: pendiente.usuarioPos ?? 'config',
        error: err instanceof Error ? err.message : 'No se pudo registrar el pago en Hermes',
      })
      notify('No se pudo sincronizar. Se mantiene en la cola de reintentos')
      load()
    } finally {
      setRetryingId(null)
    }
  }

  return <section className="settings-section">
    <header><RefreshCw size={16} /><h2>Sincronización de pagos con Hermes</h2><p>Pagos de clientes que no se pudieron proponer en Hermes al momento de cobrarlos</p></header>
    {status === 'loading' ? <FeatureState type="loading" text="Cargando pendientes" /> : status === 'error' ? <FeatureState type="error" text="No se pudieron cargar los pendientes" /> : !pendientes.length ? <FeatureState type="empty" text="No hay sincronizaciones pendientes" /> : <div className="hermes-pendientes-list">
      {pendientes.map((p) => <div key={p.id} className="hermes-pendiente-row">
        <div className="hermes-pendiente-info">
          <strong>Movimiento #{p.movimientoCajaId} · Bs {moneyBs(p.monto)}{p.pedidoId ? ` · Pedido ${p.pedidoId}` : ''}</strong>
          <small>{p.intentos} intento{p.intentos === 1 ? '' : 's'}{p.ultimoIntento ? ` · último ${new Date(p.ultimoIntento).toLocaleString('es-BO')}` : ''}</small>
          {p.ultimoError && <span className="hermes-pendiente-error">{p.ultimoError}</span>}
        </div>
        {canEdit && <button className="secondary-button" disabled={retryingId === p.id} onClick={() => void retry(p)}>{retryingId === p.id ? 'Reintentando...' : 'Reintentar'}</button>}
      </div>)}
    </div>}
  </section>
}

function ImageUploadField({ hint, disabled, ...options }: ImageUploadOptions & { hint: string; disabled: boolean }) {
  const { label } = options
  const { uploading, previewUrl, onFile } = useImageUpload(options)
  return <label className="full image-upload-field">
    {label}
    <div className="image-upload-row">
      {previewUrl ? <img src={previewUrl} alt={label} onError={(e) => { e.currentTarget.style.display = 'none' }} /> : <span className="image-upload-empty">Sin {label.toLowerCase()}</span>}
      <input type="file" accept="image/png,image/*" disabled={disabled || uploading} onChange={(e) => void onFile(e.target.files?.[0])} />
    </div>
    <small>{hint}</small>
  </label>
}
