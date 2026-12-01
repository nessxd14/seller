import { Ban, MoreHorizontal, Repeat, Search } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { CambioMetodoSolicitud, TurnoMovimiento, TurnoTicket } from '../../application/shared/models'
import { estadoMenuCambio } from '../../domain/cash/cambioMetodo'
import type { TicketCambioMetodo } from './CambioMetodoModal'
import { InfoHint } from '../../components/InfoHint'
import { pisoRepository } from '../../infrastructure/services'
import { MetodosIconos, TipoIcono, type PagoVisual } from './ui/CajaIconos'
import { TIPOS_CAJA, tipoCajaDe, type TipoCajaId } from './ui/iconosCaja'
import { PanelHeader } from './ui/PanelHeader'
import { ESPERA_QR_MIN } from '../../domain/cash/qrBanco'

const bs = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })

const PAGINA = 15
const PAGINA_EXTRA = 25

export type FiltroId = 'TODOS' | 'VENTA' | 'ANTICIPO' | 'GASTO' | 'REMESA' | 'INYECCION' | 'ANULACION' | 'SALDO_FAVOR' | 'ACREEDOR'

// Mismo criterio de filtrado de siempre; ahora cada filtro lleva el icono de su tipo.
const FILTROS: { id: FiltroId; label: string; tipo?: TipoCajaId; incluye: (m: TurnoMovimiento) => boolean }[] = [
  { id: 'TODOS', label: 'Todo', incluye: () => true },
  { id: 'VENTA', label: 'Ventas', tipo: 'VENTA', incluye: (m) => m.tipo === 'VENTA' },
  { id: 'ANTICIPO', label: 'Cobros', tipo: 'COBRO', incluye: (m) => m.tipo === 'ANTICIPO' },
  { id: 'GASTO', label: 'Gastos', tipo: 'GASTO', incluye: (m) => m.subtipo === 'GASTO' },
  { id: 'REMESA', label: 'Remesas', tipo: 'REMESA', incluye: (m) => m.subtipo === 'REMESA' },
  { id: 'INYECCION', label: 'Inyecciones', tipo: 'INYECCION', incluye: (m) => m.subtipo === 'INYECCION' },
  { id: 'ANULACION', label: 'Anulaciones', tipo: 'ANULACION', incluye: (m) => m.tipo === 'ANULACION' },
  { id: 'SALDO_FAVOR', label: 'Saldo a favor', tipo: 'SALDO', incluye: (m) => m.tipo === 'SALDO_FAVOR' || m.tipo === 'SALDO_REVERTIDO' },
  { id: 'ACREEDOR', label: 'Clientes con saldo', incluye: (m) => !!m.clienteAcreedor },
]

/** Filtro que corresponde al clic sobre el icono de un tipo. */
export const FILTRO_DE_TIPO: Record<TipoCajaId, FiltroId> = { VENTA: 'VENTA', VTD: 'VENTA', COBRO: 'ANTICIPO', GASTO: 'GASTO', REMESA: 'REMESA', INYECCION: 'INYECCION', ANULACION: 'ANULACION', SALDO: 'SALDO_FAVOR', CAMBIO_METODO: 'TODOS' }

const esSalida = (m: TurnoMovimiento) => m.tipo === 'EGRESO' || m.tipo === 'ANULACION'

type Pista = { title: string; text: string }
interface Hints { anulacion: Pista; fueraArqueo: Pista; vta?: Pista; vtd?: Pista; anticipos?: Pista; gasto?: Pista; remesa?: Pista; inyeccion?: Pista }

const pistaDelTipo = (tipo: TipoCajaId, hints: Hints): string | undefined => ({
  ANULACION: hints.anulacion, GASTO: hints.gasto, REMESA: hints.remesa, INYECCION: hints.inyeccion, VENTA: hints.vta, VTD: hints.vtd, COBRO: hints.anticipos,
} as Partial<Record<TipoCajaId, Pista | undefined>>)[tipo]?.text

/** Menú «⋯» de una fila: un solo botón con las acciones del movimiento. */
function MenuFila({ etiqueta, children }: { etiqueta: string; children: (cerrar: () => void) => ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAbierto(false) }
    const tecla = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla) }
  }, [abierto])
  return <div className="menu-fila" ref={raiz}>
    <button type="button" className="menu-fila-boton" aria-label={etiqueta} aria-haspopup="menu" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}><MoreHorizontal aria-hidden="true" /></button>
    {abierto && <div className="menu-fila-lista" role="menu">{children(() => setAbierto(false))}</div>}
  </div>
}

/**
 * "Actividad del turno": tabla compacta (hora · tipo · detalle en dos líneas · método · importe)
 * con un menú «⋯» por fila. Muestra los últimos 15 y crece con "Ver más". El icono del tipo
 * filtra la lista por ese tipo; el buscador filtra del lado del cliente sobre lo ya cargado.
 */
