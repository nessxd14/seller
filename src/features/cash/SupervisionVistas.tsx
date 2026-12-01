import { ArrowUpRight, Ban, Calculator, Check, QrCode, X, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { ArqueoProgramado, CajaFaltanteRecord, CajaGastoRecord, EstadoBancoQr, MovimientoBancoQr, PagoPorVerificar, TurnoResumen, TurnoSesion } from '../../application/shared/models'
import type { SugerenciaQr } from '../../domain/cash/qrSuggestions'
import { formatMoney, money } from '../../domain/common/money'
import { DesgloseCierre, Resultado } from './arqueos/ArqueosTurnoVistas'
import { resultadoArqueo } from './arqueos/arqueoUi'
import { MetodoIconoGrande } from './ui/CajaIconos'
import { Chip, PanelHeader } from './ui/PanelHeader'

const bs = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** Una fecha ausente o inválida nunca se imprime como «Invalid Date»: sale «—». */
const fechaValida = (iso?: string | null): Date | null => { if (!iso) return null; const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d }
export const fechaCorta = (iso?: string | null) => fechaValida(iso)?.toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }) ?? '—'
export const hhmm = (iso?: string | null) => fechaValida(iso)?.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false }) ?? '—'
const quienRegistro = (email?: string) => (email ? email.split('@')[0] : 'Cajero')
const suma = (valores: number[]) => valores.reduce((total, v) => total + v, 0)

export interface DetalleCierre { esperadoBs: number | null; contadoBs: number | null; entregadoBs: number | null; arqueos?: ArqueoProgramado[] | null }

const METODO_VENTA: [string, string][] = [['EFECTIVO', 'Efectivo'], ['QR', 'QR'], ['TRANSFERENCIA', 'Transf.']]

