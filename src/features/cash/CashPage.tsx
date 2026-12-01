import { ArrowDownLeft, ArrowLeft, ArrowUpRight, Ban, Calculator, Check, LockKeyhole, QrCode, Repeat, WalletCards, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AuthSession } from '../../application/auth/AuthSessionProvider'
import { hasPermission } from '../../application/auth/AuthSessionProvider'
import type { VtdPendienteCierre } from '../../infrastructure/supabase/TurnoRepository.supabase'
import type { ArqueoProgramado, CajaFaltanteRecord, CajaGastoRecord, CashSessionRecord, Denominaciones, EstadoBancoQr, MovimientoBancoQr, PagoPorVerificar, TurnoResumen, TurnoSesion, TurnoTicket, TurnoMovimiento } from '../../application/shared/models'
import { sugerirPagosQr, type SugerenciaQr } from '../../domain/cash/qrSuggestions'
import { anulacionService, authSessionProvider, cambioMetodoService, cashService, sensitiveOperations, turnoService, ventaDirectaService } from '../../infrastructure/services'
import type { AnulacionSolicitud, CambioMetodoSolicitud } from '../../application/shared/models'
import { MisSolicitudesAnulacion, SolicitudesAnulacionBandeja } from './SolicitudesAnulacion'
import { formatMoney, money } from '../../domain/common/money'
import { FeatureShell, FeatureState } from '../shared/FeatureShell'
import { Modal } from '../../components/Modal'
import { NumberField } from '../../components/NumberField'
import { DENOMINACIONES, DenominationCount, denominacionesLimpias, denominacionesRestantes, denominacionesTotal } from '../../components/DenominationCount'
import { VentaTicket } from '../../components/VentaTicket'
import { CajaComprobantes } from './CajaComprobantes'
import { CajaAlmacenEnEspera } from '../../components/CajaAlmacenEnEspera'
import { ArqueosGerente, ArqueosMiTurno, ArqueosDelTurno } from './arqueos/ArqueosTurnoVistas'
import { CajonEnCeroCheck } from '../../components/CajonEnCeroCheck'
import { InfoHint } from '../../components/InfoHint'
import { useEsEncargado } from '../../components/useCobroDestino'
import { featureFlags } from '../../config/featureFlags'
import { useCashSession } from '../../context/CashSessionContext'
import { useCashRefresh } from './useCashRefresh'
import { createUuid } from '../../application/shared/createUuid'
import { VentaDetalleModal } from './VentaDetalleModal'
import { ActividadTurno } from './ActividadTurno'
import { CambioMetodoModal, type TicketCambioMetodo } from './CambioMetodoModal'
import { AnularVentaModal, type AnularVentaTarget } from '../../components/AnularVentaModal'
import { mensajeAnulacion, type AnularVentaResultado } from '../../domain/sales/anulacion'
import { CambiosMetodoBandeja, verificadosDe } from './CambiosMetodoBandeja'
import { TurnoBand, type AccionTurno } from './TurnoBand'
import { ResumenTiles } from './ResumenTiles'
import { BandaEnVivo, Bandeja, EstadoVacioBandeja, CierreAprobacionRow, FaltanteRow, GastoAprobacionRow, PagosPorVerificarPanel, RequiereTuAccion, type DetalleCierre, type FichaAccion } from './SupervisionVistas'
import { usePendientesQrBanco, usePendientesSupervision } from './usePendientesSupervision'
import { QrBancoTab } from './QrBancoTab'
import { PanelHeader } from './ui/PanelHeader'

const bs = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ENTREGA_CIERRE_PREFIJO = 'Entrega de cierre a '
// Mensajes de cerrar_turno que habilitan el cierre forzado del gerente (cerrar_turno_gerente).
const BLOQUEO_VTD = /pendientes de Almacén|sin cobrar|VTD en espera de Almacén/

// Textos de ayuda "i" (Brief Caja). Ninguno muestra una cifra: solo explican el concepto.
const HINTS = {
  vta: { title: 'Mostrador (VTA)', text: 'Lo que cobraste por ventas de tienda. El efectivo va a tu cajón; QR y transferencia van al banco.' },
  vtd: { title: 'Venta directa (VTD)', text: 'Cobro de una venta que se entrega desde almacén. Cuenta en tu turno cuando la cobras, no cuando se crea.' },
  anticipos: { title: 'Pagos y anticipos', text: 'Plata que un cliente deja a cuenta de un pedido o de su saldo. No es una venta nueva.' },
  gasto: { title: 'Gasto', text: 'Efectivo que sale del cajón para pagar algo (taxi, flete, almuerzo). Baja el cajón al instante. El gerente lo aprueba después y, si lo rechaza, queda como faltante del turno.' },
  remesa: { title: 'Remesa', text: 'Efectivo que entregas al gerente o al banco. No se gasta, solo cambia de lugar. Si le entregas plata al gerente, es remesa, no gasto.' },
  inyeccion: { title: 'Inyección', text: 'Efectivo que entra al cajón sin ser venta, por ejemplo sencillo para dar cambio. No sirve para corregir la apertura: el fondo inicial se cuenta al abrir el turno.' },
  vtdPorCobrar: { title: 'VTD por cobrar', text: 'Ventas directas que todavía no se cobraron. No se entregan hasta cobrarlas, salvo las marcadas como pago posterior.' },
  fueraArqueo: { title: 'Fuera del arqueo', text: 'Cobros en efectivo que recibió gerencia directamente. No entraron a este cajón, así que no cuentan en tu cierre.' },
  anulacion: { title: 'Anulación', text: 'Devolución de una venta ya cobrada. Sale del cajón si fue en efectivo.' },
} as const
const hintCajaFor = (tipo: 'GASTO' | 'REMESA' | 'INYECCION') => (tipo === 'GASTO' ? HINTS.gasto : tipo === 'REMESA' ? HINTS.remesa : HINTS.inyeccion).text

/**
 * Brief Caja-1 B2 — reconstruido sobre las RPCs de turno (abrir_turno/cerrar_turno/
 * resumen_turno/…). El modo mock NO tiene esas RPCs (son Supabase-only, ver
 * TurnoRepository.supabase.ts) así que conserva el flujo simple de abrir/cerrar caja de
 * siempre — MockCashPage de más abajo es exactamente el CashPage.tsx anterior a este
 * brief, sin tocar una línea.
 */
export function CashPage({ notify, canCloseCash = true }: { notify: (message: string) => void; canCloseCash?: boolean }) {
  if (!featureFlags.supabase) return <MockCashPage notify={notify} canCloseCash={canCloseCash} />
  return <TurnoCashPage notify={notify} />
}

type VistaCaja = 'mi-turno' | 'supervision' | 'qr-banco'

