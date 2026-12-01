import { Check, Clock, Link2, RefreshCw, Search, TriangleAlert, Wifi, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { EstadoBancoQr, MovimientoBancoPeriodo, PagoDigital } from '../../application/shared/models'
import { clasificarFilas, filtrarFilas, insigniaQrBanco, rangoDePeriodo, resumirCeldas, type EstadoComprobacion, type FilaQr, type FiltroQr, type PeriodoQr } from '../../domain/cash/qrBanco'
import { turnoService } from '../../infrastructure/services'
import { FeatureState } from '../shared/FeatureShell'
import { DetalleComprobacionModal, CHIP_COMPROBACION } from './DetalleComprobacionModal'
import { VincularMovimientoModal } from './VincularMovimientoModal'
import { VentaDetalleModal } from './VentaDetalleModal'
import { useCashRefresh } from './useCashRefresh'
import { MetodoIconoGrande } from './ui/CajaIconos'
import { Tooltip } from './ui/Tooltip'
import { Chip, PanelHeader } from './ui/PanelHeader'

const REFRESCO_MS = 30_000
const HORAS_VENTANA_PENDIENTES = 48
const bs = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })
const haceTexto = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 90 ? `hace ${s} s` : s < 5400 ? `hace ${Math.round(s / 60)} min` : `hace ${Math.round(s / 3600)} h` }

const FILTROS: { id: FiltroQr; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos' }, { id: 'verificados', etiqueta: 'Verificados' }, { id: 'esperando', etiqueta: 'Esperando' }, { id: 'sin_confirmar', etiqueta: 'Sin confirmar' }, { id: 'sin_vincular', etiqueta: 'Sin vincular' },
]
const PERIODOS: { id: PeriodoQr; etiqueta: string }[] = [{ id: 'hoy', etiqueta: 'Hoy' }, { id: 'ayer', etiqueta: 'Ayer' }, { id: '7d', etiqueta: '7 días' }]
const ESTADO_PUNTO: Record<EstadoComprobacion, string> = { verificado: 'VERIFICADO', esperando: 'PENDIENTE', sin_confirmar: 'SIN_CONFIRMAR', monto_distinto: 'MONTO_DISTINTO', sin_vincular: 'MONTO_DISTINTO' }
const TEXTO_ESTADO: Record<EstadoComprobacion, string> = { verificado: 'verificado', esperando: 'esperando al banco', sin_confirmar: 'sin confirmar', monto_distinto: 'monto distinto', sin_vincular: 'llegó sin ticket' }

