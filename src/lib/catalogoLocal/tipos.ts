// Shapes returned by the `catalogo_snapshot()` / `catalogo_delta(p_desde)` RPCs.
// The server applies jsonb_strip_nulls: every optional key may be missing, and missing means null.

/** Payload schema this client understands. Schema 2 adds the product-level channel prices. */
export const ESQUEMA_CATALOGO = 2

export interface ProductoCatalogo {
  id: number
  nombre: string
  sku?: string | null
  marca?: string | null
  unidad_base?: string | null
  precio_base?: number | string | null
  precio_mayoreo?: number | string | null
  precio_institucion?: number | string | null
  precio_corporativo?: number | string | null
  activo?: boolean | null
  familia_id?: number | null
  imagen_url?: string | null
  imagen_miniatura_url?: string | null
  tipo?: string | null
  libro_categoria_id?: number | null
  etiqueta_interna?: string | null
  temporada?: string | null
  tamano_caja?: number | string | null
}

/** Prices are computed by the server (v_presentacion_precio): never recompute them here. */
export interface PresentacionCatalogo {
  id: number
  producto_id: number
  nombre: string
  es_base?: boolean | null
  activo?: boolean | null
  factor?: number | string | null
  contiene_id?: number | null
  contiene_cantidad?: number | string | null
  precio_retail?: number | string | null
  precio_mayoreo?: number | string | null
  precio_institucion?: number | string | null
  precio_corporativo?: number | string | null
  precio_municipal?: number | string | null
  precio_propio?: boolean | null
  vende_tienda?: boolean | null
  vende_almacen?: boolean | null
}

export interface IdentificadorCatalogo {
  id: number
  presentacion_id: number
  valor: string
  tipo: string
  activo?: boolean | null
  es_principal?: boolean | null
}

export interface FamiliaCatalogo { id: number; nombre: string }

export interface UbicacionCatalogo {
  id: number
  sucursal_id?: number | null
  codigo_zona?: string | null
  activo?: boolean | null
  [campo: string]: unknown
}

export interface SucursalCatalogo {
  id: number
  nombre?: string | null
  tipo?: string | null
  activo?: boolean | null
  control_stock_default?: string | null
  [campo: string]: unknown
}

export interface FilasPorTabla {
  productos: ProductoCatalogo
  presentaciones: PresentacionCatalogo
  identificadores: IdentificadorCatalogo
  familias: FamiliaCatalogo
  ubicaciones: UbicacionCatalogo
  sucursales: SucursalCatalogo
}

export type TablaCatalogo = keyof FilasPorTabla

export const TABLAS_CATALOGO: readonly TablaCatalogo[] = ['productos', 'presentaciones', 'identificadores', 'familias', 'ubicaciones', 'sucursales']

/** `borrados[].t` is the Postgres table name written by the delete trigger. */
export const TABLA_POR_NOMBRE_SQL: Readonly<Record<string, TablaCatalogo>> = {
  producto: 'productos',
  presentacion: 'presentaciones',
  identificador: 'identificadores',
  familia: 'familias',
  ubicacion: 'ubicaciones',
  sucursal: 'sucursales',
}

export type TablasCatalogo = { readonly [K in TablaCatalogo]: ReadonlyMap<number, FilasPorTabla[K]> }

export interface EstadoCatalogo {
  readonly schema: number
  readonly version: number
  /** When this state was last written to storage (ms epoch). */
  readonly updatedAt: number
  readonly tablas: TablasCatalogo
}

export type FilasCatalogo = { [K in TablaCatalogo]: FilasPorTabla[K][] }

export interface SnapshotCatalogo extends FilasCatalogo { schema: number; version: number }

export interface BorradoCatalogo { t: string; id: number }

export interface DeltaCatalogo extends FilasCatalogo {
  schema: number
  version: number
  reset: boolean
  borrados: BorradoCatalogo[]
}

/** What a delta changed, per table: rows to put and ids to delete. Used for the storage write. */
export type CambiosCatalogo = {
  readonly [K in TablaCatalogo]: { readonly upserts: readonly FilasPorTabla[K][]; readonly borrados: readonly number[] }
}
