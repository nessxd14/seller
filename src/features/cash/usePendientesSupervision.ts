import { useCallback } from 'react'
import { anulacionService, cambioMetodoService, turnoService } from '../../infrastructure/services'
import { insigniaQrBanco } from '../../domain/cash/qrBanco'
import { useCashRefresh } from './useCashRefresh'

const longitud = (r: PromiseSettledResult<unknown[]>): number => (r.status === 'fulfilled' ? r.value.length : 0)

/**
 * Total de «Requiere tu acción» para la insignia de la pestaña Supervisión cuando el panel
 * no está montado. Solo cuenta (un fallo suma 0) y no hace nada si `habilitado` es falso.
 */
export function usePendientesSupervision(habilitado: boolean, alContar: (total: number) => void): void {
  const cargar = useCallback(async () => {
    if (!habilitado) return
    const puedeAnular = await anulacionService.puedeAnular().catch(() => false)
    const [anulaciones, cambios, gastos, cierres, faltantes, pagos] = await Promise.allSettled([
      puedeAnular ? anulacionService.listar('SOLICITADA') : Promise.resolve([]),
      puedeAnular ? Promise.resolve().then(() => cambioMetodoService.listar('SOLICITADA')) : Promise.resolve([]),
      turnoService.gastosPendientes(),
      turnoService.turnosEnRevision(),
      turnoService.faltantesPendientes(),
      turnoService.pagosPorVerificar(),
    ])
    alContar([anulaciones, cambios, gastos, cierres, faltantes, pagos].reduce((total, r) => total + longitud(r), 0))
  }, [habilitado, alContar])
  useCashRefresh(cargar, 'supervision-contador')
}

/**
 * Insignia de la pestaña «QR del banco» cuando la pestaña no está abierta: pagos del banco sin vincular (48 h) +
 * cobros QR pendientes. La pestaña abierta informa su propio total.
 */
export function usePendientesQrBanco(habilitado: boolean, alContar: (total: number) => void): void {
  const cargar = useCallback(async () => {
    if (!habilitado) return
    const [sinVincular, pagos] = await Promise.allSettled([
      Promise.resolve().then(() => turnoService.movimientosBancoSinVincular()),
      Promise.resolve().then(() => turnoService.pagosPorVerificar()),
    ])
    const n = (r: PromiseSettledResult<unknown[]>) => (r.status === 'fulfilled' ? r.value.length : 0)
    const qrPendientes = pagos.status === 'fulfilled' ? pagos.value.filter((p) => p.metodo === 'QR').length : 0
    alContar(insigniaQrBanco(n(sinVincular), qrPendientes))
  }, [habilitado, alContar])
  useCashRefresh(cargar, 'qr-banco-contador')
}