/** Banda «Turno en vivo» (degradado del héroe): cajero, esperado, ventas por método, arqueos y Arqueo sorpresa. */
export function BandaEnVivo({ sesion, resumen, arqueos, onArqueoSorpresa }: { sesion: TurnoSesion | null; resumen: TurnoResumen | null; arqueos: ArqueoProgramado[] | null; onArqueoSorpresa: () => void }) {
  const aplican = (arqueos ?? []).filter((a) => a.estado !== 'CANCELADO')
  const hechos = aplican.filter((a) => a.estado === 'CUMPLIDO' || a.estado === 'CUMPLIDO_TARDE')
  const ultimo = [...hechos].reverse().find((a) => a.diferenciaBs != null)
  const ventasTotal = resumen ? (resumen.ventasTotalBs ?? suma(Object.values(resumen.ventasPorMetodo))) : null
  return <section className="turno-banda en-vivo" aria-label="Turno en vivo">
    <div className="turno-banda-turno">
      <p className="turno-banda-linea"><strong className="cash-status abierta">● En vivo</strong>{sesion && <><span>Turno #{sesion.id}</span> · <span>{sesion.cajaNombre}</span></>}</p>
      <h2>{sesion ? (sesion.abiertaPor ?? 'Cajero') : 'Caja Tienda'}</h2>
      <p className="turno-banda-desde">{sesion ? `Desde ${fechaCorta(sesion.abiertaEn)}` : 'Sin turno abierto'}</p>
    </div>
    {sesion && <>
      <div className="turno-banda-esperado">
        <span>Efectivo esperado</span>
        <strong>{resumen?.esperadoEfectivoBs != null ? formatMoney(money(Math.round(resumen.esperadoEfectivoBs * 100))) : '—'}</strong>
        {resumen?.diferenciaRelevoBs ? <small>Relevo: {resumen.diferenciaRelevoBs >= 0 ? '+' : ''}{bs(resumen.diferenciaRelevoBs)}</small> : null}
      </div>
      {resumen && <div className="turno-banda-esperado">
        <span>Ventas del turno</span>
        <strong>{ventasTotal != null ? `Bs ${bs(ventasTotal)}` : '—'}</strong>
        <small>{METODO_VENTA.map(([m, etiqueta]) => `${etiqueta} ${bs(resumen.ventasPorMetodo[m] ?? 0)}`).join(' · ')}</small>
      </div>}
      {aplican.length > 0 && <div className="turno-banda-esperado">
        <span>Arqueos</span>
        <strong>{hechos.length} de {aplican.length}</strong>
        {ultimo?.diferenciaBs != null && <small>Último: {resultadoArqueo(ultimo.diferenciaBs, bs).texto}</small>}
      </div>}
      <div className="turno-banda-acciones"><button type="button" className="turno-action-cerrar" onClick={onArqueoSorpresa}><Calculator aria-hidden="true" /> Arqueo sorpresa</button></div>
    </>}
  </section>
}

export interface FichaAccion { id: string; href: string; etiqueta: string; linea: string; cantidad: number; tono: 'danger' | 'warn' | 'violeta' | 'info' | 'gris' | 'teal'; icono: LucideIcon }

/**
 * Tira «Requiere tu acción»: una sola tarjeta con celdas iguales. Se arma desde una lista, así que
 * sumar una ficha nueva es agregar un elemento; la grilla cuenta solo las celdas visibles.
 */
export function RequiereTuAccion({ fichas }: { fichas: FichaAccion[] }) {
  const pendientes = suma(fichas.map((f) => f.cantidad))
  return <section className="requiere-accion" aria-labelledby="requiere-accion-titulo">
    <PanelHeader id="requiere-accion-titulo" titulo={`Requiere tu acción · ${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`} subtitulo="Toca una ficha para ir a su bandeja" />
    <div className="requiere-accion-celdas" style={{ gridTemplateColumns: `repeat(${Math.max(fichas.length, 1)}, minmax(0, 1fr))` }}>
      {fichas.map((f) => {
        const Icono = f.icono
        const alDia = f.cantidad === 0
        return <a key={f.id} href={f.href} className={`ficha-accion tono-${f.tono}${alDia ? ' sin-pendientes' : ''}`}>
          <span className="ficha-accion-icono"><Icono aria-hidden="true" />{!alDia && <b className="ficha-accion-contador" aria-label={`${f.cantidad} pendientes`}>{f.cantidad}</b>}</span>
          <span className="ficha-accion-texto"><strong>{f.etiqueta}</strong><small>{alDia ? 'Al día' : f.linea}</small></span>
        </a>
      })}
    </div>
  </section>
}

/** Estado vacío de una bandeja: una línea tenue (≈48 px). `FeatureState` queda para estados de página completa. */
export function EstadoVacioBandeja({ texto }: { texto: string }) {
  return <p className="bandeja-vacia" role="status">{texto}</p>
}

/** Panel de una bandeja: cuadrado de color, título (en tinta) y el contador pegado al título. */
export function Bandeja({ id, clase, marca, titulo, subtitulo, cantidad, tonoChip = 'neutro', accion, children }: { id: string; clase: string; marca: string; titulo: string; subtitulo?: string; cantidad?: number; tonoChip?: 'neutro' | 'warn' | 'danger' | 'info'; accion?: ReactNode; children: ReactNode }) {
  return <section id={id} className={`cash-movements bandeja-aprobacion ${clase}`} aria-labelledby={`${id}-titulo`}>
    <PanelHeader id={`${id}-titulo`} marca={marca} titulo={titulo} subtitulo={subtitulo} accion={accion}>
      {cantidad != null && <Chip tono={cantidad > 0 ? tonoChip : 'neutro'}>{cantidad}</Chip>}
    </PanelHeader>
    {children}
  </section>
}

/** Fila de gastos: el rechazo pide su motivo en línea, sin prompt del navegador. */
export function GastoAprobacionRow({ gasto, onResolver, onVerComprobante }: { gasto: CajaGastoRecord; onResolver: (id: string, aprobar: boolean, nota?: string) => Promise<boolean>; onVerComprobante: (path: string) => void }) {
  const [rechazando, setRechazando] = useState(false)
  const [nota, setNota] = useState('')
  const [busy, setBusy] = useState(false)
  const resolver = async (aprobar: boolean) => {
    if (busy) return
    setBusy(true)
    const ok = await onResolver(gasto.id, aprobar, aprobar ? undefined : nota.trim() || undefined)
    setBusy(false)
    if (ok) { setRechazando(false); setNota('') }
  }
  return <article className="aprobacion-row gasto" aria-label={`Gasto: ${gasto.motivo}`}>
    <div className="aprobacion-row-text">
      <strong>{gasto.motivo}</strong>
      <small>{quienRegistro(gasto.registradoPor)}{gasto.sesionCajaId ? ` · Turno #${gasto.sesionCajaId}` : ''} · {hhmm(gasto.registradoEn)} · {gasto.comprobantePath ? <button type="button" className="aprobacion-link" onClick={() => onVerComprobante(gasto.comprobantePath!)}>Ver comprobante</button> : <span className="aprobacion-sin-comprobante">Sin comprobante</span>}</small>
    </div>
    <b className="aprobacion-monto">− Bs {bs(gasto.montoBs)}</b>
    {!rechazando && <div className="aprobacion-row-actions"><button type="button" disabled={busy} onClick={() => setRechazando(true)}>Rechazar</button><button type="button" className="aprobacion-aprobar" disabled={busy} onClick={() => void resolver(true)}><Check aria-hidden="true" /> Aprobar gasto</button></div>}
    {rechazando && <div className="aprobacion-row-form">
      <label>Motivo del rechazo (opcional)<input type="text" maxLength={300} value={nota} disabled={busy} autoFocus onChange={(e) => setNota(e.target.value)} placeholder="Por qué no se aprueba" /></label>
      <div className="aprobacion-row-actions"><button type="button" disabled={busy} onClick={() => { setRechazando(false); setNota('') }}>Cancelar</button><button type="button" className="aprobacion-rechazar" disabled={busy} onClick={() => void resolver(false)}>Confirmar rechazo</button></div>
    </div>}
  </article>
}

/** Cierre por aprobar: encabezado con resultado, tira apertura → arqueos → cierre y nota de revisión obligatoria. */
export function CierreAprobacionRow({ sesion, detalle, onAprobar }: { sesion: TurnoSesion; detalle?: DetalleCierre; onAprobar: (sesionId: string, nota: string) => Promise<boolean> }) {
  const [nota, setNota] = useState('')
  const [busy, setBusy] = useState(false)
  const diferencia = detalle?.contadoBs != null && detalle.esperadoBs != null ? Math.round((detalle.contadoBs - detalle.esperadoBs) * 100) / 100 : null
  const cifra = (v: number | null | undefined) => (v == null ? '—' : `Bs ${bs(v)}`)
  const aprobar = async () => {
    if (busy || !nota.trim()) return
    setBusy(true)
    const ok = await onAprobar(sesion.id, nota.trim())
    setBusy(false)
    if (ok) setNota('')
  }
  const franja = sesion.cerradaEn ? `${hhmm(sesion.abiertaEn)}–${hhmm(sesion.cerradaEn)}` : `desde ${hhmm(sesion.abiertaEn)}`
  return <article className="aprobacion-row cierre" aria-label={`Cierre del turno ${sesion.id}`}>
    <div className="cierre-cabecera">
      <div className="aprobacion-row-text"><strong>Turno #{sesion.id} · {sesion.abiertaPor ?? 'Cajero'} · {franja}</strong><small>{sesion.cajaNombre}{sesion.cerradaEn ? ` · cerrado ${fechaCorta(sesion.cerradaEn)}` : ''}</small></div>
      {diferencia != null ? <Resultado diferenciaBs={diferencia} /> : <span className="aprobacion-estado">En revisión</span>}
    </div>
    <dl className="aprobacion-cifras">
      <div><dt>Esperado</dt><dd>{cifra(detalle?.esperadoBs)}</dd></div>
      <div><dt>Contado</dt><dd>{cifra(detalle?.contadoBs)}</dd></div>
      <div><dt>Remesas</dt><dd>{cifra(detalle?.entregadoBs)}</dd></div>
      <div><dt>Diferencia</dt><dd className={diferencia == null ? '' : diferencia < 0 ? 'negativa' : diferencia > 0 ? 'positiva' : ''}>{diferencia == null ? '—' : `${diferencia > 0 ? '+' : diferencia < 0 ? '−' : ''} Bs ${bs(Math.abs(diferencia))}`}</dd></div>
    </dl>
    <DesgloseCierre aperturaBs={sesion.aperturaBs} diferenciaRelevoBs={sesion.diferenciaRelevoBs} arqueos={detalle?.arqueos} cierreContadoBs={detalle?.contadoBs} cierreEsperadoBs={detalle?.esperadoBs} />
    <div className="aprobacion-row-form inline">
      <label>Nota de revisión (obligatoria)<input type="text" maxLength={500} value={nota} disabled={busy} onChange={(e) => setNota(e.target.value)} placeholder="Qué revisaste y qué se decidió" /></label>
      <button type="button" className="aprobacion-aprobar" disabled={busy || !nota.trim()} onClick={() => void aprobar()}><Check aria-hidden="true" /> Aprobar cierre</button>
    </div>
  </article>
}

/** Faltante: la nota de «Repuesto» / «Condonado» se escribe en la fila, sin prompt del navegador. */
export function FaltanteRow({ faltante, onResolver }: { faltante: CajaFaltanteRecord; onResolver: (id: string, estado: 'REPUESTO' | 'CONDONADO', nota: string) => Promise<boolean> }) {
  const [modo, setModo] = useState<'REPUESTO' | 'CONDONADO' | null>(null)
  const [nota, setNota] = useState('')
  const [busy, setBusy] = useState(false)
  const confirmar = async () => {
    if (!modo || busy) return
    setBusy(true)
    const ok = await onResolver(faltante.id, modo, nota.trim())
    setBusy(false)
    if (ok) { setModo(null); setNota('') }
  }
  return <div className="turno-faltante-row">
    <span>{faltante.origen === 'ARQUEO' ? 'Faltante de arqueo' : 'Gasto rechazado'}<small>{faltante.cajeroId ?? 'sin cajero'} · {fechaCorta(faltante.creadoEn)}</small></span>
    <b>Bs {bs(faltante.montoBs)}</b>
    {!modo
      ? <div className="faltante-acciones"><button type="button" onClick={() => setModo('REPUESTO')}>Repuesto</button><button type="button" onClick={() => setModo('CONDONADO')}>Condonado</button></div>
      : <div className="aprobacion-row-form faltante-form">
        <label>Nota ({modo === 'REPUESTO' ? 'repuesto' : 'condonado'})<input type="text" maxLength={300} value={nota} disabled={busy} autoFocus onChange={(e) => setNota(e.target.value)} placeholder="Opcional" /></label>
        <div className="aprobacion-row-actions"><button type="button" disabled={busy} onClick={() => { setModo(null); setNota('') }}>Cancelar</button><button type="button" className="primary-button" disabled={busy} onClick={() => void confirmar()}>Confirmar</button></div>
      </div>}
  </div>
}

const FUERZA_TEXTO = { fuerte: 'Coincidencia fuerte', debil: 'Coincidencia débil', ninguna: 'Sin movimiento en el banco' } as const
const ETIQUETA_METODO_PAGO = { QR: 'QR', TRANSFERENCIA: 'Transferencia' } as const

/** Un pago por verificar: ícono con estado, monto, comparación con el banco (siempre) y acciones (con la referencia en línea). */
export function PagoVerificarRow({ pago, sugerencia, onVincular, onVerificar, onRechazar }: {
  pago: PagoPorVerificar
  sugerencia?: SugerenciaQr
  onVincular: (ventaPagoId: string, bancoMovId: string) => void
  onVerificar: (ventaPagoId: string, referencia: string) => Promise<boolean>
  onRechazar: (ventaPagoId: string) => void
}) {
  const [verificando, setVerificando] = useState(false)
  const [referencia, setReferencia] = useState('')
  const [busy, setBusy] = useState(false)
  const candidatos = sugerencia?.candidatos ?? []
  const mejor = candidatos[0]
  const fuerza = sugerencia?.fuerza ?? 'ninguna'
  const confirmar = async () => {
    if (!referencia.trim() || busy) return
    setBusy(true)
    const ok = await onVerificar(pago.ventaPagoId, referencia.trim())
    setBusy(false)
    if (ok) { setVerificando(false); setReferencia('') }
  }
  return <div className="pago-verificar-row">
    <div className="pago-verificar-cabecera">
      <MetodoIconoGrande metodo={pago.metodo} estadoVerificacion="PENDIENTE" />
      <span><strong>{pago.numero ?? `#${pago.ventaId}`}</strong><small>{ETIQUETA_METODO_PAGO[pago.metodo] ?? pago.metodo} · cobrado {hhmm(pago.creadoEn)}{pago.cajero ? ` · ${quienRegistro(pago.cajero)}` : ''}</small></span>
      <b>Bs {bs(pago.montoBs)}</b>
    </div>
    <div className={`pago-comparacion fuerza-${fuerza}${mejor ? '' : ' sin-movimiento'}`}>
      {mejor
        ? <><span><small>{FUERZA_TEXTO[fuerza]}</small>Banco Bs {bs(mejor.movimiento.importeBs)}</span><span><small>Movimiento</small>{hhmm(mejor.movimiento.fechaTransaccion)}</span><span><small>Diferencia</small>{mejor.movimiento.importeBs - pago.montoBs >= 0 ? '+' : '−'} Bs {bs(Math.abs(mejor.movimiento.importeBs - pago.montoBs))}</span></>
        : <span className="sin-movimiento-texto">Sin movimiento en el banco · nada parecido en 48 h</span>}
    </div>
    {verificando
      ? <div className="aprobacion-row-form">
        <label>Referencia del pago<input type="text" maxLength={120} value={referencia} disabled={busy} autoFocus onChange={(e) => setReferencia(e.target.value)} placeholder="Número o comprobante del banco" /></label>
        <div className="aprobacion-row-actions"><button type="button" disabled={busy} onClick={() => { setVerificando(false); setReferencia('') }}>Cancelar</button><button type="button" className="primary-button" disabled={busy || !referencia.trim()} onClick={() => void confirmar()}>Confirmar verificación</button></div>
      </div>
      : <div className="pago-verificar-acciones">
        <button type="button" className="aprobacion-rechazar" onClick={() => onRechazar(pago.ventaPagoId)}>Rechazar</button>
        <button type="button" onClick={() => setVerificando(true)}>Verificar a mano</button>
        {candidatos.map((c) => <button key={c.movimiento.id} type="button" className="primary-button" onClick={() => onVincular(pago.ventaPagoId, c.movimiento.id)}>{candidatos.length > 1 ? `Vincular Bs ${bs(c.movimiento.importeBs)} · ${hhmm(c.movimiento.fechaTransaccion)}` : 'Vincular'}</button>)}
      </div>}
  </div>
}

/** Panel «Pagos por verificar»: título con contador, estado del banco a la derecha, total, pagos y movimientos sueltos. */
export function PagosPorVerificarPanel({ pagos, sugerenciaPara, estadoBanco, movimientos, onVincular, onVerificar, onRechazar }: {
  pagos: PagoPorVerificar[]
  sugerenciaPara: (ventaPagoId: string) => SugerenciaQr | undefined
  estadoBanco: EstadoBancoQr | null
  movimientos: MovimientoBancoQr[]
  onVincular: (ventaPagoId: string, bancoMovId: string) => void
  onVerificar: (ventaPagoId: string, referencia: string) => Promise<boolean>
  onRechazar: (ventaPagoId: string) => void
}) {
  const banco = estadoBanco && (estadoBanco.enLinea
    ? <Chip tono="ok" className="banco-estado banco-estado-online">● Banco en línea{estadoBanco.minutosDesde != null ? ` (hace ${Math.round(estadoBanco.minutosDesde * 60)} s)` : ''}</Chip>
    : <Chip tono="danger" className="banco-estado banco-estado-offline">● Banco sin datos{estadoBanco.minutosDesde != null ? ` hace ${Math.round(estadoBanco.minutosDesde)} min` : ''}</Chip>)
  return <Bandeja id="bandeja-pagos" clase="pagos-verificar bandeja-pagos" marca="#2563eb" titulo="Pagos por verificar" subtitulo="Cobros al QR de la tienda que aún no se ven en el banco" cantidad={pagos.length} tonoChip="info" accion={banco || undefined}>
    {pagos.length > 0 && <p className="pagos-resumen"><span>{pagos.length} {pagos.length === 1 ? 'pago sin verificar' : 'pagos sin verificar'}</span><b>Bs {bs(suma(pagos.map((p) => p.montoBs)))}</b></p>}
    {pagos.length ? pagos.map((p) => <PagoVerificarRow key={p.ventaPagoId} pago={p} sugerencia={p.metodo === 'QR' ? sugerenciaPara(p.ventaPagoId) : undefined} onVincular={onVincular} onVerificar={onVerificar} onRechazar={onRechazar} />) : <EstadoVacioBandeja texto="Sin pagos pendientes de verificar." />}
    <h4 className="pagos-sueltos-titulo">Movimientos bancarios sin vincular (48h)</h4>
    {movimientos.length ? movimientos.map((m) => <div key={m.id} className="movimiento-banco-row"><span>{m.bancoId}<small>{fechaCorta(m.fechaTransaccion)}</small></span><b>Bs {bs(m.importeBs)}</b></div>) : <p className="cash-muted">Sin movimientos sueltos</p>}
  </Bandeja>
}

export const ICONOS_FICHA = { anulaciones: Ban, gastos: ArrowUpRight, cierres: Check, pagos: QrCode, faltantes: X } as const
