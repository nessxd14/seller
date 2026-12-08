import { describe, expect, it } from 'vitest'
import type { TransferRecord } from '../../application/shared/models'
import { toTrasladoRecord } from './trasladosKitMappers'

const traslado = (cambios: Partial<TransferRecord> = {}): TransferRecord => ({
  id: '1', numero: 'TRA-1', motivo: 'REPOSICION', estado: 'SOLICITADO', sucursalOrigenId: 1, sucursalDestinoId: 2,
  solicitadoPor: 'Ana', solicitadoEn: '2026-10-01T10:00:00Z', creadoEn: '2026-10-01T10:00:00Z',
  lines: [{ id: '11', productId: '1', name: 'Cajas', sku: 'C-1', cantidadBase: 24, cantidadPresentacion: 2, presentacionNombre: 'Caja', cantidadDespachada: 0, estado: 'POR_DESPACHAR' }],
  ...cambios,
})
const ahora = Date.parse('2026-10-01T10:00:00Z')

describe('toTrasladoRecord', () => {
  it('muestra número, recorrido y la cantidad en la presentación pedida', () => {
    const record = toTrasladoRecord(traslado(), ahora)
    expect(record).toMatchObject({ number: 'TRA-1', subject: 'Reposición', from: 'Almacén Central', to: 'Tienda', status: 'pending' })
    expect(record.lines[0]).toMatchObject({ requestedLabel: '2 Caja' })
    expect(record.lines[0].atOrigin).toBeUndefined()
  })

  it('cuenta el tiempo que queda para revertir', () => {
    const record = toTrasladoRecord(traslado({ estado: 'EN_TRANSITO', reversibleHasta: '2026-10-01T10:02:05Z' }), ahora)
    expect(record.status).toBe('transit')
    expect(record.footnotes).toContain('2:05 para revertir el despacho.')
  })

  it('distingue rechazado de cancelado', () => {
    expect(toTrasladoRecord(traslado({ estado: 'RECHAZADO' }), ahora)).toMatchObject({ status: 'cancelled', statusLabel: 'Rechazado' })
    expect(toTrasladoRecord(traslado({ estado: 'CANCELADO' }), ahora).statusLabel).toBeUndefined()
  })
})
