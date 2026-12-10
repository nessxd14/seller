import { estadoDesdeFilas } from './estado'
import { ESQUEMA_CATALOGO, TABLAS_CATALOGO, type CambiosCatalogo, type EstadoCatalogo, type FilasCatalogo, type TablaCatalogo } from './tipos'

// Catalog storage. One IndexedDB database per Supabase project, one object store per table
// (keyed by `id`) plus `meta`. Every write (rows + meta) happens in a single transaction, so the
// stored version never gets ahead of the stored data.

export interface MetaCatalogo { schema: number; version: number; updatedAt: number }

export interface AlmacenCatalogo {
  /** `null` when empty or written by another schema: the caller takes a snapshot. */
  leer(): Promise<EstadoCatalogo | null>
  guardarCompleto(estado: EstadoCatalogo): Promise<void>
  /**
   * Writes only the changed rows; `estado` is the resulting state (its meta is stored).
   * Returns `false` without writing when storage already holds a newer version (another tab
   * synced first): applying an older delta on top of it would mix versions.
   */
  guardarCambios(cambios: CambiosCatalogo, estado: EstadoCatalogo): Promise<boolean>
}

const VERSION_BASE = 1
const STORE_META = 'meta'
const CLAVE_META = 'meta'

const metaDe = (estado: EstadoCatalogo): MetaCatalogo => ({ schema: estado.schema, version: estado.version, updatedAt: estado.updatedAt })

const pedido = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

const terminada = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Transacción de catálogo abortada'))
  })

const abrir = (nombre: string): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(nombre, VERSION_BASE)
    req.onupgradeneeded = () => {
      const db = req.result
      for (const tabla of TABLAS_CATALOGO) if (!db.objectStoreNames.contains(tabla)) db.createObjectStore(tabla, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('Base de catálogo bloqueada por otra pestaña'))
  })

const STORES: readonly string[] = [...TABLAS_CATALOGO, STORE_META]

export const crearAlmacenIndexedDb = (nombre: string): AlmacenCatalogo => {
  let conexion: Promise<IDBDatabase> | null = null
  const db = (): Promise<IDBDatabase> => {
    if (!conexion) {
      conexion = abrir(nombre).then((abierta) => {
        // Another tab upgrading the database: release it and reopen on the next call.
        abierta.onversionchange = () => { abierta.close(); conexion = null }
        return abierta
      })
      conexion.catch(() => { conexion = null })
    }
    return conexion
  }

  return {
    async leer() {
      const tx = (await db()).transaction(STORES, 'readonly')
      const meta = (await pedido(tx.objectStore(STORE_META).get(CLAVE_META))) as MetaCatalogo | undefined
      if (!meta || meta.schema !== ESQUEMA_CATALOGO) return null
      const filas = {} as Record<TablaCatalogo, unknown[]>
      await Promise.all(TABLAS_CATALOGO.map(async (tabla) => { filas[tabla] = await pedido(tx.objectStore(tabla).getAll()) }))
      return estadoDesdeFilas(filas as FilasCatalogo, meta.version, meta.updatedAt)
    },

    async guardarCompleto(estado) {
      const tx = (await db()).transaction(STORES, 'readwrite')
      const listo = terminada(tx)
      for (const tabla of TABLAS_CATALOGO) {
        const store = tx.objectStore(tabla)
        store.clear()
        for (const fila of estado.tablas[tabla].values()) store.put(fila)
      }
      tx.objectStore(STORE_META).put(metaDe(estado), CLAVE_META)
      await listo
    },

    async guardarCambios(cambios, estado) {
      const tx = (await db()).transaction(STORES, 'readwrite')
      const listo = terminada(tx)
      // Read and write in the same transaction: no other tab can write in between.
      const guardada = (await pedido(tx.objectStore(STORE_META).get(CLAVE_META))) as MetaCatalogo | undefined
      if (guardada && guardada.schema === ESQUEMA_CATALOGO && guardada.version > estado.version) {
        await listo
        return false
      }
      for (const tabla of TABLAS_CATALOGO) {
        const store = tx.objectStore(tabla)
        for (const fila of cambios[tabla].upserts) store.put(fila)
        for (const id of cambios[tabla].borrados) store.delete(id)
      }
      tx.objectStore(STORE_META).put(metaDe(estado), CLAVE_META)
      await listo
      return true
    },
  }
}

/** Same contract kept in memory: browsers without IndexedDB (some private modes) and tests. */
export const crearAlmacenMemoria = (inicial: EstadoCatalogo | null = null): AlmacenCatalogo & { actual(): EstadoCatalogo | null } => {
  let guardado = inicial
  return {
    actual: () => guardado,
    leer: async () => (guardado && guardado.schema === ESQUEMA_CATALOGO ? guardado : null),
    guardarCompleto: async (estado) => { guardado = estado },
    guardarCambios: async (_cambios, estado) => {
      if (guardado && guardado.version > estado.version) return false
      guardado = estado
      return true
    },
  }
}

export const hayIndexedDb = (): boolean => typeof indexedDB !== 'undefined'