function TurnoCashPage({ notify }: { notify: (message: string) => void }) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [sesion, setSesion] = useState<TurnoSesion | null | 'loading'>('loading')
  const [tab, setTab] = useState<VistaCaja>('mi-turno')
  const [pendientes, setPendientes] = useState(0)
  const [qrPendientes, setQrPendientes] = useState(0)
  const { refresh: refreshCashSession } = useCashSession()
  const puedeSupervisar = hasPermission(session, 'cash_supervise')
  // Con Supervisión abierta el propio panel informa el total; fuera de ella se cuenta aparte.
  usePendientesSupervision(puedeSupervisar && tab !== 'supervision', setPendientes)
  usePendientesQrBanco(puedeSupervisar && tab !== 'qr-banco', setQrPendientes)

  const [loadError, setLoadError] = useState('')
  const load = useCallback(async () => {
    try { setSesion(await turnoService.getSesionAbierta()); setLoadError('') }
    catch (error) { setLoadError(error instanceof Error ? error.message : 'No se pudo consultar el turno') }
  }, [])
  useEffect(() => { void authSessionProvider.getSession().then(setSession) }, [])
  useCashRefresh(load, 'seller-turno')

  const onOpened = async () => { await load(); await refreshCashSession(); notify('Turno abierto') }
  const onClosed = async () => { await load(); await refreshCashSession() }

  const pestanas: { id: VistaCaja; etiqueta: string; contador?: number }[] = [
    { id: 'mi-turno', etiqueta: 'Mi turno' },
    { id: 'supervision', etiqueta: 'Supervisión', contador: pendientes },
    { id: 'qr-banco', etiqueta: 'QR del banco', contador: qrPendientes },
  ]

  return <FeatureShell
    eyebrow="CONTROL DE CAJA"
    title="Caja"
    className="cash-workspace"
    subtitle="Apertura, movimientos y cierre de turno — Caja Tienda"
    action={puedeSupervisar ? <div className="turno-tabs" role="group" aria-label="Vistas de caja">{pestanas.map((p) => <button key={p.id} type="button" aria-pressed={tab === p.id} className={tab === p.id ? 'active' : ''} onClick={() => setTab(p.id)}>{p.etiqueta}{!!p.contador && <span className="turno-tab-contador">{p.contador}</span>}</button>)}</div> : undefined}
  >
    {loadError && <p role="alert" className="cash-error">{loadError} <button onClick={() => void load()}>Reintentar</button></p>}
    {tab === 'qr-banco' && puedeSupervisar
      ? <QrBancoTab notify={notify} onContar={setQrPendientes} />
      : tab === 'supervision' && puedeSupervisar
      ? <SupervisionPanel notify={notify} alContar={setPendientes} />
      : sesion === 'loading'
        ? <FeatureState type="loading" text="Cargando turno" />
        : sesion
          ? sesion.cajeroId && sesion.cajeroId !== session?.user.id && !puedeSupervisar
            ? <FeatureState type="error" text="Esta caja tiene el turno de otro cajero. Espera el relevo para abrir tu turno." />
            : <MiTurnoPanel sesion={sesion} isManager={puedeSupervisar} notify={notify} onClosed={onClosed} />
          : <AbrirTurnoView notify={notify} onOpened={onOpened} />}
  </FeatureShell>
}

function AbrirTurnoView({ notify, onOpened }: { notify: (message: string) => void; onOpened: () => void }) {
  const [handover, setHandover] = useState<string | null>(null)
  const [denominaciones, setDenominaciones] = useState<Denominaciones>({})
  const [cajonEnCero, setCajonEnCero] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const totalContado = denominacionesTotal(denominaciones)
  useEffect(() => { void turnoService.getUltimaSesionCerrada().then((h) => setHandover(h?.entregadoPor ?? null)) }, [])
  const abrir = async () => {
    if (submitting || (totalContado === 0 && !cajonEnCero)) return
    setSubmitting(true)
    try {
      await turnoService.abrir(denominaciones)
      await onOpened()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo abrir el turno')
    } finally {
      setSubmitting(false)
    }
  }
  return <div className="cash-opening">
    <section className="cash-opening-intro">
      <WalletCards aria-hidden="true" />
      <h2>Abrir turno</h2>
      <p>Cuenta el dinero que recibes para registrar tu fondo de apertura.</p>
      {handover && <p className="cash-handover">Recibes la caja de <strong>{handover}</strong>.</p>}
      <dl><div><dt>Caja</dt><dd>Caja Tienda</dd></div><div><dt>Registro</dt><dd>Por cajero y turno</dd></div></dl>
      <p className="cash-opening-note">Las ventas, pagos y anticipos que cobres quedarán en este turno. Declara cada gasto con su detalle.</p>
    </section>
    <section className="cash-opening-count">
      <header><h3>Cuenta el efectivo recibido</h3><p>Ingresa la cantidad de cada denominación.</p></header>
      <DenominationCount value={denominaciones} onChange={setDenominaciones} disabled={submitting} />
      {totalContado === 0 && <CajonEnCeroCheck checked={cajonEnCero} onChange={setCajonEnCero} disabled={submitting} />}
      <footer><div aria-live="polite"><span>Fondo de apertura</span><strong>Bs {bs(totalContado)}</strong></div><button className="primary-button" disabled={submitting || (totalContado === 0 && !cajonEnCero)} onClick={() => void abrir()}>{submitting ? 'Abriendo…' : 'Abrir mi turno'}</button></footer>
    </section>
  </div>
}

