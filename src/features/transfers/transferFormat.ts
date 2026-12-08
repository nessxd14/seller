import type { TransferMotivo } from '../../application/shared/models'

export const motivoLabel: Record<TransferMotivo, string> = { VENTA_DIRECTA: 'Venta directa', REPOSICION: 'Reposición', DEVOLUCION: 'Devolución' }
// Brief K: mismos ids que PosContext.tsx / TrasladoTargetPicker (1 = Almacén Central, 2 = Tienda).
export const sucursalLabel: Record<number, string> = { 1: 'Almacén Central', 2: 'Tienda' }
export const nombreSucursal = (id: number) => sucursalLabel[id] ?? `Sucursal ${id}`
export const fmtQty = (n: number) => n.toLocaleString('es-BO', { maximumFractionDigits: 2 })
export const fechaFmt = (iso?: string) => iso ? new Date(iso).toLocaleString('es-BO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
// Brief K: "reusar el helper mmss(ms) que ya existe en PedidosApp.jsx" (WMS) — mismo
// gesto, puerto TS. m:ss, sin ceros a la izquierda en los minutos.
export const mmss = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