export function ActividadTurno({ movimientos, tickets, puedeMoverArqueo, hints, sesionEstado = 'ABIERTA', solicitudesCambio = [], onCambiarMetodo, onAnular, puedeAnular = false, onVerProductos, onReimprimir, onVerComprobante, onAlternarArqueo }: {
  movimientos: TurnoMovimiento[]
  tickets: TurnoTicket[]
  puedeMoverArqueo: boolean
  hints: Hints
  /** Estado del turno de la lista: con turno cerrado «Cambiar método de pago…» queda deshabilitado. */
  sesionEstado?: string
  /** Solicitudes de cambio de método (las SOLICITADAS marcan la fila y bloquean otra). Sin `onCambiarMetodo` no hay entrada. */
  solicitudesCambio?: CambioMetodoSolicitud[]
  onCambiarMetodo?: (ticket: TicketCambioMetodo) => void
  /** «Solicitar anulación…» (o «Anular venta…» para Ness/gerente): abre el modal de anulación sin pasar por «Ver productos». */
  onAnular?: (venta: { ventaId: string; numero: string | null; totalBs: number; cobradoBs: number }) => void
  puedeAnular?: boolean
  onVerProductos: (ventaId: string) => void
  onReimprimir: (ventaId: string) => void
  onVerComprobante: (path: string) => void
  onAlternarArqueo: (m: TurnoMovimiento) => void
}) {
  const [filtro, setFiltro] = useState<FiltroId>('TODOS')
  const [limite, setLimite] = useState(PAGINA)
  const [busqueda, setBusqueda] = useState('')
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set())

  const activo = FILTROS.find((f) => f.id === filtro) ?? FILTROS[0]
  const termino = busqueda.trim().toLowerCase()
  const coincide = (m: TurnoMovimiento) => !termino || [m.documento, m.clienteNombre].some((campo) => campo?.toLowerCase().includes(termino))
  const filtrados = movimientos.filter(activo.incluye).filter(coincide)
  const visibles = filtrados.slice(0, limite)
  const restantes = filtrados.length - visibles.length
  const metodosDeTicket = new Map(tickets.map((t) => [t.ventaId, t.metodos] as const))
  const cambiosAbiertos = new Set(solicitudesCambio.filter((c) => c.estado === 'SOLICITADA').map((c) => c.ventaId))
  const pagosAbiertos = new Set(solicitudesCambio.filter((c) => c.estado === 'SOLICITADA').map((c) => c.ventaPagoId))
  const contadores = FILTROS.map((f) => ({ ...f, total: movimientos.filter(f.incluye).length })).filter((f) => f.id === 'TODOS' || f.total > 0 || f.id === filtro)

  const pagosDe = (m: TurnoMovimiento): PagoVisual[] => {
    const metodos = m.tipo === 'VENTA' && m.ventaId ? metodosDeTicket.get(m.ventaId) : undefined
    // El punto del QR dice el estado: un PENDIENTE de más de 10 min sin banco se ve «sin confirmar» (rojo), igual que en la pestaña «QR del banco».
    if (metodos?.length) return metodos.map((p) => ({ metodo: p.metodo, montoBs: p.montoBs, estadoVerificacion: p.estadoVerificacion === 'PENDIENTE' && Date.now() - new Date(m.creadoEn).getTime() > ESPERA_QR_MIN * 60_000 ? 'SIN_CONFIRMAR' : p.estadoVerificacion }))
    return [{ metodo: m.metodo, montoBs: m.montoBs }]
  }

  // Filas que llegan después de la primera carga entran con un fundido y un pequeño rebote.
  const [vistas, setVistas] = useState<{ fuente: TurnoMovimiento[]; ids: Set<string>; nuevas: Set<string> } | null>(null)
  if (vistas?.fuente !== movimientos) {
    const ids = new Set(movimientos.map((m) => m.id))
    setVistas({ fuente: movimientos, ids, nuevas: vistas ? new Set([...ids].filter((id) => !vistas.ids.has(id))) : new Set() })
  }
  const nuevas = vistas?.nuevas

  // De quién es cada venta visible (reclamo de piso o asignada por caja): un solo pedido por página.
  const [duenos, setDuenos] = useState<ReadonlyMap<string, string>>(new Map())
  const consultadas = useRef<{ fuente: TurnoMovimiento[]; ids: Set<string> }>({ fuente: movimientos, ids: new Set() })
  const clavesVentas = visibles.filter((m) => m.tipo === 'VENTA' && m.ventaId).map((m) => m.ventaId as string).join(',')
  useEffect(() => {
    // Si el turno se recargó (p. ej. caja cambió un vendedor), se vuelve a preguntar.
    if (consultadas.current.fuente !== movimientos) consultadas.current = { fuente: movimientos, ids: new Set() }
    const porConsultar = (clavesVentas ? clavesVentas.split(',') : []).filter((id) => Number.isFinite(Number(id)) && !consultadas.current.ids.has(id))
    if (!porConsultar.length) return
    porConsultar.forEach((id) => consultadas.current.ids.add(id))
    void (async () => {
      try {
        const filas = await pisoRepository.cajaReclamos(porConsultar.map(Number))
        setDuenos((prev) => {
          const siguiente = new Map(prev)
          porConsultar.forEach((id) => siguiente.delete(id))
          filas.forEach((f) => siguiente.set(String(f.ventaId), f.nombre))
          return siguiente
        })
      } catch { /* mejor esfuerzo: sin el dato, simplemente no se muestra el chip */ }
    })()
  }, [clavesVentas, movimientos])

  const elegir = (id: FiltroId) => { setFiltro(id); setLimite(PAGINA) }
  const alternar = (id: string) => setAbiertos((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const teclado = (id: string) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(id) } }

  const subtitulo = movimientos.length ? `${movimientos.length} movimiento${movimientos.length === 1 ? '' : 's'} · ventas, cobros, gastos y entregas del cajero.` : 'Ventas, pagos, anticipos y gastos del cajero que cobró.'
  const buscador = movimientos.length ? <label className="actividad-buscador"><Search aria-hidden="true" /><input type="search" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setLimite(PAGINA) }} placeholder="Buscar ticket o cliente" aria-label="Buscar ticket o cliente" /></label> : null

  return <section className="cash-ledger actividad-turno">
    <PanelHeader titulo="Actividad del turno" subtitulo={subtitulo} accion={buscador} />
    {!!movimientos.length && <div className="actividad-filtros" role="group" aria-label="Filtrar movimientos">
      {contadores.map((f) => {
        const Icono = f.tipo ? TIPOS_CAJA[f.tipo].icono : null
        return <button key={f.id} type="button" className={`actividad-filtro filtro-${f.id.toLowerCase()}`} aria-pressed={filtro === f.id} onClick={() => elegir(f.id)}>{Icono && <Icono aria-hidden="true" />}<span className="filtro-texto">{f.label}</span> <span>{f.total}</span></button>
      })}
      {filtro === 'ANULACION' && <InfoHint title={hints.anulacion.title} text={hints.anulacion.text} />}
    </div>}
    {!!visibles.length && <div className="cash-ledger-head actividad-head" aria-hidden="true"><span>Hora</span><span>Tipo</span><span>Detalle</span><span>Método</span><span>Importe</span><span /></div>}
    <div className="actividad-lista">
      {visibles.map((m) => {
        const tipoId = tipoCajaDe(m)
        const titulo = m.documento ?? (m.tipo === 'ANTICIPO' ? 'Pago / anticipo' : m.detalle || m.subtipo || m.tipo)
        const extra = [m.clienteNombre, m.documento || m.tipo === 'ANTICIPO' ? m.detalle : '', m.estadoGasto?.toLowerCase()].filter(Boolean).join(' · ')
        const abierto = abiertos.has(m.id)
        const salida = esSalida(m)
        const cambio = onCambiarMetodo && m.tipo === 'VENTA' && m.ventaId
          ? estadoMenuCambio({
            pagos: (metodosDeTicket.get(m.ventaId) ?? []).filter((p) => p.metodo !== 'SALDO_FAVOR'),
            sesionEstado,
            solicitudAbierta: cambiosAbiertos.has(m.ventaId) || (metodosDeTicket.get(m.ventaId) ?? []).some((p) => !!p.ventaPagoId && pagosAbiertos.has(p.ventaPagoId)),
          })
          : null
        const anulable = !!onAnular && m.tipo === 'VENTA' && !!m.ventaId
        const hayMenu = !!cambio || anulable || !!m.ventaId || !!m.comprobantePath || (puedeMoverArqueo && m.tipo === 'ANTICIPO' && m.metodo === 'EFECTIVO')
        return <article key={m.id} className={`cash-ledger-row actividad-row tono-${tipoId.toLowerCase()}${m.clienteAcreedor ? ' cash-acreedor-row' : ''}${abierto ? ' abierta' : ''}${nuevas?.has(m.id) ? ' nueva' : ''}`}>
          <span className="actividad-hora">{hora(m.creadoEn)}</span>
          <span className="actividad-tipo">
            <TipoIcono tipo={tipoId} titulo={pistaDelTipo(tipoId, hints)} onClick={() => elegir(FILTRO_DE_TIPO[tipoId])} />
            <span className="actividad-tipo-nombre">{TIPOS_CAJA[tipoId].label}</span>
          </span>
          <div className="actividad-detalle">
            <span className="actividad-texto" role="button" tabIndex={0} aria-expanded={abierto} title={abierto ? undefined : [titulo, extra].filter(Boolean).join(' · ')} onClick={() => alternar(m.id)} onKeyDown={teclado(m.id)}>
              <strong>{titulo}</strong>
              <small><span className="actividad-hora-movil">{hora(m.creadoEn)}{extra ? ' · ' : ''}</span>{extra}</small>
            </span>
            {m.ventaId && duenos.get(m.ventaId) && <span className="venta-dueno-chip">Es de {duenos.get(m.ventaId)}</span>}
            {m.clienteAcreedor && <small className="credit-client-tag">Cliente con saldo a favor</small>}
            {m.ventaId && cambiosAbiertos.has(m.ventaId) && <span className="cambio-pendiente-chip">Cambio de método pendiente</span>}
            {m.fueraDeArqueo && <span className="fuera-arqueo-badge">Fuera del arqueo<InfoHint title={hints.fueraArqueo.title} text={hints.fueraArqueo.text} /></span>}
            {m.tipo === 'ANULACION' && <InfoHint title={hints.anulacion.title} text={hints.anulacion.text} />}
          </div>
          <span className="actividad-metodo"><MetodosIconos pagos={pagosDe(m)} /></span>
          <b className={`actividad-importe${salida ? ' salida' : ''}`}>{salida ? '− ' : ''}Bs {bs(m.montoBs)}</b>
          <div className="actividad-acciones">
            {hayMenu && <MenuFila etiqueta={`Acciones de ${titulo}`}>{(cerrar) => <>
              {m.ventaId && <button type="button" role="menuitem" onClick={() => { cerrar(); onVerProductos(m.ventaId!) }}>Ver productos</button>}
              {m.ventaId && <button type="button" role="menuitem" onClick={() => { cerrar(); onReimprimir(m.ventaId!) }}>Reimprimir</button>}
              {m.comprobantePath && <button type="button" role="menuitem" onClick={() => { cerrar(); onVerComprobante(m.comprobantePath!) }}>Ver comprobante</button>}
              {cambio && (cambio.disponible
                ? <button type="button" role="menuitem" className="menu-cambio-metodo" onClick={() => { cerrar(); onCambiarMetodo!({ ventaPagoId: cambio.ventaPagoId, numero: m.documento ?? null, cliente: m.clienteNombre, creadoEn: m.creadoEn, montoBs: m.montoBs, metodoActual: cambio.metodoActual }) }}><Repeat aria-hidden="true" /><span>Cambiar método de pago…</span></button>
                : <button type="button" role="menuitem" className="menu-cambio-metodo deshabilitado" aria-disabled="true" onClick={(e) => e.preventDefault()}><Repeat aria-hidden="true" /><span>Cambiar método de pago…<small>{cambio.motivo}</small></span></button>)}
              {anulable && <button type="button" role="menuitem" className="menu-anular" onClick={() => { cerrar(); const pagos = metodosDeTicket.get(m.ventaId!)?.filter((p) => p.metodo !== 'SALDO_FAVOR') ?? []; onAnular!({ ventaId: m.ventaId!, numero: m.documento ?? null, totalBs: m.montoBs, cobradoBs: pagos.length ? pagos.reduce((t, p) => t + p.montoBs, 0) : m.montoBs }) }}><Ban aria-hidden="true" /><span>{puedeAnular ? 'Anular venta…' : 'Solicitar anulación…'}</span></button>}
              {puedeMoverArqueo && m.tipo === 'ANTICIPO' && m.metodo === 'EFECTIVO' && <button type="button" role="menuitem" className="fuera-arqueo-toggle" onClick={() => { cerrar(); onAlternarArqueo(m) }}>{m.fueraDeArqueo ? 'Volver al arqueo' : 'Sacar del arqueo'}</button>}
            </>}</MenuFila>}
          </div>
        </article>
      })}
    </div>
    {!movimientos.length && <p className="cash-muted">Los movimientos aparecerán aquí cuando se registren.</p>}
    {!!movimientos.length && !filtrados.length && <div className="cash-filter-empty" role="status"><p>{termino ? 'Ningún movimiento coincide con la búsqueda.' : 'No hay movimientos de este tipo en el turno.'}</p><button type="button" onClick={() => { setBusqueda(''); elegir('TODOS') }}>Ver todos los movimientos</button></div>}
    {restantes > 0 && <button type="button" className="actividad-ver-mas" onClick={() => setLimite((n) => n + PAGINA_EXTRA)}>Ver {Math.min(PAGINA_EXTRA, restantes)} más <span>· quedan {restantes}</span></button>}
    {movimientos.length >= 500 && <p className="cash-muted">Se muestran los últimos 500 movimientos. El resumen incluye el turno completo.</p>}
  </section>
}