export function MiTurnoPanel({ sesion, isManager, notify, onClosed, readOnly = false }: { sesion: TurnoSesion; isManager: boolean; notify: (message: string) => void; onClosed: () => void; readOnly?: boolean }) {
  // Mismo permiso ('admin') que la elección de destino del efectivo (D2): la RPC solo acepta gerente/admin.
  const esEncargado = useEsEncargado()
  const [resumen, setResumen] = useState<TurnoResumen | null>(null)
  const [tickets, setTickets] = useState<TurnoTicket[]>([])
  const [movimientoOpen, setMovimientoOpen] = useState<'GASTO' | 'REMESA' | 'INYECCION' | null>(null)
  const [closing, setClosing] = useState(false)
  const [closeResult, setCloseResult] = useState<{ estado: string; forzado?: boolean; pendientes?: VtdPendienteCierre[] } | null>(null)
  // Cierre forzado (solo gerente/admin): conserva el conteo que la base rechazó por VTD pendientes.
  const [cierreGerente, setCierreGerente] = useState<{ denominaciones: Denominaciones; cajonVacio: boolean; mensaje: string } | null>(null)
  const [reprintId, setReprintId] = useState<string | null>(null)
  const [detalleVentaId, setDetalleVentaId] = useState<string | null>(null)
  const [movimientos, setMovimientos] = useState<TurnoMovimiento[]>([])
  const [loadError, setLoadError] = useState('')
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  // "Mis solicitudes de anulación": solo para quien no anula directo (Ness / gerente las revisan en Supervisión).
  const [misSolicitudes, setMisSolicitudes] = useState<AnulacionSolicitud[]>([])
  // Cambios de método: el aprobador recibe las de todos (marcan las filas); quien no aprueba, solo las suyas.
  const [cambios, setCambios] = useState<CambioMetodoSolicitud[]>([])
  const [esAprobador, setEsAprobador] = useState(false)
  const [cambioTicket, setCambioTicket] = useState<TicketCambioMetodo | null>(null)
  const [anulando, setAnulando] = useState<AnularVentaTarget | null>(null)

  const load = useCallback(async () => {
    try {
      const [r, t, m] = await Promise.all([turnoService.resumen(sesion.id), turnoService.misTickets(sesion.id), turnoService.movimientos(sesion.id)])
      setResumen(r); setTickets(t); setMovimientos(m); setUpdatedAt(new Date()); setLoadError('')
    } catch (error) { setLoadError(error instanceof Error ? error.message : 'No se pudo actualizar el turno') }
    if (!readOnly) {
      try {
        const puede = await anulacionService.puedeAnular().catch(() => false)
        setEsAprobador(puede)
        setMisSolicitudes(puede ? [] : await anulacionService.listar(null, 20))
      } catch { /* informativo: conserva lo último cargado */ }
      try { setCambios(await cambioMetodoService.listar(null, 50)) } catch { /* informativo: conserva lo último cargado */ }
    }
  }, [sesion.id, readOnly])
  useCashRefresh(load, sesion.id)

  const registrarMovimiento = async (subtipo: 'GASTO' | 'REMESA' | 'INYECCION', montoBs: number, motivo: string, comprobantePath?: string, idempotencyKey?: string) => {
    try {
      await turnoService.registrarMovimiento({ sesionId: sesion.id, subtipo, montoBs, motivo, comprobantePath, idempotencyKey })
      setMovimientoOpen(null)
      notify(subtipo === 'GASTO' ? 'Gasto registrado' : subtipo === 'REMESA' ? 'Remesa registrada' : 'Inyección registrada')
      await load()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo registrar el movimiento')
      throw error
    }
  }

  // Solo un aviso: cerrar_turno es la fuente de verdad y devuelve qué hacer si algo bloquea.
  const abrirCierre = async () => {
    try {
      const abiertas = await ventaDirectaService.listAbiertas(sesion.id)
      if (abiertas.length) notify(`Hay ${abiertas.length} venta(s) directa(s) pendientes. Resuélvelas en "Operaciones en espera de Almacén" antes de cerrar.`)
    } catch { /* aviso informativo: no impide intentar el cierre */ }
    setClosing(true)
  }
  // Entrega de efectivo (remesa) antes del conteo de cierre. La clave de idempotencia la genera
  // el modal una sola vez por instancia: un reintento no crea una segunda remesa.
  const registrarEntregaCierre = async (montoBs: number, motivo: string, idempotencyKey: string) => {
    await turnoService.registrarMovimiento({ sesionId: sesion.id, subtipo: 'REMESA', montoBs, motivo, idempotencyKey })
    notify('Entrega registrada')
    await load()
  }
  const alternarFueraDeArqueo = async (m: TurnoMovimiento) => {
    try {
      await turnoService.marcarCobroFueraDeArqueo(m.id, !m.fueraDeArqueo)
      notify(m.fueraDeArqueo ? 'El cobro vuelve al arqueo' : 'El cobro salió del arqueo')
      await load()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo cambiar el cobro')
    }
  }
  const confirmarCierre = async (denominaciones: Denominaciones, cajonVacio: boolean) => {
    try {
      const result = await turnoService.cerrar(sesion.id, denominaciones, cajonVacio)
      setClosing(false)
      setCloseResult({ estado: result.estado })
      notify(result.estado === 'CERRADA' ? 'Turno cerrado' : 'Turno enviado a revisión del gerente')
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : 'No se pudo cerrar el turno'
      if (esEncargado && BLOQUEO_VTD.test(mensaje)) {
        setClosing(false)
        setCierreGerente({ denominaciones, cajonVacio, mensaje })
        return
      }
      notify(mensaje)
    }
  }
  const confirmarCierreGerente = async (motivo: string) => {
    if (!cierreGerente) return
    const result = await turnoService.cerrarGerente(sesion.id, cierreGerente.denominaciones, motivo, cierreGerente.cajonVacio)
    setCierreGerente(null)
    setCloseResult({ estado: result.estado, forzado: true, pendientes: result.pendientes })
    notify('Turno cerrado por gerente')
  }

  const vtdPorCobrar = resumen?.vtdPorCobrar.cantidad ?? 0
  const cambiosPropios = esAprobador ? [] : cambios
  const solicitudesPendientes = misSolicitudes.filter((s) => s.estado === 'SOLICITADA').length + cambiosPropios.filter((c) => c.estado === 'SOLICITADA').length
  const porResolver = vtdPorCobrar + solicitudesPendientes
  const hayPorResolver = vtdPorCobrar > 0 || (!readOnly && (misSolicitudes.length > 0 || cambiosPropios.length > 0))

  return <div className="turno-pagina">
    <TurnoBand sesion={sesion} isManager={isManager} resumen={resumen} updatedAt={updatedAt} readOnly={readOnly} hints={HINTS} onAccion={(accion: AccionTurno) => setMovimientoOpen(accion)} onCerrarTurno={() => void abrirCierre()} onActualizar={() => void load()} />
    {loadError && <p role="alert" className="cash-error">{loadError}. Los datos visibles pueden estar desactualizados.</p>}
    {porResolver > 0 && <a className="por-resolver-banner" href="#por-resolver"><b>Por resolver</b><span>{porResolver} {porResolver === 1 ? 'cosa pendiente' : 'cosas pendientes'}</span></a>}
    {resumen && <ResumenTiles resumen={resumen} pistas={HINTS} />}
    <div className="turno-columnas">
      <div className="turno-principal">
        <ActividadTurno
          movimientos={movimientos}
          tickets={tickets}
          puedeMoverArqueo={esEncargado && sesion.estado === 'ABIERTA'}
          hints={HINTS}
          sesionEstado={sesion.estado}
          solicitudesCambio={cambios}
          onCambiarMetodo={readOnly ? undefined : setCambioTicket}
          onAnular={readOnly ? undefined : (v) => setAnulando({ id: v.ventaId, numero: v.numero, total: v.totalBs, cobrado: v.cobradoBs })}
          puedeAnular={esAprobador}
          onVerProductos={setDetalleVentaId}
          onReimprimir={setReprintId}
          onVerComprobante={(path) => { void turnoService.comprobanteUrl(path).then((url) => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); else notify('No se pudo abrir el comprobante') }) }}
          onAlternarArqueo={(m) => void alternarFueraDeArqueo(m)}
        />
        {featureFlags.supabase && <CajaComprobantes sessionId={sesion.id} />}
      </div>
      <aside className="turno-lateral" aria-label="Arqueos y pendientes del turno">
        <ArqueosMiTurno sesionId={sesion.id} esGerente={isManager} />
        {hayPorResolver && <div id="por-resolver" className="por-resolver">
          {vtdPorCobrar > 0 && resumen && <section className="cash-methods vtd-por-cobrar-card">
            <PanelHeader titulo="VTD por cobrar"><InfoHint title={HINTS.vtdPorCobrar.title} text={HINTS.vtdPorCobrar.text} /></PanelHeader>
            <p className="vtd-por-cobrar-info">{resumen.vtdPorCobrar.cantidad} venta{resumen.vtdPorCobrar.cantidad > 1 ? 's' : ''} · Bs {bs(resumen.vtdPorCobrar.totalBs)}</p>
            <small>Informativo · fuera del arqueo</small>
          </section>}
          {!readOnly && <MisSolicitudesAnulacion solicitudes={misSolicitudes} cambios={cambiosPropios} notify={notify} onChanged={() => void load()} />}
        </div>}
        {featureFlags.supabase && !readOnly && <CajaAlmacenEnEspera compacto />}
      </aside>
    </div>
    {anulando && <AnularVentaModal venta={anulando} puedeAnular={esAprobador} onClose={() => setAnulando(null)} onDone={(r: AnularVentaResultado) => { notify(mensajeAnulacion(anulando.numero, r)); setAnulando(null); void load() }} />}
    {cambioTicket && <CambioMetodoModal ticket={cambioTicket} notify={notify} onClose={() => setCambioTicket(null)} onSent={() => void load()} />}
    {movimientoOpen && <MovimientoTurnoModal tipo={movimientoOpen} sesionId={sesion.id} onClose={() => setMovimientoOpen(null)} onConfirm={registrarMovimiento} />}
    {closing && <CerrarTurnoModal onClose={() => setClosing(false)} onConfirm={confirmarCierre} entrega={{ sesionId: sesion.id, registrar: registrarEntregaCierre }} />}
    {cierreGerente && <CierreGerenteModal mensaje={cierreGerente.mensaje} contadoBs={denominacionesTotal(cierreGerente.denominaciones)} onClose={() => setCierreGerente(null)} onConfirm={confirmarCierreGerente} />}
    {closeResult && <Modal className="cash-dialog" title={closeResult.estado === 'CERRADA' ? 'Turno cerrado' : 'Turno enviado a revisión'} onClose={() => { setCloseResult(null); onClosed() }}>
      <div className="success-state"><span>✓</span><h3>{closeResult.estado === 'CERRADA' ? 'Turno cerrado' : 'Turno enviado a revisión del gerente'}</h3></div>
      {closeResult.forzado && !!closeResult.pendientes?.length && <div className="modal-body">
        <p>Estas ventas directas quedan en «Operaciones en espera de Almacén» para que un cajero o gerente las resuelva:</p>
        <ul aria-label="VTD pendientes">{closeResult.pendientes.map((p) => <li key={p.ventaId}>{p.numero ?? `Venta ${p.ventaId}`} · Bs {bs(p.totalBs)}</li>)}</ul>
      </div>}
      <footer className="modal-actions"><button className="primary-button full-button" onClick={() => { setCloseResult(null); onClosed() }}>Aceptar</button></footer>
    </Modal>}
    {reprintId && <VentaTicket id={reprintId} onClose={() => setReprintId(null)} />}
    {detalleVentaId && <VentaDetalleModal key={detalleVentaId} id={detalleVentaId} notify={notify} onChanged={() => void load()} onClose={() => setDetalleVentaId(null)} />}
  </div>
}

