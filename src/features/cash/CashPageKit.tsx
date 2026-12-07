import { ArrowDownLeft, ArrowUpRight, RefreshCw, Wallet } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { AuthSession } from '../../application/auth/AuthSessionProvider'
import { hasPermission } from '../../application/auth/AuthSessionProvider'
import type { AnulacionSolicitud, ArqueoProgramado, Denominaciones, TurnoMovimiento, TurnoResumen, TurnoSesion, TurnoTicket } from '../../application/shared/models'
import { CajaAlmacenEnEspera } from '../../components/CajaAlmacenEnEspera'
import { denominacionesTotal } from '../../components/DenominationCount'
import { LegacyBlock } from '../../components/LegacyBlock'
import { Modal } from '../../components/Modal'
import { useEsEncargado } from '../../components/useCobroDestino'
import { VentaTicket } from '../../components/VentaTicket'
import { featureFlags } from '../../config/featureFlags'
import { useCashSession } from '../../context/CashSessionContext'
import { anulacionService, authSessionProvider, turnoService, ventaDirectaService } from '../../infrastructure/services'
import type { VtdPendienteCierre } from '../../infrastructure/supabase/TurnoRepository.supabase'
import { AuditDialog, Button, CajaView, EmptyState, PageHeader, Segmented, countTotal, formatDateTime, type CajaTab, type CashCounts, type ChargeFilter, type RequestFilter, type RequestStatus } from '../../ui'
import { ActividadTurno } from './ActividadTurno'
import { MENSAJE_SIN_ARQUEO_PENDIENTE } from './arqueos/ArqueoPeriodicoModal'
import { ArqueosGerente } from './arqueos/ArqueosTurnoVistas'
import { formatoCuentaRegresiva } from './arqueos/arqueoUi'
import { useArqueoPendiente } from './arqueos/useArqueoPendiente'
import { CajaComprobantes } from './CajaComprobantes'
import { BLOQUEO_VTD, CierreGerenteModal, HINTS, MovimientoTurnoModal, SupervisionPanel } from './CashPage'
import { cashStage, centavos, toAuditView, toBreakdown, toCharges, toDenominaciones, toRequests } from './cashKitMappers'
import { CierreTurnoKit } from './CierreTurnoKit'
import { MockCashPageKit } from './MockCashPageKit'
import { MisSolicitudesAnulacion } from './SolicitudesAnulacion'
import type { AccionTurno } from './TurnoBand'
import { useCashRefresh } from './useCashRefresh'
import { usePendientesSupervision } from './usePendientesSupervision'
import { VentaDetalleModal } from './VentaDetalleModal'

export interface CashPageKitProps {
  notify: (message: string) => void
  canCloseCash?: boolean
  onGoVenta: () => void
  onGoVentaDirecta: () => void
}

/** Caja con las vistas del kit. Mismos datos y servicios que `CashPage`. */
export function CashPageKit(props: CashPageKitProps) {
  if (!featureFlags.supabase) return <MockCashPageKit {...props} />
  return <TurnoCashPageKit {...props} />
}

const CAJA = { name: 'Caja Tienda', branch: 'Sucursal Central', available: true }