function FilaQrFila({ fila, onDetalle, onVincular }: { fila: FilaQr; onDetalle: (f: FilaQr) => void; onVincular: (f: FilaQr) => void }) {
  const pago = fila.pago
  const chip = CHIP_COMPROBACION[fila.estado]
  const esMovimiento = fila.tipo === 'movimiento'
  return <article className={`qr-fila estado-${fila.estado}`} aria-label={esMovimiento ? 'Pago del banco sin ticket' : `Comprobación ${pago?.numero ?? pago?.ventaId}`}>
    <span className="qr-fila-hora">{hhmm(fila.hora)}</span>
    <strong className="qr-fila-ticket">{pago ? pago.numero ?? `Venta ${pago.ventaId}` : '—'}</strong>
    <Tooltip texto={pago ? `${pago.metodo === 'QR' ? 'QR de la tienda' : 'Transferencia'} · ${TEXTO_ESTADO[fila.estado]}` : 'Pago al QR de la tienda sin ticket'} className="qr-fila-icono">
      <MetodoIconoGrande metodo={pago ? pago.metodo : 'QR'} estadoVerificacion={pago?.metodo === 'TRANSFERENCIA' ? undefined : ESTADO_PUNTO[fila.estado]} />
    </Tooltip>
    <span className="qr-fila-cajero">{pago?.cajero ? pago.cajero.split('@')[0] : '—'}</span>
    <span className="qr-fila-detalle">{esMovimiento ? 'Pago al QR de la tienda sin ticket' : pago?.metodo === 'QR' ? 'QR de la tienda' : 'Transferencia'}</span>
    <div className="qr-fila-cajas">
      <b className="qr-fila-monto" data-etiqueta="Cobrado en caja">{pago ? `Bs ${bs(pago.montoBs)}` : '—'}</b>
      <span className="qr-fila-banco" data-etiqueta="Recibido en banco">{fila.montoBancoBs != null ? `Bs ${bs(fila.montoBancoBs)}${(fila.movimiento ?? fila.candidato) ? ` · ${hhmm((fila.movimiento ?? fila.candidato)!.fechaTransaccion)}` : ''}` : '—'}</span>
    </div>
    <div className="qr-fila-comprobacion">
      {esMovimiento ? <Chip tono={chip.tono}>{chip.texto}</Chip> : <button type="button" className="qr-chip-boton" aria-label={`${chip.texto} — ver detalle de ${pago?.numero ?? ''}`} onClick={() => onDetalle(fila)}><Chip tono={chip.tono}>{chip.texto}</Chip></button>}
      <small>{fila.nota}</small>
    </div>
    <div className="qr-fila-accion">
      {esMovimiento
        ? <button type="button" className="primary-button" onClick={() => onVincular(fila)}>Vincular</button>
        : fila.estado === 'sin_confirmar' || fila.estado === 'monto_distinto'
          ? <button type="button" className="primary-button" onClick={() => onDetalle(fila)}>Revisar</button>
          : <button type="button" className="secondary-button" onClick={() => onDetalle(fila)}>Detalle</button>}
    </div>
  </article>
}

/**
 * Pestaña «QR del banco» (modo estático): estado de la conexión con el banco, cuatro celdas y la lista de cobros QR y
 * pagos del banco con su comprobación. La coincidencia usa sugerirPagosQr; acá solo se clasifica y se muestra.
 */
