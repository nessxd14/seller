import type { Product } from '../../types'
import type { StockProduct } from '../../ui/operaciones/types'

const cents = (bolivianos: number) => Math.round(bolivianos * 100)

/**
 * Producto del catálogo → fila del kit. Sin disponibilidad consultada, `stockNote` dice
 * por qué no hay cifras: nunca se muestran ceros inventados.
 */
export function toStockProduct(product: Product, disponibilidad?: { tiendaVendible: number; almacenVendible: number }, errorStock = false): StockProduct {
  return {
    id: String(product.id),
    name: product.nombre,
    sku: product.sku,
    detail: product.categoria || 'Catálogo de productos',
    subtitle: [product.sku, product.codigoBarra].filter(Boolean).join(' · '),
    barcode: product.codigoBarra ?? '',
    imageUrl: product.imagenMiniaturaUrl ?? product.imagenUrl ?? undefined,
    prices: { retail: cents(product.precioRetail), mayoreo: cents(product.precioMayoreo), institucional: cents(product.precioInstitucional), corporativo: cents(product.precioCorporativo) },
    shop: Math.max(0, disponibilidad?.tiendaVendible ?? 0),
    warehouse: Math.max(0, disponibilidad?.almacenVendible ?? 0),
    stockNote: disponibilidad ? undefined : errorStock ? 'Sin verificar' : 'Consultando…',
  }
}

/** Canales que no tienen precio propio y usan el de Retail. */
export function notasDePrecio(product: Product) {
  const heredado = (canal: 'mayoreo' | 'institucional' | 'corporativo') => product.preciosHeredados?.[canal] ? 'Precio de Retail' : undefined
  return { mayoreo: heredado('mayoreo'), institucional: heredado('institucional'), corporativo: heredado('corporativo') }
}