function TurnoCashPageKit({ notify, onGoVenta, onGoVentaDirecta }: CashPageKitProps) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [sesion, setSesion] = useState<TurnoSesion | null | 'loading'>('loading')
  const [loadError, setLoadError] = useState('')
  const [vista, setVista] = useState<'mi-turno' | 'supervision'>('mi-turno')
  const [pendientes, setPendientes] = useState(0)
  const { refresh: refreshCashSession } = useCashSession()
  const puedeSupervisar = hasPermission(session, 'cash_supervise')
  usePendientesSupervision(puedeSupervisar && vista !== 'supervision', setPendientes)

  const load = useCallback(async () => {
    try { setSesion(await turnoService.getSesionAbierta()); setLoadError('') }
    catch (error) { setLoadError(error instanceof Error ? error.message : 'No se pudo consultar el turno') }
  }, [])
  useEffect(() => { void authSessionProvider.getSession().then(setSession) }, [])
  useCashRefresh(load, 'seller-turno')
  const recargarTodo = async () => { await load(); await refreshCashSession() }

  const perfil = puedeSupervisar ? 'Vista de administración' : 'Mi turno de caja'
  const turnoAjeno = sesion !== 'loading' && !!sesion?.cajeroId && sesion.cajeroId !== session?.user.id && !puedeSupervisar

  return <>
    {puedeSupervisar && <Segmented label="Vistas de caja" value={vista} onChange={setVista} items={[
      { key: 'mi-turno', label: 'Mi turno' },
      { key: 'supervision', label: 'Supervisión', count: pendientes || undefined },
    ]} />}
    {loadError && <p role="alert">{loadError} <Button size="sm" onClick={() => void load()}>Reintentar</Button></p>}
    {vista === 'supervision' && puedeSupervisar
      ? <><PageHeader title="Caja" description="Supervisión" /><LegacyBlock className="cash-workspace"><SupervisionPanel notify={notify} alContar={setPendientes} /></LegacyBlock></>
      : sesion === 'loading'
        ? <><PageHeader title="Caja" description={perfil} /><p role="status">Cargando turno…</p></>
        : turnoAjeno
          ? <><PageHeader title="Caja" description={perfil} /><EmptyState icon={Wallet} title="Caja ocupada" description="Esta caja tiene el turno de otro cajero. Espera el relevo para abrir tu turno." /></>
          : sesion
            ? <TurnoAbierto key={sesion.id} sesion={sesion} perfil={perfil} verFondo={puedeSupervisar} notify={notify} onClosed={recargarTodo} onGoVenta={onGoVenta} onGoVentaDirecta={onGoVentaDirecta} />
            : <Apertura perfil={perfil} notify={notify} onOpened={recargarTodo} onGoVenta={onGoVenta} onGoVentaDirecta={onGoVentaDirecta} />}
  </>
}

/** Props de CajaView que no aplican mientras no hay turno abierto. */
const SIN_TURNO = {
  tab: 'charges' as const, onTab: () => undefined, charges: [], chargeFilter: 'all' as const, onChargeFilter: () => undefined,
  methodFilter: 'all', onMethodFilter: () => undefined, methodOptions: [], onOpenCharge: () => undefined,
  requests: [], requestFilter: 'all' as const, onRequestFilter: () => undefined, requestStatus: 'all' as const, onRequestStatus: () => undefined, onOpenRequest: () => undefined,
}

function Apertura({ perfil, notify, onOpened, onGoVenta, onGoVentaDirecta }: { perfil: string; notify: (m: string) => void; onOpened: () => Promise<void>; onGoVenta: () => void; onGoVentaDirecta: () => void }) {
  const [declarando, setDeclarando] = useState(false)
  const [conteo, setConteo] = useState<CashCounts>({})
  const [enCero, setEnCero] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [entregadoPor, setEntregadoPor] = useState<string | null>(null)
  useEffect(() => { void turnoService.getUltimaSesionCerrada().then((h) => setEntregadoPor(h?.entregadoPor ?? null)) }, [])
  const puedeAbrir = countTotal(conteo) > 0 || enCero
  const abrir = async () => {
    if (busy || !puedeAbrir) return
    setBusy(true)
    setError('')
    try {
      await turnoService.abrir(toDenominaciones(conteo))
      await onOpened()
      notify('Turno abierto')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo abrir el turno')
    } finally {
      setBusy(false)
    }
  }
  return <CajaView {...SIN_TURNO} profileLabel={perfil} stage={cashStage(false, declarando)} register={CAJA} onDeclare={() => setDeclarando(true)}
    onGoVenta={onGoVenta} onGoVentaDirecta={onGoVentaDirecta}
    opening={{
      counts: conteo, onCount: (d, q) => setConteo((c) => ({ ...c, [d]: q })), drawerEmpty: enCero, onDrawerEmpty: setEnCero,
      canSubmit: puedeAbrir, busy, error: error || undefined, note: entregadoPor ? `Recibes la caja de ${entregadoPor}.` : undefined,
      onCancel: () => setDeclarando(false), onSubmit: () => void abrir(),
    }} />
}