export function QrBancoTab({ notify, onContar }: { notify: (message: string) => void; onContar?: (total: number) => void }) {
  const [periodo, setPeriodo] = useState<PeriodoQr>('hoy')
  const [filtro, setFiltro] = useState<FiltroQr>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [datos, setDatos] = useState<{ pagos: PagoDigital[]; movimientos: MovimientoBancoPeriodo[]; sinVincular: MovimientoBancoPeriodo[]; banco: EstadoBancoQr | null } | null>(null)
  const [error, setError] = useState('')
  const [ahora, setAhora] = useState(() => Date.now())
  const [detalle, setDetalle] = useState<FilaQr | null>(null)
  const [vincular, setVincular] = useState<MovimientoBancoPeriodo | null>(null)
  const [productosVentaId, setProductosVentaId] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    try {
      const { desde } = rangoDePeriodo(periodo, new Date())
      // Siempre se leen al menos 48 h: «Vincular» lista los cobros pendientes de ese tramo aunque el filtro sea «Hoy».
      const ventana = new Date(Date.now() - HORAS_VENTANA_PENDIENTES * 3_600_000)
      const desdeIso = (desde < ventana ? desde : ventana).toISOString()
      const [pagos, movimientos, sinVincular, banco] = await Promise.all([
        turnoService.pagosDigitales(desdeIso),
        turnoService.movimientosBancoPeriodo(desdeIso),
        turnoService.movimientosBancoSinVincular(),
        Promise.resolve().then(() => turnoService.estadoBancoQr()).catch(() => null),
      ])
      setDatos({ pagos, movimientos, sinVincular: sinVincular.map((m) => ({ id: m.id, bancoId: m.bancoId, importeBs: m.importeBs, fechaTransaccion: m.fechaTransaccion, ventaPagoId: null })), banco })
      setAhora(Date.now())
      setError('')
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo leer el banco') }
  }, [periodo])
  useCashRefresh(cargar, 'qr-banco')
  // Además del sondeo general, la pestaña se refresca cada 30 s mientras está visible.
  useEffect(() => {
    const id = window.setInterval(() => { if (document.visibilityState !== 'hidden') void cargar() }, REFRESCO_MS)
    return () => window.clearInterval(id)
  }, [cargar])

  const { filas, celdas, visibles, todas } = useMemo(() => {
    if (!datos) return { filas: [] as FilaQr[], celdas: null, visibles: [] as FilaQr[], todas: [] as FilaQr[] }
    const { desde, hasta } = rangoDePeriodo(periodo, new Date(ahora))
    const enRango = (iso: string) => { const t = new Date(iso).getTime(); return t >= desde.getTime() && t < hasta.getTime() }
    const todas = clasificarFilas({ pagos: datos.pagos, movimientos: datos.movimientos, sinVincular: datos.sinVincular, ahoraMs: ahora })
    const filas = todas.filter((f) => enRango(f.hora))
    return { todas, filas, celdas: resumirCeldas(filas, datos.sinVincular, ahora), visibles: filtrarFilas(filas, filtro, busqueda) }
  }, [datos, periodo, ahora, filtro, busqueda])

  const pendientesQr = datos ? datos.pagos.filter((p) => p.metodo === 'QR' && p.estadoVerificacion === 'PENDIENTE').length : 0
  const sinVincularN = datos?.sinVincular.length ?? 0
  useEffect(() => { if (datos) onContar?.(insigniaQrBanco(sinVincularN, pendientesQr)) }, [datos, sinVincularN, pendientesQr, onContar])

  const ultimo = datos?.movimientos.reduce<MovimientoBancoPeriodo | null>((mx, m) => (!mx || m.fechaTransaccion > mx.fechaTransaccion ? m : mx), null) ?? null
  const ticketDelUltimo = ultimo?.ventaPagoId ? datos?.pagos.find((p) => p.ventaPagoId === ultimo.ventaPagoId)?.numero : null
  const enLinea = datos?.banco?.enLinea ?? false

  const accion = async (hacer: () => Promise<void>, ok: string, fallo: string): Promise<boolean> => {
    try { await hacer(); notify(ok); await cargar(); return true } catch (e) { notify(e instanceof Error ? e.message : fallo); return false }
  }
  const vincularPago = (pagoId: string, movId: string) => accion(() => turnoService.vincularPagoQr(pagoId, movId), 'Pago vinculado y verificado', 'No se pudo vincular el pago')
  const verificarManual = (pagoId: string, referencia: string) => accion(() => turnoService.verificarPagoManual(pagoId, referencia, true), 'Pago verificado', 'No se pudo verificar el pago')
  const rechazar = (pagoId: string) => accion(() => turnoService.verificarPagoManual(pagoId, null, false), 'Pago rechazado', 'No se pudo rechazar el pago')

  if (error && !datos) return <FeatureState type="error" text={error} />
  if (!datos || !celdas) return <FeatureState type="loading" text="Leyendo pagos del banco" />

  const cuenta = (f: FiltroQr) => filtrarFilas(filas, f, '').length
  return <div className="turno-pagina qr-banco-tab">
    {error && <p role="alert" className="cash-error">{error}. Los datos visibles pueden estar desactualizados.</p>}
    <section className="qr-banda" aria-label="Conexión con el banco">
      <div className="qr-banda-estado"><span className={`qr-banda-icono ${enLinea ? 'en-linea' : 'sin-datos'}`} aria-hidden="true">{enLinea ? <Wifi /> : <WifiOff />}</span>
        <div><strong>{enLinea ? 'Pagos del banco en línea' : 'Sin datos del banco'}</strong><small>Modo: QR estático de la tienda · API del BNB próximamente</small></div></div>
      <div className="qr-banda-celda"><span>Último pago recibido</span><b>{ultimo ? `${haceTexto(ahora - new Date(ultimo.fechaTransaccion).getTime())}${ticketDelUltimo ? ` · vinculado a ${ticketDelUltimo}` : ultimo.ventaPagoId ? '' : ' · sin ticket'}` : '—'}</b></div>
      <div className="qr-banda-celda"><span>Regla de coincidencia</span><b>Mismo monto ±2 % · hasta 10 min</b></div>
      <button type="button" className="qr-banda-revisar" aria-label="Revisar ahora" onClick={() => void cargar()}><RefreshCw aria-hidden="true" /> Revisar ahora</button>
    </section>

    <section className="qr-celdas" aria-label="Resumen de comprobaciones">
      <div className="qr-celda tono-ok"><span className="qr-celda-icono"><Check aria-hidden="true" /></span><div><strong>{celdas.verificados.n}</strong><b>Verificados</b><small>Bs {bs(celdas.verificados.bs)}</small></div></div>
      <div className="qr-celda tono-info"><span className="qr-celda-icono"><Clock aria-hidden="true" /></span><div><strong>{celdas.esperando.n}</strong><b>Esperando confirmación</b><small>Bs {bs(celdas.esperando.bs)}{celdas.esperando.haceMin != null ? ` · hace ${celdas.esperando.haceMin} min` : ''}</small></div></div>
      <div className="qr-celda tono-danger"><span className="qr-celda-icono"><TriangleAlert aria-hidden="true" /></span><div><strong>{celdas.sinConfirmar.n}</strong><b>Sin confirmar</b><small>Revisar cobro en caja</small></div></div>
      <div className="qr-celda tono-warn"><span className="qr-celda-icono"><Link2 aria-hidden="true" /></span><div><strong>{celdas.sinVincular.n}</strong><b>Pagos sin vincular</b><small>Bs {bs(celdas.sinVincular.bs)}</small></div></div>
    </section>

    <section className="cash-movements qr-lista" aria-labelledby="qr-lista-titulo">
      <PanelHeader id="qr-lista-titulo" titulo="Cobros con QR y pagos del banco" subtitulo="Cada cobro QR con su comprobación, y los pagos que llegaron al banco sin ticket" accion={
        <div className="qr-periodos" role="group" aria-label="Periodo">{PERIODOS.map((p) => <button key={p.id} type="button" className="qr-periodo" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}>{p.etiqueta}</button>)}</div>
      } />
      <div className="qr-herramientas">
        <div className="actividad-filtros" role="group" aria-label="Filtrar comprobaciones">
          {FILTROS.map((f) => <button key={f.id} type="button" className="actividad-filtro" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.etiqueta} <span>{cuenta(f.id)}</span></button>)}
        </div>
        <label className="actividad-buscador"><Search aria-hidden="true" /><input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar ticket, monto o referencia" aria-label="Buscar ticket, monto o referencia" /></label>
      </div>
      {visibles.length > 0 && <div className="qr-cabecera" aria-hidden="true"><span>Hora</span><span>Ticket</span><span /><span>Cajero</span><span>Detalle</span><span>Cobrado</span><span>Banco</span><span>Comprobación</span><span /></div>}
      <div className="qr-filas">{visibles.map((f) => <FilaQrFila key={f.clave} fila={f} onDetalle={setDetalle} onVincular={(x) => setVincular(x.movimiento ?? null)} />)}</div>
      {!visibles.length && <p className="cash-muted" role="status">{filas.length ? 'Ningún registro coincide con el filtro.' : 'Sin cobros QR ni pagos del banco en este periodo.'}</p>}
    </section>

    <p className="qr-nota">Todos los cobros usan el QR fijo de la tienda. El sistema compara cada pago que llega al banco con los cobros de caja por monto y hora.</p>

    {detalle && <DetalleComprobacionModal fila={todas.find((f) => f.clave === detalle.clave) ?? detalle} onClose={() => setDetalle(null)} onVerProductos={setProductosVentaId} onVerificarManual={verificarManual} onRechazar={rechazar} onVincularCandidato={vincularPago} />}
    {vincular && <VincularMovimientoModal movimiento={vincular} pagos={datos.pagos} onClose={() => setVincular(null)} onVincular={vincularPago} />}
    {productosVentaId && <VentaDetalleModal key={productosVentaId} id={productosVentaId} notify={notify} onChanged={() => void cargar()} onClose={() => setProductosVentaId(null)} />}
  </div>
}