function MovimientoTurnoModal({ tipo, sesionId, onClose, onConfirm }: { tipo: 'GASTO' | 'REMESA' | 'INYECCION'; sesionId: string; onClose: () => void; onConfirm: (tipo: 'GASTO' | 'REMESA' | 'INYECCION', montoBs: number, motivo: string, comprobantePath?: string, idempotencyKey?: string) => Promise<void> }) {
  const [monto, setMonto] = useState(0)
  const [motivo, setMotivo] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const operation = useRef({ key: createUuid(), content: '' })
  const uploadedPath = useRef<string | undefined>(undefined)
  const valid = Number.isFinite(monto) && monto > 0 && motivo.trim().length >= 5
  const titulo = tipo === 'GASTO' ? 'Registrar gasto' : tipo === 'REMESA' ? 'Registrar remesa' : 'Registrar inyección'
  const submit = async () => {
    if (!valid || submitting) return
    setSubmitting(true)
    setError('')
    try {
      if (file && !uploadedPath.current) uploadedPath.current = await turnoService.subirComprobante(sesionId, file)
      const content = JSON.stringify([sesionId, tipo, monto, motivo.trim(), uploadedPath.current])
      if (operation.current.content && operation.current.content !== content) operation.current.key = createUuid()
      operation.current.content = content
      await onConfirm(tipo, monto, motivo.trim(), uploadedPath.current, operation.current.key)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el movimiento. Reintenta.')
    } finally {
      setSubmitting(false)
    }
  }
  return <Modal className="cash-dialog" title={titulo} subtitle={hintCajaFor(tipo)} onClose={() => { if (!submitting) onClose() }} escapeToClose={!submitting}><div className="modal-body form-grid">
    <label className="full">Monto (Bs)<NumberField autoFocus disabled={submitting} min={0} step={0.01} value={monto} onCommit={setMonto} /></label>
    <label className="full">{tipo === 'GASTO' ? 'Detalle del gasto' : 'Motivo'}<textarea rows={3} maxLength={1000} value={motivo} disabled={submitting} onChange={(e) => setMotivo(e.target.value)} placeholder={tipo === 'GASTO' ? 'Qué se pagó, a quién y para qué. Ej.: flete a Carlos por entrega PED-024.' : 'Describe el movimiento (mínimo 5 caracteres)'} /></label>
    {tipo === 'GASTO' && <label className="full">Comprobante (foto, opcional)<input type="file" accept="image/*" disabled={submitting} onChange={(e) => { setFile(e.target.files?.[0] ?? null); uploadedPath.current = undefined }} /></label>}
    {error && <p role="alert" className="full cash-error">{error}</p>}
  </div><footer className="modal-actions"><button className="secondary-button" disabled={submitting} onClick={onClose}>Cancelar</button><button className="primary-button" disabled={!valid || submitting} onClick={() => void submit()}>{submitting ? 'Guardando…' : 'Confirmar'}</button></footer></Modal>
}

/**
 * Cierre forzado del gerente/admin (cerrar_turno_gerente) cuando cerrar_turno lo rechazó por VTD
 * pendientes. Reutiliza el conteo ya ingresado: solo pide el motivo (la RPC exige ≥ 10 caracteres).
 */