function TurnoAbierto({ sesion, perfil, verFondo, notify, onClosed, onGoVenta, onGoVentaDirecta }: {
  sesion: TurnoSesion; perfil: string; verFondo: boolean; notify: (m: string) => void; onClosed: () => Promise<void>; onGoVenta: () => void; onGoVentaDirecta: () => void
}) {
  const esEncargado = useEsEncargado()
  const pendiente = useArqueoPendiente()
  const [resumen, setResumen] = useState<TurnoResumen | null>(null)
  const [tickets, setTickets] = useState<TurnoTicket[]>([])
  const [movimientos, setMovimientos] = useState<TurnoMovimiento[]>([])
  const [arqueos, setArqueos] = useState<{ arqueos: ArqueoProgramado[]; ahoraMs: number } | null>(null)
  const [misSolicitudes, setMisSolicitudes] = useState<AnulacionSolicitud[]>([])
  const [loadError, setLoadError] = useState('')

  const [tab, setTab] = useState<CajaTab>('charges')
  const [tipo, setTipo] = useState<ChargeFilter>('all')
  const [metodo, setMetodo] = useState('all')
  const [tipoSolicitud, setTipoSolicitud] = useState<RequestFilter>('all')
  const [estadoSolicitud, setEstadoSolicitud] = useState<'all' | RequestStatus>('all')

  const [movimiento, setMovimiento] = useState<AccionTurno | null>(null)
  const [cierre, setCierre] = useState<{ aviso?: string } | null>(null)
  const [cierreGerente, setCierreGerente] = useState<{ denominaciones: Denominaciones; cajonVacio: boolean; mensaje: string } | null>(null)
  const [resultado, setResultado] = useState<{ estado: string; pendientes?: VtdPendienteCierre[] } | null>(null)
  const [detalleVentaId, setDetalleVentaId] = useState<string | null>(null)
  const [reimprimirId, setReimprimirId] = useState<string | null>(null)

  const [arqueando, setArqueando] = useState<{ numero: number; tarde: boolean } | null>(null)
  const [conteoArqueo, setConteoArqueo] = useState<CashCounts>({})
  const [arqueoEnCero, setArqueoEnCero] = useState(false)
  const [enviandoArqueo, setEnviandoArqueo] = useState(false)
  const [errorArqueo, setErrorArqueo] = useState('')

  const load = useCallback(async () => {
    try {
      const [r, t, m] = await Promise.all([turnoService.resumen(sesion.id), turnoService.misTickets(sesion.id), turnoService.movimientos(sesion.id)])
      setResumen(r); setTickets(t); setMovimientos(m); setLoadError('')
    } catch (error) { setLoadError(error instanceof Error ? error.message : 'No se pudo actualizar el turno') }
    // Informativos: un fallo conserva lo último cargado.
    try {
      const a = await turnoService.arqueos(sesion.id)
      setArqueos({ arqueos: a.arqueos, ahoraMs: Date.parse(a.ahoraServidor) || Date.now() })
    } catch { /* sin arqueos */ }
    try {
      const puede = await anulacionService.puedeAnular().catch(() => false)
      setMisSolicitudes(puede ? [] : await anulacionService.listar(null, 20))
    } catch { /* sin solicitudes */ }
  }, [sesion.id])
  useCashRefresh(load, sesion.id)

  const registrarMovimiento = async (subtipo: AccionTurno, montoBs: number, motivo: string, comprobantePath?: string, idempotencyKey?: string) => {
    try {
      await turnoService.registrarMovimiento({ sesionId: sesion.id, subtipo, montoBs, motivo, comprobantePath, idempotencyKey })
      setMovimiento(null)
      notify(subtipo === 'GASTO' ? 'Gasto registrado' : subtipo === 'REMESA' ? 'Remesa registrada' : 'Inyección registrada')
      await load()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo registrar el movimiento')
      throw error
    }
  }

  // El aviso va dentro del diálogo: un toast quedaría detrás de él.
  const abrirCierre = async () => {
    let aviso: string | undefined
    try {
      const abiertas = await ventaDirectaService.listAbiertas(sesion.id)
      if (abiertas.length) aviso = `Hay ${abiertas.length} venta(s) directa(s) pendientes. Resuélvelas en "Operaciones en espera de Almacén" antes de cerrar.`
    } catch { /* aviso informativo: no impide intentar el cierre */ }
    setCierre({ aviso })
  }
  const registrarEntrega = async (montoBs: number, motivo: string, idempotencyKey: string) => {
    await turnoService.registrarMovimiento({ sesionId: sesion.id, subtipo: 'REMESA', montoBs, motivo, idempotencyKey })
    await load()
  }
  // Los errores se relanzan para que el diálogo los muestre.
  const confirmarCierre = async (denominaciones: Denominaciones, cajonVacio: boolean) => {
    try {
      const r = await turnoService.cerrar(sesion.id, denominaciones, cajonVacio)
      setCierre(null)
      setResultado({ estado: r.estado })
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : 'No se pudo cerrar el turno'
      if (esEncargado && BLOQUEO_VTD.test(mensaje)) {
        setCierre(null)
        setCierreGerente({ denominaciones, cajonVacio, mensaje })
        return
      }
      throw new Error(mensaje, { cause: error })
    }
  }
  const confirmarCierreGerente = async (motivo: string) => {
    if (!cierreGerente) return
    const r = await turnoService.cerrarGerente(sesion.id, cierreGerente.denominaciones, motivo, cierreGerente.cajonVacio)
    setCierreGerente(null)
    setResultado({ estado: r.estado, pendientes: r.pendientes })
  }
  const terminar = () => { setResultado(null); void onClosed() }

  const abrirArqueo = () => {
    if (!pendiente.arqueo) return
    setConteoArqueo({}); setArqueoEnCero(false); setErrorArqueo('')
    setArqueando({ numero: pendiente.arqueo.numero, tarde: pendiente.estado === 'fuera_de_hora' })
  }
  const registrarArqueo = async () => {
    if (enviandoArqueo) return
    setEnviandoArqueo(true)
    setErrorArqueo('')
    try {
      const r = await pendiente.registrar(toDenominaciones(conteoArqueo))
      setArqueando(null)
      notify(`Arqueo ${r.numero} registrado${r.estado === 'CUMPLIDO_TARDE' ? ' · fuera de hora' : ''}`)
      await load()
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : 'No se pudo registrar el arqueo'
      if (mensaje.includes(MENSAJE_SIN_ARQUEO_PENDIENTE)) { await pendiente.refrescar(); setArqueando(null); await load() }
      else setErrorArqueo(mensaje)
    } finally {
      setEnviandoArqueo(false)
    }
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
  const verComprobante = (path: string) => { void turnoService.comprobanteUrl(path).then((url) => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); else notify('No se pudo abrir el comprobante') }) }

  const cobros = toCharges(movimientos, tickets, misSolicitudes)
  const solicitudes = toRequests(misSolicitudes)
  // `esperadoEfectivoBs` llega null para el cajero (conteo ciego); además solo se pinta a quien supervisa.
  const totales = verFondo && resumen?.esperadoEfectivoBs != null
    ? [{ label: 'Efectivo esperado', amount: centavos(resumen.esperadoEfectivoBs) }, ...(resumen.diferenciaRelevoBs ? [{ label: 'Diferencia de relevo', amount: centavos(resumen.diferenciaRelevoBs) }] : [])]
    : undefined

  return <>
    {loadError && <p role="alert">{loadError}. Los datos visibles pueden estar desactualizados.</p>}
    <CajaView
      profileLabel={perfil}
      headerExtra={<Button icon={RefreshCw} onClick={() => void load()}>Actualizar</Button>}
      stage={cashStage(true, false)}
      register={CAJA}
      onDeclare={() => undefined}
      shift={{
        registerName: sesion.cajaNombre,
        openedLabel: `Abierta el ${formatDateTime(new Date(sesion.abiertaEn))}${sesion.abiertaPor ? ` por ${sesion.abiertaPor}` : ''}`,
        number: `#${sesion.id}`,
        openingFund: verFondo || esEncargado ? centavos(sesion.aperturaBs) : undefined,
      }}
      onCloseShift={() => void abrirCierre()}
      turnActions={<>
        <Button variant="onDark" icon={ArrowUpRight} title={HINTS.gasto.text} onClick={() => setMovimiento('GASTO')}>Registrar gasto</Button>
        <Button variant="onDark" icon={ArrowUpRight} title={HINTS.remesa.text} onClick={() => setMovimiento('REMESA')}>Remesa</Button>
        <Button variant="onDark" icon={ArrowDownLeft} title={HINTS.inyeccion.text} onClick={() => setMovimiento('INYECCION')}>Inyección</Button>
      </>}
      methodTotals={totales}
      breakdown={resumen ? toBreakdown(resumen) : undefined}
      audits={arqueos?.arqueos.map((a) => toAuditView(a, arqueos.ahoraMs, verFondo))}
      dueAudit={pendiente.arqueo && pendiente.estado !== 'nada' ? { number: pendiente.arqueo.numero, of: pendiente.total, late: pendiente.estado === 'fuera_de_hora' } : undefined}
      auditTimer={pendiente.estado === 'pendiente' ? `Quedan ${formatoCuentaRegresiva(pendiente.restanteMs ?? 0)}` : undefined}
      onRegisterAudit={abrirArqueo}
      tab={tab} onTab={setTab}
      charges={cobros.filter((c) => (tipo === 'all' || c.kind === tipo) && (metodo === 'all' || c.method === metodo))}
      chargeFilter={tipo} onChargeFilter={setTipo}
      methodFilter={metodo} onMethodFilter={setMetodo}
      methodOptions={[{ value: 'all', label: 'Todos los métodos' }, ...[...new Set(cobros.map((c) => c.method))].map((m) => ({ value: m, label: m }))]}
      onOpenCharge={(id) => {
        const ventaId = movimientos.find((m) => m.id === id)?.ventaId
        if (ventaId) setDetalleVentaId(ventaId)
        else notify('Este cobro no tiene productos que mostrar')
      }}
      onGoVenta={onGoVenta} onGoVentaDirecta={onGoVentaDirecta}
      requests={solicitudes.filter((r) => (tipoSolicitud === 'all' || r.type === tipoSolicitud) && (estadoSolicitud === 'all' || r.status === estadoSolicitud))}
      requestFilter={tipoSolicitud} onRequestFilter={setTipoSolicitud}
      requestStatus={estadoSolicitud} onRequestStatus={setEstadoSolicitud}
      onOpenRequest={(id) => { const s = misSolicitudes.find((x) => x.id === id); if (s) setDetalleVentaId(s.ventaId) }}
    />

    <LegacyBlock className="cash-workspace">
      <div className="turno-pagina">
        <ActividadTurno movimientos={movimientos} tickets={tickets} puedeMoverArqueo={esEncargado && sesion.estado === 'ABIERTA'} hints={HINTS}
          onVerProductos={setDetalleVentaId} onReimprimir={setReimprimirId} onVerComprobante={verComprobante} onAlternarArqueo={(m) => void alternarFueraDeArqueo(m)} />
        {verFondo && arqueos && <ArqueosGerente arqueos={arqueos.arqueos} ahoraMs={arqueos.ahoraMs} />}
        <MisSolicitudesAnulacion solicitudes={misSolicitudes} notify={notify} onChanged={() => void load()} />
        <CajaComprobantes sessionId={sesion.id} />
        <CajaAlmacenEnEspera compacto />
      </div>
    </LegacyBlock>

    {arqueando && <AuditDialog open onClose={() => { if (!enviandoArqueo) setArqueando(null) }} number={arqueando.numero} late={arqueando.tarde}
      counts={conteoArqueo} onCount={(d, q) => setConteoArqueo((c) => ({ ...c, [d]: q }))} drawerEmpty={arqueoEnCero} onDrawerEmpty={setArqueoEnCero}
      canSubmit={countTotal(conteoArqueo) > 0 || arqueoEnCero} busy={enviandoArqueo} error={errorArqueo || undefined} onSubmit={() => void registrarArqueo()} />}
    {cierre && <CierreTurnoKit aviso={cierre.aviso} onClose={() => setCierre(null)} onConfirm={confirmarCierre} entrega={{ sesionId: sesion.id, registrar: registrarEntrega }} />}
    {movimiento && <MovimientoTurnoModal tipo={movimiento} sesionId={sesion.id} onClose={() => setMovimiento(null)} onConfirm={registrarMovimiento} />}
    {cierreGerente && <CierreGerenteModal mensaje={cierreGerente.mensaje} contadoBs={denominacionesTotal(cierreGerente.denominaciones)} onClose={() => setCierreGerente(null)} onConfirm={confirmarCierreGerente} />}
    {resultado && <Modal className="cash-dialog" title={resultado.estado === 'CERRADA' ? 'Turno cerrado' : 'Turno enviado a revisión'} onClose={terminar}>
      <div className="success-state"><span>✓</span><h3>{resultado.estado === 'CERRADA' ? 'Turno cerrado' : 'Turno enviado a revisión del gerente'}</h3></div>
      {!!resultado.pendientes?.length && <div className="modal-body">
        <p>Estas ventas directas quedan en «Operaciones en espera de Almacén» para que un cajero o gerente las resuelva:</p>
        <ul aria-label="VTD pendientes">{resultado.pendientes.map((p) => <li key={p.ventaId}>{p.numero ?? `Venta ${p.ventaId}`} · Bs {p.totalBs.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</li>)}</ul>
      </div>}
      <footer className="modal-actions"><button className="primary-button full-button" onClick={terminar}>Aceptar</button></footer>
    </Modal>}
    {reimprimirId && <VentaTicket id={reimprimirId} onClose={() => setReimprimirId(null)} />}
    {detalleVentaId && <VentaDetalleModal key={detalleVentaId} id={detalleVentaId} notify={notify} onChanged={() => void load()} onClose={() => setDetalleVentaId(null)} />}
  </>
}
