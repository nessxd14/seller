// Indicador de stock de las tarjetas del catálogo de Venta. Solo informa: nunca bloquea
// la venta (las reglas de venta siguen en isLineBlocking / control LIBRE).

export type EstadoStock = 'ambos' | 'almacen' | 'tienda' | 'agotado'

export interface EstadoStockConfig {
  etiqueta: string
  /** "r,g,b" para usar dentro de rgba(var(--estado-rgb), a). */
  rgb: string
  texto: string
}

export const ESTADOS_STOCK: readonly EstadoStock[] = ['ambos', 'almacen', 'tienda', 'agotado']

export const ESTADO_STOCK_CONFIG: Readonly<Record<EstadoStock, EstadoStockConfig>> = {
  ambos: { etiqueta: 'En ambos', rgb: '22,163,74', texto: '#15803d' },
  almacen: { etiqueta: 'Solo almacén', rgb: '37,99,235', texto: '#1d4ed8' },
  tienda: { etiqueta: 'Solo tienda', rgb: '234,88,12', texto: '#9a3412' },
  agotado: { etiqueta: 'Sin existencias', rgb: '220,38,38', texto: '#b91c1c' },
}

const positivo = (n: number | null | undefined): boolean => typeof n === 'number' && Number.isFinite(n) && n > 0

/** Estado según las cantidades vendibles. ≤ 0, NaN o undefined cuentan como 0. */
export function estadoStock(tienda: number | null | undefined, almacen: number | null | undefined): EstadoStock {
  const t = positivo(tienda)
  const a = positivo(almacen)
  if (t && a) return 'ambos'
  if (a) return 'almacen'
  if (t) return 'tienda'
  return 'agotado'
}
