import type { MovimientoBancoPeriodo, PagoDigital } from '../../application/shared/models'
import { sugerirPagosQr } from './qrSuggestions'

// Pestaña «QR del banco» (modo estático). La regla de coincidencia NO se reescribe acá: se reutiliza sugerirPagosQr
// (±2 %, mín. Bs 1, ≤10 min). Este módulo solo clasifica lo que ya existe en la base.

/** Pasados estos minutos sin banco, un pago pendiente deja de «esperar» y pasa a revisión. */
export const ESPERA_QR_MIN = 10
const MIN_MS = 60_000

export type EstadoComprobacion = 'verificado' | 'esperando' | 'sin_confirmar' | 'monto_distinto' | 'sin_vincular'

export interface FilaQr {
  clave: string
  /** 'pago' = una línea de venta_pago; 'movimiento' = un pago del banco que llegó sin ticket. */
  tipo: 'pago' | 'movimiento'
  estado: EstadoComprobacion
  /** Hora de la fila: el cobro, o la llegada del movimiento. */
  hora: string
  pago?: PagoDigital
  /** Movimiento del banco vinculado al pago, o el movimiento suelto. */
  movimiento?: MovimientoBancoPeriodo
  /** Candidato del banco para un pago pendiente que todavía no se vinculó. */
  candidato?: MovimientoBancoPeriodo
  montoCajaBs?: number
  montoBancoBs?: number
  /** banco − caja; 0 cuando coinciden. */
  diferenciaBs?: number
  nota: string
}

/** Un movimiento «casi igual»: dentro de la ventana de tiempo, fuera de la tolerancia de sugerirPagosQr pero a menos de este % del monto. */
export const DIFERENCIA_MAXIMA_REVISION = 0.1

/** El movimiento suelto más parecido a un pago por monto, dentro de ±10 min del cobro y con una diferencia menor al 10 %. */
function movimientoCercano(pago: PagoDigital, sueltos: MovimientoBancoPeriodo[]): MovimientoBancoPeriodo | undefined {
  const parecidos = sueltos
    .map((m) => ({ m, dif: Math.abs(m.importeBs - pago.montoBs), min: Math.abs(new Date(m.fechaTransaccion).getTime() - new Date(pago.creadoEn).getTime()) / MIN_MS }))
    .filter((x) => x.min <= ESPERA_QR_MIN && x.dif > 0 && x.dif < pago.montoBs * DIFERENCIA_MAXIMA_REVISION)
    .sort((a, b) => a.dif - b.dif || a.min - b.min)
  return parecidos[0]?.m
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })
const bs = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const quien = (valor?: string) => (valor ? valor.split('@')[0] : '')
const esAutomatico = (valor?: string | null) => !valor || valor.startsWith('auto:')

/** Cómo se confirmó un pago verificado (lo usan la nota de la fila y el detalle). */
export function comoSeConfirmo(pago: PagoDigital, movimiento?: MovimientoBancoPeriodo): { tipo: 'automatica' | 'vinculado' | 'a_mano'; texto: string } {
  if (movimiento) {
    if (esAutomatico(movimiento.vinculadoPor)) return { tipo: 'automatica', texto: 'Coincidencia automática' }
    return { tipo: 'vinculado', texto: `Vinculado por ${quien(movimiento.vinculadoPor)}` }
  }
  return { tipo: 'a_mano', texto: `A mano por ${quien(pago.verificadoPor) || 'gerente'}` }
}

/**
 * Una fila por pago QR/transferencia y una por cada movimiento del banco sin vincular.
 * `movimientosSinVincular` es la lista de 48 h que ya usa Supervisión: de ahí salen los candidatos de sugerirPagosQr.
 */