function CierreGerenteModal({ mensaje, contadoBs, onClose, onConfirm }: { mensaje: string; contadoBs: number; onClose: () => void; onConfirm: (motivo: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valido = motivo.trim().length >= 10
  const confirmar = async () => {
    if (!valido || busy) return
    setBusy(true)
    setError('')
    try { await onConfirm(motivo.trim()) } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo cerrar el turno') } finally { setBusy(false) }
  }
  return <Modal className="cash-dialog" title="Cerrar como gerente" subtitle="El turno tiene ventas directas pendientes de Almacén." onClose={() => { if (!busy) onClose() }} escapeToClose={!busy}>
    <div className="modal-body form-grid">
      <p role="status" className="full">{mensaje}</p>
      <p className="full">Se cierra con el conteo ya ingresado (Bs {bs(contadoBs)}). Las operaciones abiertas quedan en «Operaciones en espera de Almacén».</p>
      <label className="full">Motivo del cierre<textarea rows={3} maxLength={1000} value={motivo} disabled={busy} onChange={(e) => setMotivo(e.target.value)} placeholder="Por qué se cierra con ventas pendientes (mínimo 10 caracteres)" /></label>
      {error && <p role="alert" className="full cash-error">{error}</p>}
    </div>
    <footer className="modal-actions"><button className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary-button" disabled={!valido || busy} onClick={() => void confirmar()}>{busy ? 'Cerrando turno…' : 'Cerrar como gerente'}</button></footer>
  </Modal>
}

/**
 * Cierre del cajero en tres pasos, en el orden en que cuentan la plata en la vida real:
 *   1) cuenta TODO el cajón por billetes y monedas,
 *   2) marca qué billetes entrega y a quién (nunca más de lo que contó, por denominación),
 *   3) confirma: lo que queda en el cajón se calcula solo y es lo que va a cerrar_turno.
 * La entrega se registra como remesa (con idempotencia) recién en el paso 3, justo antes del
 * cierre. Sin `entrega` (Arqueo sorpresa del gerente) es solo el conteo. Nunca muestra el
 * esperado ni sugiere cuánto "debería" entregarse (conteo ciego).
 */
function CerrarTurnoModal({ onClose, onConfirm, entrega }: {
  onClose: () => void
  onConfirm: (denominaciones: Denominaciones, cajonVacio: boolean) => Promise<void>
  entrega?: { sesionId: string; registrar: (montoBs: number, motivo: string, idempotencyKey: string) => Promise<void> }
}) {
  const [paso, setPaso] = useState<'cargando' | 'conteo' | 'entrega' | 'confirmar'>(entrega ? 'cargando' : 'conteo')
  // Entrega de cierre que ya existe en el turno (el cajero la registró y el cierre falló o se
  // canceló): el cajón ya está sin esa plata, así que no se vuelve a pedir el paso 2.
  const [entregaPreviaBs, setEntregaPreviaBs] = useState(0)
  const [contado, setContado] = useState<Denominaciones>({})
  const [cajonEnCero, setCajonEnCero] = useState(false)
  const [entregado, setEntregado] = useState<Denominaciones>({})
  const [receptor, setReceptor] = useState('')
  const [entregaRegistrada, setEntregaRegistrada] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Una clave por instancia del modal (se renueva solo si cambia lo que se entrega).
  const operacion = useRef({ key: createUuid(), content: '' })
  const sesionId = entrega?.sesionId

  useEffect(() => {
    if (!sesionId) return
    let cancelled = false
    turnoService.movimientos(sesionId).then((movimientos) => {
      if (cancelled) return
      setEntregaPreviaBs(movimientos.filter((m) => m.subtipo === 'REMESA' && m.detalle.startsWith(ENTREGA_CIERRE_PREFIJO)).reduce((sum, m) => sum + m.montoBs, 0))
      setPaso('conteo')
    }).catch(() => { if (!cancelled) setPaso('conteo') })
    return () => { cancelled = true }
  }, [sesionId])

  const totalContado = denominacionesTotal(contado)
  const conteoBloqueado = totalContado === 0 && !cajonEnCero
  const totalEntregado = denominacionesTotal(entregado)
  const restantes = denominacionesRestantes(contado, entregado)
  const totalRestante = denominacionesTotal(restantes)
  const entregaValida = totalEntregado > 0 && receptor.trim().length >= 2
  const pideEntrega = !!entrega && entregaPreviaBs === 0 && totalContado > 0

  const cerrarModal = () => { if (!busy) onClose() }
  const continuarConteo = () => {
    if (conteoBloqueado) return
    if (!entrega) { void confirmar(); return }
    setPaso(pideEntrega ? 'entrega' : 'confirmar')
  }
  const sinEntrega = () => { setEntregado({}); setReceptor(''); setPaso('confirmar') }
  const confirmar = async () => {
    if (busy || conteoBloqueado) return
    setBusy(true)
    setError('')
    try {
      if (entrega && totalEntregado > 0 && !entregaRegistrada) {
        const motivo = `${ENTREGA_CIERRE_PREFIJO}${receptor.trim()}`
        const content = JSON.stringify([totalEntregado, motivo])
        if (operacion.current.content && operacion.current.content !== content) operacion.current.key = createUuid()
        operacion.current.content = content
        await entrega.registrar(totalEntregado, motivo, operacion.current.key)
        setEntregaRegistrada(true)
      }
      const final = entrega ? restantes : denominacionesLimpias(contado)
      await onConfirm(final, denominacionesTotal(final) === 0)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la entrega. Reintenta.')
    } finally {
      setBusy(false)
    }
  }

  const titulo = entrega ? 'Cerrar turno' : 'Arqueo sorpresa'
  const pasos = entrega ? (entregaPreviaBs > 0 ? ['Contar', 'Confirmar'] : ['Contar', 'Entregar', 'Confirmar']) : null
  const pasoActual = paso === 'conteo' ? 0 : paso === 'entrega' ? 1 : pasos ? pasos.length - 1 : 0
  const stepper = pasos && <ol className="cierre-stepper" aria-label="Pasos del cierre">{pasos.map((p, i) => <li key={p} className={i === pasoActual ? 'active' : i < pasoActual ? 'done' : ''} aria-current={i === pasoActual ? 'step' : undefined}><span>{i < pasoActual ? <Check aria-hidden="true" /> : i + 1}</span>{p}</li>)}</ol>

  if (paso === 'cargando') {
    return <Modal className="cash-dialog" title={titulo} onClose={cerrarModal}><div className="modal-body"><p role="status">Revisando el turno…</p></div></Modal>
  }

  if (paso === 'conteo') {
    return <Modal className="cash-dialog cierre-dialog" title={titulo} subtitle={entrega ? 'Cuenta todo el efectivo del cajón, billete por billete.' : 'Cuenta el efectivo del cajón para registrar el arqueo.'} onClose={cerrarModal} escapeToClose={!busy} wide>
      <div className="modal-body">
        {stepper}
        {entregaPreviaBs > 0 && <p className="cash-entrega-previa" role="status">Ya registraste una entrega de Bs {bs(entregaPreviaBs)} en este cierre. Cuenta lo que quedó en el cajón.</p>}
        <DenominationCount value={contado} onChange={setContado} disabled={busy} />
        {totalContado === 0 && <CajonEnCeroCheck checked={cajonEnCero} onChange={setCajonEnCero} disabled={busy} />}
      </div>
      <footer className="modal-actions"><button className="secondary-button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary-button" disabled={busy || conteoBloqueado} onClick={continuarConteo}>{entrega ? 'Continuar' : busy ? 'Guardando conteo…' : 'Confirmar conteo'}</button></footer>
    </Modal>
  }

  if (paso === 'entrega') {
    return <Modal className="cash-dialog cierre-dialog" title={titulo} subtitle="Marca los billetes y monedas que entregas. Si no entregas nada, sigue sin marcar." onClose={cerrarModal} escapeToClose={!busy} wide>
      <div className="modal-body">
        {stepper}
        <div className="cierre-contado-chip"><span>Contaste</span><strong>Bs {bs(totalContado)}</strong></div>
        <DenominationCount value={entregado} onChange={setEntregado} disabled={busy} limites={denominacionesLimpias(contado)} ariaLabelFor={(d) => `Billetes/monedas de ${d} que entregas`} totalLabel="Total que entregas" />
        <label className="cierre-receptor">A quién se lo entregas<input type="text" maxLength={80} value={receptor} disabled={busy} onChange={(e) => setReceptor(e.target.value)} placeholder="Nombre de quien recibe" /></label>
      </div>
      <footer className="modal-actions">
        <button className="secondary-button" disabled={busy} onClick={() => setPaso('conteo')}><ArrowLeft /> Volver</button>
        <button className="secondary-button" disabled={busy} onClick={sinEntrega}>No entrego nada</button>
        <button className="primary-button" disabled={busy || !entregaValida} onClick={() => setPaso('confirmar')}>Continuar</button>
      </footer>
    </Modal>
  }

  return <Modal className="cash-dialog cierre-dialog" title={titulo} subtitle="Revisa los montos antes de cerrar tu turno." onClose={cerrarModal} escapeToClose={!busy}>
    <div className="modal-body">
      {stepper}
      <dl className="cierre-resumen">
        <div><dt>Contaste en el cajón</dt><dd>Bs {bs(totalContado)}</dd></div>
        {totalEntregado > 0 && <div><dt>Entregas a {receptor.trim()}</dt><dd>− Bs {bs(totalEntregado)}</dd></div>}
        {entregaPreviaBs > 0 && <div className="cierre-resumen-nota"><dt>Entrega ya registrada</dt><dd>Bs {bs(entregaPreviaBs)}</dd></div>}
        <div className="cierre-resumen-total"><dt>Queda en el cajón</dt><dd>Bs {bs(totalRestante)}</dd></div>
      </dl>
      {sesionId && <ArqueosDelTurno sesionId={sesionId} />}
      {totalRestante > 0 && <p className="cierre-desglose">{DENOMINACIONES.filter((d) => restantes[String(d)]).map((d) => `${restantes[String(d)]} × Bs ${d}`).join(' · ')}</p>}
      {error && <p role="alert" className="cash-error">{error}</p>}
    </div>
    <footer className="modal-actions">
      <button className="secondary-button" disabled={busy || entregaRegistrada} onClick={() => setPaso(pideEntrega ? 'entrega' : 'conteo')}><ArrowLeft /> Volver</button>
      <button className="primary-button" disabled={busy} onClick={() => void confirmar()}>{busy ? 'Cerrando turno…' : 'Confirmar cierre'}</button>
    </footer>
  </Modal>
}

// ============================================================================
// Supervisión (gerente/admin) — Turno en vivo, Arqueo sorpresa, Gastos pendientes,
// Turnos en revisión, Faltantes.
// ============================================================================

export function SupervisionPanel({ notify, alContar }: { notify: (message: string) => void; alContar?: (total: number) => void }) {
  const [sesion, setSesion] = useState<TurnoSesion | null>(null)
  const [resumen, setResumen] = useState<TurnoResumen | null>(null)
  const [gastos, setGastos] = useState<CajaGastoRecord[]>([])
  const [enRevision, setEnRevision] = useState<TurnoSesion[]>([])
  const [faltantes, setFaltantes] = useState<CajaFaltanteRecord[]>([])
  const [detalleCierre, setDetalleCierre] = useState<Record<string, DetalleCierre>>({})
  const [arqueosVivo, setArqueosVivo] = useState<{ arqueos: ArqueoProgramado[]; ahoraMs: number } | null>(null)
  const [arqueoOpen, setArqueoOpen] = useState(false)
  // Brief Caja-2 B2 — "Pagos por verificar".
  const [estadoBanco, setEstadoBanco] = useState<EstadoBancoQr | null>(null)
  const [pagosPorVerificar, setPagosPorVerificar] = useState<PagoPorVerificar[]>([])
  const [movimientosSinVincular, setMovimientosSinVincular] = useState<MovimientoBancoQr[]>([])

  // Solicitudes de anulación: solo Ness / gerente (app_puede_anular) ven la sección. Se cargan con el
  // mismo ciclo de refresco del panel y un fallo aquí no tumba el resto de la supervisión.
  const [puedeAnular, setPuedeAnular] = useState(false)
  const [anulacionesPendientes, setAnulacionesPendientes] = useState<AnulacionSolicitud[]>([])
  const [anulacionesResueltas, setAnulacionesResueltas] = useState<AnulacionSolicitud[]>([])
  const [cambiosPendientes, setCambiosPendientes] = useState<CambioMetodoSolicitud[]>([])

  const [loadError, setLoadError] = useState('')
  const load = useCallback(async () => {
    try {
    const puede = await anulacionService.puedeAnular().catch(() => false)
    setPuedeAnular(puede)
    if (puede) {
      try {
        const [pendientes, recientes] = await Promise.all([anulacionService.listar('SOLICITADA'), anulacionService.listar(null, 20)])
        setAnulacionesPendientes(pendientes)
        setAnulacionesResueltas(recientes.filter((s) => s.estado !== 'SOLICITADA'))
      } catch { /* la bandeja conserva lo último cargado */ }
      try { setCambiosPendientes(await cambioMetodoService.listar('SOLICITADA', 100)) } catch { /* la bandeja conserva lo último cargado */ }
    }
    const abierta = await turnoService.getSesionAbierta()
    setSesion(abierta)
    const [r, g, rev, f, banco, pagos, movimientos] = await Promise.all([
      abierta ? turnoService.resumen(abierta.id) : Promise.resolve(null),
      turnoService.gastosPendientes(),
      turnoService.turnosEnRevision(),
      turnoService.faltantesPendientes(),
      turnoService.estadoBancoQr(),
      turnoService.pagosPorVerificar(),
      turnoService.movimientosBancoSinVincular(),
    ])
    // Arqueos periódicos del turno en vivo: informativo, un fallo no tumba la supervisión.
    const vivo = abierta ? await Promise.resolve().then(() => turnoService.arqueos(abierta.id)).catch(() => null) : null
    setArqueosVivo(vivo ? { arqueos: vivo.arqueos, ahoraMs: Date.parse(vivo.ahoraServidor) || Date.now() } : null)
    setResumen(r); setGastos(g); setEnRevision(rev); setFaltantes(f)
    setEstadoBanco(banco); setPagosPorVerificar(pagos); setMovimientosSinVincular(movimientos)
    setLoadError('')
    // Cifras de cada cierre en revisión (solo gerente): esperado sale de resumen_turno y el
    // contado del conteo de CIERRE. Si una falla, esa tarjeta muestra "—" sin tumbar el panel.
    const detalles = await Promise.all(rev.map(async (s): Promise<[string, DetalleCierre]> => {
      try {
        const [res, contadoBs, arqueos] = await Promise.all([
          turnoService.resumen(s.id),
          turnoService.conteoCierre(s.id),
          Promise.resolve().then(() => turnoService.arqueos(s.id)).then((r) => r.arqueos).catch((): null => null),
        ])
        return [s.id, { esperadoBs: res.esperadoEfectivoBs, contadoBs, entregadoBs: res.remesasBs, arqueos }]
      } catch { return [s.id, { esperadoBs: null, contadoBs: null, entregadoBs: null, arqueos: null }] }
    }))
    setDetalleCierre(Object.fromEntries(detalles))
    } catch (error) { setLoadError(error instanceof Error ? error.message : 'No se pudo actualizar la supervisión') }
  }, [])
  useCashRefresh(load, 'supervision')
  const totalPendientes = (puedeAnular ? anulacionesPendientes.length + cambiosPendientes.length : 0) + gastos.length + enRevision.length + faltantes.length + pagosPorVerificar.length
  useEffect(() => { alContar?.(totalPendientes) }, [alContar, totalPendientes])

  const resolverGasto = async (id: string, aprobar: boolean, nota?: string): Promise<boolean> => {
    try {
      await turnoService.resolverGasto(id, aprobar, nota)
      notify(aprobar ? 'Gasto aprobado' : 'Gasto rechazado — se generó un faltante para el cajero')
      await load()
      return true
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo resolver el gasto')
      return false
    }
  }
  const aprobarCierre = async (sesionId: string, nota: string): Promise<boolean> => {
    try {
      await turnoService.revisar(sesionId, nota)
      notify('Cierre aprobado')
      await load()
      return true
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo aprobar el cierre')
      return false
    }
  }
  const resolverFaltante = async (id: string, estado: 'REPUESTO' | 'CONDONADO', nota: string): Promise<boolean> => {
    try {
      await turnoService.faltantesResolver(id, estado, nota)
      notify('Faltante resuelto')
      await load()
      return true
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo resolver el faltante')
      return false
    }
  }
  const confirmarArqueo = async (denominaciones: Denominaciones) => {
    if (!sesion) return
    try {
      const result = await turnoService.arqueoSorpresa(sesion.id, denominaciones)
      setArqueoOpen(false)
      notify(`Arqueo sorpresa: esperado Bs ${bs(result.esperadoBs)}, contado Bs ${bs(result.contadoBs)}, diferencia Bs ${bs(result.diferenciaBs)}`)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo registrar el arqueo')
    }
  }

  // Brief Caja-2 B2 — sugerencias con la regla tolerante de Caja ROARI (±2%, mín. Bs 1,
  // ≤10 min); un clic sobre una sugerencia fuerte o débil hace vincular_pago_qr.
  const sugerencias: SugerenciaQr[] = sugerirPagosQr(
    pagosPorVerificar.filter((p) => p.metodo === 'QR').map((p) => ({ ventaPagoId: p.ventaPagoId, montoBs: p.montoBs, creadoEn: p.creadoEn })),
    movimientosSinVincular.map((m) => ({ id: m.id, importeBs: m.importeBs, fechaTransaccion: m.fechaTransaccion })),
  )
  const sugerenciaPara = (ventaPagoId: string) => sugerencias.find((s) => s.pago.ventaPagoId === ventaPagoId)

  const vincular = async (ventaPagoId: string, bancoMovId: string) => {
    try {
      await turnoService.vincularPagoQr(ventaPagoId, bancoMovId)
      notify('Pago vinculado y verificado')
      await load()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo vincular el pago')
    }
  }
  const verificarManual = async (ventaPagoId: string, referencia: string): Promise<boolean> => {
    try {
      await turnoService.verificarPagoManual(ventaPagoId, referencia, true)
      notify('Pago verificado')
      await load()
      return true
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo resolver el pago')
      return false
    }
  }
  const rechazarPago = async (ventaPagoId: string) => {
    try {
      await turnoService.verificarPagoManual(ventaPagoId, null, false)
      notify('Pago rechazado')
      await load()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo resolver el pago')
    }
  }

  const sumaBs = (valores: number[]) => valores.reduce((total, v) => total + v, 0)
  // Una ficha por bandeja, en orden de prioridad. «Cambios de método» la suma su propio PR agregando un elemento.
  const fichas: FichaAccion[] = [
    ...(puedeAnular ? [{ id: 'anulaciones', href: '#bandeja-anulaciones', etiqueta: 'Anulaciones', linea: `Bs ${bs(sumaBs(anulacionesPendientes.map((s) => s.cobrado)))} a devolver`, cantidad: anulacionesPendientes.length, tono: 'danger' as const, icono: Ban }] : []),
    ...(puedeAnular ? [{ id: 'cambios-metodo', href: '#bandeja-cambios-metodo', etiqueta: 'Cambios de método', linea: `Bs ${bs(sumaBs(cambiosPendientes.map((c) => c.montoBs)))} · ${verificadosDe(cambiosPendientes).length} verificados`, cantidad: cambiosPendientes.length, tono: 'teal' as const, icono: Repeat }] : []),
    { id: 'gastos', href: '#bandeja-gastos', etiqueta: 'Gastos', linea: `Bs ${bs(sumaBs(gastos.map((g) => g.montoBs)))}`, cantidad: gastos.length, tono: 'warn', icono: ArrowUpRight },
    { id: 'cierres', href: '#bandeja-cierres', etiqueta: 'Cierres', linea: enRevision.length ? enRevision.map((s) => `Turno #${s.id}`).join(' · ') : 'Sin cierres', cantidad: enRevision.length, tono: 'violeta', icono: Check },
    { id: 'pagos', href: '#bandeja-pagos', etiqueta: 'Pagos por verificar', linea: `Bs ${bs(sumaBs(pagosPorVerificar.filter((p) => p.metodo === 'QR').map((p) => p.montoBs)))} en QR`, cantidad: pagosPorVerificar.length, tono: 'info', icono: QrCode },
    { id: 'faltantes', href: '#bandeja-faltantes', etiqueta: 'Faltantes', linea: `Bs ${bs(sumaBs(faltantes.map((f) => f.montoBs)))}`, cantidad: faltantes.length, tono: 'gris', icono: X },
  ]
  const abrirComprobante = (path: string) => { void turnoService.comprobanteUrl(path).then((url) => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); else notify('No se pudo abrir el comprobante') }) }

  return <div className="turno-pagina supervision-panel">
    {loadError && <p role="alert" className="cash-error">{loadError}. No se pudo actualizar la supervisión.</p>}
    <BandaEnVivo sesion={sesion} resumen={resumen} arqueos={arqueosVivo?.arqueos ?? null} onArqueoSorpresa={() => setArqueoOpen(true)} />
    <RequiereTuAccion fichas={fichas} />
    <div className="supervision-columnas">
      <div className="supervision-principal">
        {puedeAnular && <SolicitudesAnulacionBandeja pendientes={anulacionesPendientes} resueltas={anulacionesResueltas} notify={notify} onResolved={() => void load()} />}
        {puedeAnular && <CambiosMetodoBandeja pendientes={cambiosPendientes} notify={notify} onResolved={() => void load()} />}
        <Bandeja id="bandeja-gastos" clase="bandeja-gastos" marca="#EF9F27" titulo="Gastos por aprobar" subtitulo="Plata que salió del cajón. Si lo rechazas, queda como faltante del cajero." cantidad={gastos.length} tonoChip="warn">
          {gastos.length ? gastos.map((g) => <GastoAprobacionRow key={g.id} gasto={g} onResolver={resolverGasto} onVerComprobante={abrirComprobante} />) : <EstadoVacioBandeja texto="Sin gastos por aprobar." />}
        </Bandeja>
        <Bandeja id="bandeja-cierres" clase="bandeja-cierres" marca="#7F77DD" titulo="Cierres de turno por aprobar" subtitulo="Turnos cuyo conteo no cuadró. Pasan a cerrados cuando los apruebas." cantidad={enRevision.length} tonoChip="info">
          {enRevision.length ? enRevision.map((s) => <CierreAprobacionRow key={s.id} sesion={s} detalle={detalleCierre[s.id]} onAprobar={aprobarCierre} />) : <EstadoVacioBandeja texto="Sin cierres por aprobar." />}
        </Bandeja>
      </div>
      <aside className="supervision-lateral">
        {sesion && arqueosVivo && <ArqueosGerente arqueos={arqueosVivo.arqueos} ahoraMs={arqueosVivo.ahoraMs} />}
        <PagosPorVerificarPanel pagos={pagosPorVerificar} sugerenciaPara={sugerenciaPara} estadoBanco={estadoBanco} movimientos={movimientosSinVincular} onVincular={(pagoId, movId) => void vincular(pagoId, movId)} onVerificar={verificarManual} onRechazar={(pagoId) => void rechazarPago(pagoId)} />
        <Bandeja id="bandeja-faltantes" clase="bandeja-faltantes" marca="#94a3b8" titulo="Faltantes" subtitulo="Diferencias de arqueo y gastos rechazados que el cajero debe reponer." cantidad={faltantes.length}>
          {faltantes.length ? faltantes.map((f) => <FaltanteRow key={f.id} faltante={f} onResolver={resolverFaltante} />) : <EstadoVacioBandeja texto="Sin faltantes pendientes." />}
        </Bandeja>
        {featureFlags.supabase && <CajaAlmacenEnEspera compacto />}
      </aside>
    </div>

    {arqueoOpen && <CerrarTurnoModal onClose={() => setArqueoOpen(false)} onConfirm={(denominaciones) => confirmarArqueo(denominaciones)} />}
  </div>
}

