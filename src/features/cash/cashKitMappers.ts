/** Dominio de caja (montos en Bs) → modelo de vista del kit (centavos). Funciones puras. */
import type { AnulacionSolicitud, ArqueoProgramado, Denominaciones, TurnoMovimiento, TurnoResumen, TurnoTicket } from '../../application/shared/models'
import { formatDateTime, type AuditView, type BreakdownGroup, type CashCounts, type CashStage, type ChargeKind, type ChargeView, type RequestView } from '../../ui'
import { estadoArqueoUi, horaCorta, resultadoArqueo } from './arqueos/arqueoUi'
import { metodoVisual } from './ui/iconosCaja'

export const centavos = (bs: number): number => Math.round(bs * 100)

export const toDenominaciones = (counts: CashCounts): Denominaciones =>
  Object.fromEntries(Object.entries(counts).filter(([, qty]) => qty > 0).map(([cents, qty]) => [String(Number(cents) / 100), qty]))

export const fromDenominaciones = (value: Denominaciones): CashCounts =>
  Object.fromEntries(Object.entries(value).map(([bs, qty]) => [centavos(Number(bs)), qty]))

export const cashStage = (hasSession: boolean, declaring: boolean): CashStage =>
  hasSession ? 'open' : declaring ? 'opening' : 'idle'

const ESTADO_AUDITORIA: Record<ArqueoProgramado['estado'], AuditView['status']> = {
  PROGRAMADO: 'Programado', CUMPLIDO: 'Registrado', CUMPLIDO_TARDE: 'Registrado tarde', VENCIDO: 'No realizado', CANCELADO: 'No correspondía',
}

const bsTexto = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Conteo ciego: el dinero de un arqueo solo sale si `verDinero` (gerente/admin). */
export function toAuditView(a: ArqueoProgramado, ahoraMs: number, verDinero: boolean): AuditView {
  const tono = estadoArqueoUi(a, ahoraMs).tono
  const status = a.estado === 'PROGRAMADO' && tono === 'pendiente' ? 'Pendiente' : a.estado === 'PROGRAMADO' && tono === 'vencido' ? 'Vencido' : ESTADO_AUDITORIA[a.estado]
  const view: AuditView = { number: a.numero, status, window: `${horaCorta(a.programadoEn)} – ${horaCorta(a.venceEn)}` }
  if (!verDinero || a.contadoBs == null) return view
  return {
    ...view,
    counted: centavos(a.contadoBs),
    expected: a.esperadoBs == null ? null : centavos(a.esperadoBs),
    result: a.diferenciaBs == null ? undefined : resultadoArqueo(a.diferenciaBs, bsTexto).texto,
  }
}

const tipoDeCobro = (m: TurnoMovimiento): ChargeKind => {
  if (m.tipo === 'VENTA') return m.documento?.startsWith('VTD') ? 'VTD' : 'VTA'
  return m.documento?.startsWith('PED') ? 'Pedido' : 'Anticipo'
}

/** Cobros del turno (ventas, pagos y anticipos). Una venta con varios métodos es un solo cobro. */
export function toCharges(movimientos: TurnoMovimiento[], tickets: TurnoTicket[], solicitudes: AnulacionSolicitud[]): ChargeView[] {
  const anuladas = new Set(movimientos.filter((m) => m.tipo === 'ANULACION' && m.ventaId).map((m) => m.ventaId))
  const enRevision = new Set(solicitudes.filter((s) => s.estado === 'SOLICITADA').map((s) => s.ventaId))
  const porVenta = new Map(tickets.map((t) => [t.ventaId, t]))
  const vistas = new Set<string>()
  return movimientos.flatMap((m) => {
    if (m.tipo !== 'VENTA' && m.tipo !== 'ANTICIPO') return []
    const ticket = m.tipo === 'VENTA' && m.ventaId ? porVenta.get(m.ventaId) : undefined
    if (ticket) {
      if (vistas.has(ticket.ventaId)) return []
      vistas.add(ticket.ventaId)
    }
    const metodos = ticket?.metodos.length ? ticket.metodos.map((p) => p.metodo) : [m.metodo]
    return [{
      id: m.id,
      time: horaCorta(m.creadoEn),
      kind: tipoDeCobro(m),
      reference: m.documento ?? ticket?.numero ?? 'Pago / anticipo',
      customer: m.clienteNombre ?? ticket?.clienteNombre ?? 'Cliente de mostrador',
      method: new Set(metodos).size > 1 ? 'Pago mixto' : metodoVisual(metodos[0]).label,
      amount: centavos(ticket?.totalBs ?? m.montoBs),
      voided: Boolean(m.ventaId && anuladas.has(m.ventaId)),
      inReview: Boolean(m.ventaId && enRevision.has(m.ventaId)),
    }]
  })
}

/** Las retiradas no tienen estado en el kit: siguen en «Mis solicitudes de anulación». */
export const toRequests = (solicitudes: AnulacionSolicitud[]): RequestView[] =>
  solicitudes.filter((s) => s.estado !== 'RETIRADA').map((s) => ({
    id: s.id,
    type: 'void',
    status: s.estado === 'SOLICITADA' ? 'pending' : s.estado === 'APROBADA' ? 'approved' : 'rejected',
    reference: s.numero ?? `Venta ${s.ventaId}`,
    detail: s.motivo,
    amount: centavos(s.total),
    createdLabel: formatDateTime(new Date(s.solicitadaEn)),
  }))

const grupo = (title: string, porMetodo: Record<string, number>, count?: number): BreakdownGroup => {
  const methods = Object.entries(porMetodo).filter(([, v]) => v > 0).map(([m, v]) => ({ method: metodoVisual(m).label, amount: centavos(v) }))
  return { title, amount: methods.reduce((sum, m) => sum + m.amount, 0), count, methods }
}
const detalle = (title: string, total: number, filas: Array<[string, number]> = []): BreakdownGroup =>
  ({ title, amount: centavos(total), methods: filas.map(([method, v]) => ({ method, amount: centavos(v) })) })

/** Mismas cifras que las fichas de siempre; todas salen de `resumen_turno`. */
export function toBreakdown(r: TurnoResumen): BreakdownGroup[] {
  const aprobados = r.gastosPorEstado.aprobado ?? 0
  const porRevisar = r.gastosPorEstado.pendiente ?? 0
  const saldoUsado = r.saldoFavorAplicadoBs ?? 0
  return [
    grupo('Mostrador (VTA)', r.ventasRetailPorMetodo),
    grupo('Ventas directas (VTD)', r.ventasVtdPorMetodo, r.cantidadVtdCobradas),
    grupo('Pagos y anticipos de clientes', r.anticiposPorMetodo),
    detalle('Gastos', aprobados + porRevisar, [['Aprobados', aprobados], ['Por revisar', porRevisar]]),
    detalle('Remesas e inyecciones', r.remesasBs, [['Remesas', r.remesasBs], ['Inyecciones', r.inyeccionesBs]]),
    ...(r.vtdPorCobrar.cantidad > 0 ? [detalle(`VTD por cobrar · ${r.vtdPorCobrar.cantidad} (fuera del arqueo)`, r.vtdPorCobrar.totalBs)] : []),
    ...(saldoUsado > 0 ? [detalle('Saldo de clientes utilizado (fuera del arqueo)', saldoUsado)] : []),
    ...(r.cobrosFueraArqueoBs > 0 ? [detalle('Cobros recibidos por gerencia (fuera del arqueo)', r.cobrosFueraArqueoBs)] : []),
  ]
}
