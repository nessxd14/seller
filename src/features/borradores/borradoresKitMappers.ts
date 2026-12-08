import type { BorradorOperacionTipo } from '../../application/shared/models'
import { ventaLineTotalCents } from '../../domain/sales/ventaPricing'
import type { OperationRecord } from '../../ui/comercial/types'
import { tipoBorradorLabel, type FilaBorrador } from './borradorFila'

const clases: Record<BorradorOperacionTipo, OperationRecord['kind']> = { VENTA: 'sale', VENTA_DIRECTA: 'vtd', TRASLADO: 'transfer', COTIZACION: 'quote' }
const fecha = (valor: string) => new Date(valor).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })

/** Borrador guardado → registro del kit. Un traslado no tiene importes. */
export function toBorradorRecord(fila: FilaBorrador): OperationRecord {
  const { borrador, cliente, lineas, totalCents, titulo, vencido, texto } = fila
  const tipo = tipoBorradorLabel[borrador.tipo]
  return {
    id: fila.id,
    kind: clases[borrador.tipo],
    title: titulo,
    subtitle: [cliente, tipo, fecha(borrador.actualizadoEn)].filter(Boolean).join(' · '),
    amount: totalCents ?? 0,
    hideAmount: totalCents === null,
    status: { label: vencido ? 'Vencido' : 'Vigente', tone: vencido ? 'amber' : 'green', title: texto },
    // Todavía no se pueden retomar cotizaciones desde Borradores.
    actionDisabled: borrador.tipo === 'COTIZACION',
    preview: {
      title: titulo,
      subtitle: tipo,
      facts: [...(cliente ? [['Cliente', cliente] as [string, string]] : []), ['Guardado', fecha(borrador.actualizadoEn)], [vencido ? 'Venció' : 'Vence', fecha(borrador.expiraEn)]],
      lines: lineas.map((linea, index) => ({
        key: `${linea.id}:${index}`,
        name: linea.nombre,
        detail: `${linea.cantidad} ${linea.presentacionNombre ?? linea.unidadMedida ?? 'uds.'}${linea.sku ? ` · ${linea.sku}` : ''}`,
        amount: totalCents === null ? undefined : ventaLineTotalCents(linea),
      })),
      linesNote: lineas.length ? String(lineas.length) : undefined,
      totalLabel: 'Total del borrador',
    },
  }
}