// ============================================================================
// Modo mock — flujo simple de siempre (sin turno de cajero). Sin cambios respecto
// del CashPage.tsx anterior a este brief.
// ============================================================================

function MockCashPage({ notify, canCloseCash = true }: { notify: (message: string) => void; canCloseCash?: boolean }) {
  const [sessions, setSessions] = useState<CashSessionRecord[]>([])
  const [opening, setOpening] = useState(false)
  const [closing, setClosing] = useState<CashSessionRecord | null>(null)
  const [movementOpen, setMovementOpen] = useState<'income' | 'expense' | null>(null)
  const { refresh: refreshCashSession } = useCashSession()
  const load = () => cashService.list().then(setSessions)
  useEffect(() => { void load() }, [])
  const active = sessions.find((session) => session.status === 'open')
  const expected = active ? cashService.expected(active) : 0
  const byMethod = active?.movements.reduce((result, movement) => ({ ...result, [movement.method]: (result[movement.method] || 0) + (movement.type === 'income' ? movement.amountCents : -movement.amountCents) }), {} as Record<string,number>) ?? {}
  const open = async (amount: number) => {
    await sensitiveOperations.execute('open_cash','Caja Tienda',()=>cashService.open(amount))
    setOpening(false)
    await load()
    await refreshCashSession()
    notify('Sesión de caja abierta en modo mock')
  }
  const close = async (counted: number) => {
    if (!closing) return
    try {
      await sensitiveOperations.execute('close_cash',closing.id,()=>cashService.close(closing.id, counted))
      setClosing(null)
      await load()
      await refreshCashSession()
      notify('Cierre guardado en historial local')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo cerrar la caja')
    }
  }
  const movement = async (type: 'income' | 'expense', amountCents: number, method: 'cash' | 'qr' | 'transfer', note: string) => {
    if (!active) return
    await cashService.addMovement(active.id, type, method, amountCents, note)
    setMovementOpen(null)
    await load()
    notify(`${type==='income'?'Ingreso':'Egreso'} registrado`)
  }
  return <FeatureShell eyebrow="CONTROL DE CAJA" title="Caja" subtitle="Apertura, movimientos y cierre exclusivamente simulados">{active ? <div className="cash-layout"><section className="cash-hero"><div><span>SESIÓN ACTIVA</span><h2>{active.register}</h2><p>Abierta {new Date(active.openedAt).toLocaleString('es-BO')}</p></div><WalletCards /><footer><span>Efectivo esperado</span><strong>{formatMoney(money(expected))}</strong></footer></section><section className="cash-methods"><h3>Resumen por método</h3>{[['cash','Efectivo'],['qr','QR'],['transfer','Transferencia']].map(([key,label])=><div key={key}><span>{label}</span><strong>{formatMoney(money(byMethod[key] || 0))}</strong></div>)}</section><section className="cash-movements"><header><h3>Movimientos</h3><div><button onClick={()=>setMovementOpen('income')}><ArrowDownLeft /> Ingreso</button><button onClick={()=>setMovementOpen('expense')}><ArrowUpRight /> Egreso</button></div></header>{active.movements.length ? active.movements.map((movement)=><div key={movement.id}><span>{movement.note}</span><b>{movement.type==='expense'?'− ':''}{formatMoney(money(movement.amountCents))}</b></div>) : <FeatureState type="empty" text="Sin movimientos en esta sesión" />}</section><button className="close-cash-button" disabled={!canCloseCash} title={canCloseCash?undefined:'Solo un administrador puede cerrar caja'} onClick={()=>setClosing(active)}><LockKeyhole /> Cerrar caja</button></div> : <div className="cash-empty"><div><WalletCards /></div><h2>No hay una sesión activa</h2><p>Selecciona una caja e ingresa el fondo inicial para comenzar.</p><button className="primary-button" onClick={()=>setOpening(true)}>Abrir Caja Tienda</button></div>}{opening && <OpenCashModal onClose={()=>setOpening(false)} onOpen={open}/>} {closing && <CloseCashModal session={closing} expected={cashService.expected(closing)} byMethod={byMethod} onClose={()=>setClosing(null)} onConfirm={close}/>}{movementOpen && <MovementModal type={movementOpen} onClose={()=>setMovementOpen(null)} onConfirm={(amount,method,note)=>movement(movementOpen,amount,method,note)}/>}<section className="cash-history"><h3>Historial</h3>{sessions.filter((s)=>s.status==='closed').map((session)=><div key={session.id}><span>{session.register}<small>{new Date(session.closedAt!).toLocaleString('es-BO')}</small></span><b>{formatMoney(money(session.countedCents || 0))}</b></div>)}</section></FeatureShell>
}