export function clasificarFilas(entrada: { pagos: PagoDigital[]; movimientos: MovimientoBancoPeriodo[]; sinVincular: MovimientoBancoPeriodo[]; ahoraMs: number }): FilaQr[] {
  const vinculadoAPago = new Map(entrada.movimientos.filter((m) => m.ventaPagoId).map((m) => [m.ventaPagoId as string, m] as const))
  const candidatosPorPago = new Map(sugerirPagosQr(
    entrada.pagos.filter((p) => p.metodo === 'QR' && p.estadoVerificacion === 'PENDIENTE').map((p) => ({ ventaPagoId: p.ventaPagoId, montoBs: p.montoBs, creadoEn: p.creadoEn })),
    entrada.sinVincular.map((m) => ({ id: m.id, importeBs: m.importeBs, fechaTransaccion: m.fechaTransaccion })),
  ).map((s) => [s.pago.ventaPagoId, s.candidatos[0]?.movimiento.id] as const))
  const sueltoPorId = new Map(entrada.sinVincular.map((m) => [m.id, m] as const))

  const filasPago = entrada.pagos.map((pago): FilaQr => {
    const movimiento = vinculadoAPago.get(pago.ventaPagoId)
    const base = { clave: `p-${pago.ventaPagoId}`, tipo: 'pago' as const, hora: pago.creadoEn, pago, montoCajaBs: pago.montoBs }
    if (pago.estadoVerificacion === 'VERIFICADO') {
      const como = comoSeConfirmo(pago, movimiento)
      const dif = movimiento ? redondear(movimiento.importeBs - pago.montoBs) : undefined
      const nota = como.tipo === 'automatica' ? `Banco ${hhmm(movimiento!.fechaTransaccion)} · automático`
        : como.tipo === 'vinculado' ? `Banco ${hhmm(movimiento!.fechaTransaccion)} · ${como.texto.toLowerCase()}`
        : `Verificado a mano por ${quien(pago.verificadoPor) || 'gerente'}`
      return { ...base, estado: 'verificado', movimiento, montoBancoBs: movimiento?.importeBs, diferenciaBs: dif, nota: dif ? `${nota} · Diferencia ${dif < 0 ? '−' : '+'} Bs ${bs(Math.abs(dif))}` : nota }
    }
    if (pago.estadoVerificacion === 'PENDIENTE') {
      const edadMin = (entrada.ahoraMs - new Date(pago.creadoEn).getTime()) / MIN_MS
      const candidatoId = candidatosPorPago.get(pago.ventaPagoId)
      // Un movimiento que casi coincide pero fuera de la tolerancia (p. ej. Bs 48,50 contra Bs 50,00) se muestra al instante como «monto distinto».
      const candidato = (candidatoId ? sueltoPorId.get(candidatoId) : undefined) ?? (pago.metodo === 'QR' ? movimientoCercano(pago, entrada.sinVincular) : undefined)
      const dentroDeTolerancia = !!candidatoId
      if (edadMin <= ESPERA_QR_MIN && (!candidato || dentroDeTolerancia)) return { ...base, estado: 'esperando', nota: 'Esperando al banco' }
      if (candidato) {
        const dif = redondear(candidato.importeBs - pago.montoBs)
        return { ...base, estado: 'monto_distinto', candidato, montoBancoBs: candidato.importeBs, diferenciaBs: dif, nota: `Banco Bs ${bs(candidato.importeBs)} · Diferencia ${dif < 0 ? '−' : '+'} Bs ${bs(Math.abs(dif))}` }
      }
      return { ...base, estado: 'sin_confirmar', nota: 'Sin pago en el banco' }
    }
    // RECHAZADO u otro: se muestra como no confirmado, con su motivo.
    return { ...base, estado: 'sin_confirmar', nota: pago.estadoVerificacion === 'RECHAZADO' ? 'Rechazado a mano' : 'Sin pago en el banco' }
  })

  const filasSueltas = entrada.movimientos.filter((m) => !m.ventaPagoId).map((m): FilaQr => ({
    clave: `m-${m.id}`, tipo: 'movimiento', estado: 'sin_vincular', hora: m.fechaTransaccion, movimiento: m, montoBancoBs: m.importeBs, nota: 'Llegó sin ticket',
  }))
  return [...filasPago, ...filasSueltas].sort((a, b) => b.hora.localeCompare(a.hora))
}

export interface ResumenQrBanco {
  verificados: { n: number; bs: number }
  esperando: { n: number; bs: number; haceMin: number | null }
  sinConfirmar: { n: number; bs: number }
  sinVincular: { n: number; bs: number }
}

/** Las 4 celdas. «Sin vincular» usa los movimientos de las últimas 48 h (la misma fuente que Supervisión), no el filtro de fecha. */
export function resumirCeldas(filas: FilaQr[], sinVincular48h: MovimientoBancoPeriodo[], ahoraMs: number): ResumenQrBanco {
  const suma = (fs: FilaQr[]) => redondear(fs.reduce((t, f) => t + (f.montoCajaBs ?? f.montoBancoBs ?? 0), 0))
  const de = (e: EstadoComprobacion) => filas.filter((f) => f.estado === e)
  const esperando = de('esperando')
  const masAntiguo = esperando.reduce<number | null>((min, f) => { const t = new Date(f.hora).getTime(); return min == null || t < min ? t : min }, null)
  const sinConfirmar = [...de('sin_confirmar'), ...de('monto_distinto')]
  return {
    verificados: { n: de('verificado').length, bs: suma(de('verificado')) },
    esperando: { n: esperando.length, bs: suma(esperando), haceMin: masAntiguo == null ? null : Math.max(0, Math.floor((ahoraMs - masAntiguo) / MIN_MS)) },
    sinConfirmar: { n: sinConfirmar.length, bs: suma(sinConfirmar) },
    sinVincular: { n: sinVincular48h.length, bs: redondear(sinVincular48h.reduce((t, m) => t + m.importeBs, 0)) },
  }
}

