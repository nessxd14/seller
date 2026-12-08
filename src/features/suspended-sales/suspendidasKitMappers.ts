import type { QuoteDraft } from '../../application/shared/models'
import { ventaLineTotalCents } from '../../domain/sales/ventaPricing'
import type { OperationRecord } from '../../ui/comercial/types'
import type { FilaSuspendida } from './SuspendedSalesPage'

const fecha = (valor: string) => new Date(valor).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })

/**
 * Fila de Suspendidas → registro del kit. `quote` es el detalle de la cotización elegida:
 * undefined mientras se consulta, null si falló. Las ventas locales ya traen su carrito.
 */
export function toSuspendidaRecord(fila: FilaSuspendida, quote?: QuoteDraft | null): OperationRecord {
  const tipo = fila.type === 'retail' ? 'Venta suspendida' : 'Cotización en borrador'
  const lines = fila.sale
    ? fila.sale.cart.map((linea) => ({ key: String(linea.id), name: linea.nombre, detail: `${linea.cantidad} ${linea.presentacionNombre ?? 'uds.'}`, amount: ventaLineTotalCents(linea) }))
    : (quote?.lines ?? []).map((linea) => ({ key: linea.id, name: linea.name, detail: `${linea.quantity} ${linea.presentacionNombre ?? 'uds.'}` }))
  return {
    id: fila.id,
    kind: fila.type === 'retail' ? 'sale' : 'quote',
    title: fila.customer,
    subtitle: [tipo, fila.number ?? fila.channel].join(' · '),
    amount: fila.totalCents,
    preview: {
      title: fila.customer,
      subtitle: quote?.asunto || tipo,
      facts: [['Canal', fila.channel], ...(fila.number ? [['Cotización', fila.number] as [string, string]] : []), ['Guardado', fecha(fila.date)]],
      lines,
      linesNote: lines.length ? String(lines.length) : undefined,
      linesStatus: fila.sale || quote ? undefined : quote === null ? 'No se pudo cargar el detalle de la cotización.' : 'Consultando productos…',
      totalLabel: fila.sale ? 'Total de la venta' : 'Total de la cotización',
    },
  }
}
