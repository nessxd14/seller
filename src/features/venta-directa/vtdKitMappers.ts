import { faltanteTexto, vtdEstadoLabels, type VtdCajaAlmacenInfo } from '../../application/shared/cajaAlmacen'
import type { VentaDirectaRecord, VtdPorCobrar } from '../../application/shared/models'
import { antiguedadMinutos, VTD_ANTIGUEDAD_AVISO_MIN } from '../../domain/sales/vtd'
import type { VtdPayment, VtdSale } from '../../ui/venta-directa/types'

/** Mismo criterio que la etiqueta de cobro de la bandeja anterior. */
export function estadoCobroVtd(venta?: VentaDirectaRecord, pagoPosterior?: boolean): VtdPayment {
  if (venta && venta.paidCents > 0) return 'paid'
  if (venta?.pagoPosterior || pagoPosterior) return 'later'
  // Las VTD históricas anteriores a caja no admiten cobro desde la bandeja.
  if (venta && !venta.cobroExigible) return 'historical'
  return 'unpaid'
}

const entregas: Record<string, string> = { SOLICITADO: 'En verificación', EN_CAJA: 'Material en Caja', ENTREGADO: 'Entregada' }
export const opcionesEntrega = Object.keys(vtdEstadoLabels).map((value) => ({ value, label: entregas[value] ?? vtdEstadoLabels[value] }))

const entregaVtd = (info?: VtdCajaAlmacenInfo, anterior?: VtdPorCobrar): VtdSale['delivery'] => {
  const estado = info?.entrega ?? (anterior?.estado === 'COMPLETADA' ? 'ENTREGADO' : undefined)
  if (!estado) return null
  return { label: entregas[estado] ?? vtdEstadoLabels[estado], tone: estado === 'EN_CAJA' || estado === 'ENTREGADO' ? 'green' : 'blue' }
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })

/**
 * Fila de la bandeja → registro del kit. Las ventas del turno traen líneas; las de otros
 * turnos (VtdPorCobrar) solo traen el total.
 */
export function toVtdSale({ id, venta, anterior, info }: { id: string; venta?: VentaDirectaRecord | null; anterior?: VtdPorCobrar | null; info?: VtdCajaAlmacenInfo }): VtdSale {
  const total = venta?.totalCents ?? Math.round((anterior?.totalBs ?? 0) * 100)
  const payment = estadoCobroVtd(venta ?? undefined, anterior?.pagoPosterior)
  const creado = venta?.creadoEn ?? anterior?.creadoEn
  const antiguedad = venta ? antiguedadMinutos(venta.creadoEn) : 0
  const motivo = venta?.pagoPosteriorMotivo ?? anterior?.pagoPosteriorMotivo
  const posterior = (venta?.pagoPosterior && venta.paidCents <= 0) || anterior?.pagoPosterior
  return {
    id,
    number: venta?.numero ?? anterior?.numero ?? `#${id}`,
    customer: venta?.customerName ?? anterior?.clienteNombre ?? 'Cliente sin registrar',
    created: creado ? hora(creado) : '',
    ageLabel: antiguedad >= VTD_ANTIGUEDAD_AVISO_MIN ? `Abierta hace ${antiguedad} min` : undefined,
    stage: 'requested',
    delivery: entregaVtd(info, anterior ?? undefined),
    payment,
    total,
    paid: venta?.paidCents ?? 0,
    previous: !venta,
    shortageText: info?.entrega === 'SOLICITADO' && info.faltante ? `${faltanteTexto(info)}. Ajusta la VTD` : undefined,
    later: posterior ? { reason: motivo ?? '', contact: venta?.pagoPosteriorContacto ?? anterior?.pagoPosteriorContacto ?? '' } : undefined,
    lines: (venta?.lines ?? []).map((line) => ({
      key: line.id, name: line.name, pack: line.presentacionNombre ?? '', sku: line.sku,
      qty: line.cantidadPresentacion, price: line.precioUnitarioCents,
    })),
    timeline: [],
  }
}
