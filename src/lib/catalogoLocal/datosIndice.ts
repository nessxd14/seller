import type { DatosCatalogo, FilaIdentificador, FilaPresentacionCatalogo } from '../../domain/catalog/catalogoLocal'
import type { ProductoRow } from '../../domain/catalog/mapeoProducto'
import type { EstadoCatalogo, PresentacionCatalogo, ProductoCatalogo } from './tipos'

// Local rows → the input of `construirIndice`, with the same filters the network loader used:
// active products, every presentation (the index drops inactive ones), active identifiers.
// Missing keys (jsonb_strip_nulls) become null.

const productoARow = (fila: ProductoCatalogo, familias: EstadoCatalogo['tablas']['familias']): ProductoRow => {
  const familia = fila.familia_id != null ? familias.get(fila.familia_id) : undefined
  return {
    id: fila.id,
    nombre: fila.nombre,
    sku_interno: fila.sku ?? null,
    marca: fila.marca ?? null,
    unidad_base: fila.unidad_base ?? null,
    precio_base: fila.precio_base ?? null,
    precio_mayoreo: fila.precio_mayoreo ?? null,
    precio_institucion: fila.precio_institucion ?? null,
    precio_corporativo: fila.precio_corporativo ?? null,
    activo: fila.activo === true,
    imagen_url: fila.imagen_url ?? null,
    imagen_miniatura_url: fila.imagen_miniatura_url ?? null,
    // Not in the snapshot and not read by rowToProduct.
    stock_min: null,
    punto_reorden: null,
    familia_id: fila.familia_id ?? null,
    familia: familia ? { nombre: familia.nombre } : null,
  }
}

const presentacionARow = (fila: PresentacionCatalogo): FilaPresentacionCatalogo => ({
  presentacion_id: fila.id,
  producto_id: fila.producto_id,
  nombre: fila.nombre,
  // factor_unidad_base is never null in v_presentacion_precio (checked 2026-12-10).
  factor_unidad_base: fila.factor ?? 1,
  es_base: fila.es_base === true,
  activo: fila.activo ?? null,
  precio_retail: fila.precio_retail ?? null,
  precio_mayoreo: fila.precio_mayoreo ?? null,
  precio_institucion: fila.precio_institucion ?? null,
  precio_corporativo: fila.precio_corporativo ?? null,
  tiene_precio_propio: fila.precio_propio ?? null,
  vende_tienda: fila.vende_tienda ?? null,
  vende_almacen: fila.vende_almacen ?? null,
})

export const datosParaIndice = ({ tablas }: EstadoCatalogo): DatosCatalogo => {
  const productos: ProductoRow[] = []
  for (const fila of tablas.productos.values()) if (fila.activo === true) productos.push(productoARow(fila, tablas.familias))
  const identificadores: FilaIdentificador[] = []
  for (const fila of tablas.identificadores.values()) {
    if (fila.activo === true) identificadores.push({ id: fila.id, presentacion_id: fila.presentacion_id, tipo: fila.tipo, valor: fila.valor, es_principal: fila.es_principal ?? null })
  }
  return {
    productos: productos.sort((a, b) => a.id - b.id),
    presentaciones: [...tablas.presentaciones.values()].map(presentacionARow),
    identificadores: identificadores.sort((a, b) => a.id - b.id),
  }
}

/** Distinct brands and the count of active products without one, like `listBrands` over the network. */
export const marcasLocales = ({ tablas }: EstadoCatalogo): { marcas: string[]; sinMarca: number } => {
  const marcas = new Set<string>()
  let sinMarca = 0
  for (const fila of tablas.productos.values()) {
    if (fila.activo !== true) continue
    // Same as `.or('marca.is.null,marca.eq.')`: null or exactly empty counts as "sin marca".
    if (fila.marca == null || fila.marca === '') sinMarca += 1
    if (fila.marca && fila.marca.trim()) marcas.add(fila.marca)
  }
  return { marcas: [...marcas].sort((a, b) => a.localeCompare(b, 'es')), sinMarca }
}
