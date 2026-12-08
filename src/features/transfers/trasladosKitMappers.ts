import type { TransferRecord } from '../../application/shared/models'
import { diasEnTransito } from '../../domain/sales/transfers'
import type { TransferRecord as KitTransfer, TransferStatus } from '../../ui/operaciones/types'
import { fechaFmt, fmtQty, mmss, motivoLabel, nombreSucursal } from './transferFormat'

const estados: Record<TransferRecord['estado'], TransferStatus> = { SOLICITADO: 'pending', EN_TRANSITO: 'transit', RECIBIDO: 'received', CANCELADO: 'cancelled', RECHAZADO: 'cancelled' }

/** Traslado del dominio → registro de la bandeja del kit. `now` mueve la cuenta para revertir. */
export function toTrasladoRecord(t: TransferRecord, now: number): KitTransfer {
  const restante = t.reversibleHasta ? new Date(t.reversibleHasta).getTime() - now : 0
  const dias = diasEnTransito(t, now)
  return {
    id: t.id,
    number: t.numero,
    reason: motivoLabel[t.motivo],
    subject: t.referencia || motivoLabel[t.motivo],
    from: nombreSucursal(t.sucursalOrigenId),
    to: nombreSucursal(t.sucursalDestinoId),
    status: estados[t.estado],
    statusLabel: t.estado === 'RECHAZADO' ? 'Rechazado' : undefined,
    lines: t.lines.map((linea) => ({
      key: linea.id, name: linea.name, sku: linea.sku,
      requested: linea.cantidadPresentacion ?? linea.cantidadBase,
      requestedLabel: `${fmtQty(linea.cantidadPresentacion ?? linea.cantidadBase)} ${linea.presentacionNombre ?? 'uds.'}`,
    })),
    timeline: [
      { label: 'Solicitud registrada', at: fechaFmt(t.solicitadoEn) },
      ...(t.solicitadoPor ? [{ label: 'Solicitado por', at: t.solicitadoPor }] : []),
      ...(t.tandaDeId ? [{ label: `Faltante de traslado #${t.tandaDeId}`, at: `Tanda ${t.numeroTanda}` }] : []),
    ],
    footnotes: [
      ...(t.estado === 'EN_TRANSITO' && restante > 0 ? [`${mmss(restante)} para revertir el despacho.`] : []),
      ...(dias > 0 ? [`${dias} días sin recepción registrada.`] : []),
    ],
  }
}