/** Insignia de la pestaña: movimientos sin vincular + pagos QR pendientes. */
export const insigniaQrBanco = (movimientosSinVincular: number, pagosQrPendientes: number): number => movimientosSinVincular + pagosQrPendientes

export type FiltroQr = 'todos' | 'verificados' | 'esperando' | 'sin_confirmar' | 'sin_vincular'

export const filtrarFilas = (filas: FilaQr[], filtro: FiltroQr, busqueda: string): FilaQr[] => {
  const termino = busqueda.trim().toLowerCase()
  const porEstado = (f: FilaQr) => filtro === 'todos'
    || (filtro === 'verificados' && f.estado === 'verificado')
    || (filtro === 'esperando' && f.estado === 'esperando')
    || (filtro === 'sin_confirmar' && (f.estado === 'sin_confirmar' || f.estado === 'monto_distinto'))
    || (filtro === 'sin_vincular' && f.estado === 'sin_vincular')
  const porTexto = (f: FilaQr) => !termino || [f.pago?.numero, f.pago?.referencia, f.movimiento?.bancoId, f.pago ? bs(f.pago.montoBs) : '', f.movimiento ? bs(f.movimiento.importeBs) : '', String(f.pago?.montoBs ?? ''), String(f.movimiento?.importeBs ?? '')]
    .some((campo) => !!campo && campo.toLowerCase().includes(termino))
  return filas.filter((f) => porEstado(f) && porTexto(f))
}

export type PeriodoQr = 'hoy' | 'ayer' | '7d'

/** Rango [desde, hasta) en hora local del navegador (Bolivia en las cajas). */
export function rangoDePeriodo(periodo: PeriodoQr, ahora: Date): { desde: Date; hasta: Date } {
  const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate())
  const dia = 24 * 60 * MIN_MS
  if (periodo === 'hoy') return { desde: inicioHoy, hasta: new Date(inicioHoy.getTime() + dia) }
  if (periodo === 'ayer') return { desde: new Date(inicioHoy.getTime() - dia), hasta: inicioHoy }
  return { desde: new Date(inicioHoy.getTime() - 6 * dia), hasta: new Date(inicioHoy.getTime() + dia) }
}

/** Pasos del detalle de comprobación (artboard 7): se marcan según lo que ya pasó. */
export function pasosDeComprobacion(fila: FilaQr): { titulo: string; detalle: string; hecho: boolean }[] {
  const pago = fila.pago
  const mov = fila.movimiento ?? fila.candidato
  const diffMin = pago && mov ? Math.round((new Date(mov.fechaTransaccion).getTime() - new Date(pago.creadoEn).getTime()) / MIN_MS) : null
  const comparado = !!pago && !!mov
  const verificado = fila.estado === 'verificado'
  const como = pago && verificado ? comoSeConfirmo(pago, fila.movimiento) : null
  const mismoMonto = fila.diferenciaBs === 0
  return [
    { titulo: 'Cobro registrado en caja', detalle: pago ? `${pago.metodo === 'QR' ? 'QR de la tienda' : 'Transferencia'} · Bs ${bs(pago.montoBs)} · ${hhmm(pago.creadoEn)}` : '—', hecho: !!pago },
    { titulo: 'Pago recibido en el banco', detalle: mov ? `${hhmm(mov.fechaTransaccion)} · Bs ${bs(mov.importeBs)}` : 'Todavía no llega al banco', hecho: !!mov },
    { titulo: 'Montos y hora comparados', detalle: comparado ? `${mismoMonto ? 'Mismo monto' : `Diferencia ${fila.diferenciaBs! < 0 ? '−' : '+'} Bs ${bs(Math.abs(fila.diferenciaBs ?? 0))}`}, ${diffMin === 0 ? 'a la misma hora' : `${Math.abs(diffMin!)} min ${diffMin! >= 0 ? 'después' : 'antes'} del cobro`}` : 'Pendiente', hecho: comparado },
    { titulo: 'Ticket verificado', detalle: como ? (como.tipo === 'automatica' ? 'Automático' : como.texto) : 'Pendiente', hecho: verificado },
  ]
}