function OpenCashModal({onClose,onOpen}:{onClose:()=>void;onOpen:(amount:number)=>void}) { const [amount,setAmount]=useState(50000); return <Modal title="Abrir caja" subtitle="No se registrará dinero real" onClose={onClose}><div className="modal-body form-grid"><label className="full">Caja<select><option>Caja 01 · Sucursal Central</option></select></label><label className="full">Monto inicial (Bs)<NumberField autoFocus min={0} value={amount/100} onCommit={(bs)=>setAmount(Math.round(bs*100))}/></label></div><footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button" onClick={()=>onOpen(amount)}>Confirmar apertura</button></footer></Modal> }

function CloseCashModal({session,expected,byMethod,onClose,onConfirm}:{session:CashSessionRecord;expected:number;byMethod:Record<string,number>;onClose:()=>void;onConfirm:(amount:number)=>void}) {
  const [counted,setCounted]=useState(0)
  const [touched,setTouched]=useState(false)
  const difference=counted-expected
  return <Modal title="Cerrar caja" subtitle={session.register} onClose={onClose}><div className="modal-body close-summary">
    <div><span>Efectivo esperado</span><strong>{formatMoney(money(expected))}</strong><small>QR {formatMoney(money(byMethod.qr||0))} · Transferencia {formatMoney(money(byMethod.transfer||0))} — no se cuentan en el cajón</small></div>
    <label>Efectivo contado (Bs)<NumberField autoFocus min={0} value={counted/100} onCommit={(bs)=>{setCounted(Math.round(bs*100));setTouched(true)}}/></label>
    {touched && <div className={difference===0?'balanced':difference>0?'surplus':'shortage'}><Calculator/><span>{difference===0?'Caja cuadrada':difference>0?'Sobrante':'Faltante'}</span><strong>{formatMoney(money(Math.abs(difference)))}</strong></div>}
  </div><footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button" onClick={()=>confirm('¿Confirmar cierre de caja mock?')&&onConfirm(counted)}>Confirmar cierre</button></footer></Modal>
}

function MovementModal({type,onClose,onConfirm}:{type:'income'|'expense';onClose:()=>void;onConfirm:(amountCents:number,method:'cash'|'qr'|'transfer',note:string)=>void}) {
  const [amount,setAmount]=useState(0)
  const [method,setMethod]=useState<'cash'|'qr'|'transfer'>('cash')
  const [note,setNote]=useState('')
  const valid = amount > 0
  return <Modal title={type==='income'?'Registrar ingreso':'Registrar egreso'} onClose={onClose}><div className="modal-body form-grid">
    <label className="full">Monto (Bs)<NumberField autoFocus min={0} step={0.01} value={amount/100} onCommit={(bs)=>setAmount(Math.round(bs*100))}/></label>
    <label className="full">Método<select value={method} onChange={(e)=>setMethod(e.target.value as 'cash'|'qr'|'transfer')}><option value="cash">Efectivo</option><option value="qr">QR</option><option value="transfer">Transferencia</option></select></label>
    <label className="full">Motivo<input type="text" value={note} onChange={(e)=>setNote(e.target.value)} placeholder={type==='income'?'Motivo del ingreso':'Motivo del egreso'}/></label>
  </div><footer className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button" disabled={!valid} onClick={()=>onConfirm(amount,method,note)}>Confirmar</button></footer></Modal>
}
