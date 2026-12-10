import {
  ESQUEMA_CATALOGO, TABLA_POR_NOMBRE_SQL, TABLAS_CATALOGO,
  type BorradoCatalogo, type CambiosCatalogo, type DeltaCatalogo, type EstadoCatalogo, type FilasCatalogo,
  type FilasPorTabla, type SnapshotCatalogo, type TablaCatalogo, type TablasCatalogo,
} from './tipos'

// Pure functions: validate server payloads, build the in-memory state and apply deltas.
// No IndexedDB, no Supabase, no timers.

/** The server answered with a payload schema this client does not understand. */
export class ErrorEsquemaCatalogo extends Error {
  constructor(readonly schemaRecibido: unknown) {
    super(`Esquema de catálogo no soportado: ${String(schemaRecibido)} (se espera ${ESQUEMA_CATALOGO})`)
    this.name = 'ErrorEsquemaCatalogo'
  }
}

/** The payload is malformed. The current local data is kept. */
export class ErrorRespuestaCatalogo extends Error {
  constructor(motivo: string) {
    super(`Respuesta de catálogo inválida: ${motivo}`)
    this.name = 'ErrorRespuestaCatalogo'
  }
}

const esObjeto = (valor: unknown): valor is Record<string, unknown> => typeof valor === 'object' && valor !== null && !Array.isArray(valor)

const leerVersion = (valor: unknown): number => {
  const version = Number(valor)
  if (valor == null || !Number.isSafeInteger(version) || version < 0) throw new ErrorRespuestaCatalogo(`versión ${String(valor)}`)
  return version
}

const leerEsquema = (cuerpo: Record<string, unknown>): void => {
  if (cuerpo.schema !== ESQUEMA_CATALOGO) throw new ErrorEsquemaCatalogo(cuerpo.schema)
}

const leerFilas = (cuerpo: Record<string, unknown>, tabla: TablaCatalogo): unknown[] => {
  const filas = cuerpo[tabla] ?? []
  if (!Array.isArray(filas)) throw new ErrorRespuestaCatalogo(`${tabla} no es una lista`)
  for (const fila of filas) {
    if (!esObjeto(fila) || !Number.isSafeInteger(fila.id)) throw new ErrorRespuestaCatalogo(`${tabla} tiene una fila sin id`)
  }
  return filas
}

const leerTablas = (cuerpo: Record<string, unknown>): FilasCatalogo => {
  const tablas = {} as Record<TablaCatalogo, unknown[]>
  for (const tabla of TABLAS_CATALOGO) tablas[tabla] = leerFilas(cuerpo, tabla)
  return tablas as FilasCatalogo
}

export const validarSnapshot = (cuerpo: unknown): SnapshotCatalogo => {
  if (!esObjeto(cuerpo)) throw new ErrorRespuestaCatalogo('el snapshot no es un objeto')
  leerEsquema(cuerpo)
  return { schema: ESQUEMA_CATALOGO, version: leerVersion(cuerpo.version), ...leerTablas(cuerpo) }
}

const vacias = (): FilasCatalogo => ({ productos: [], presentaciones: [], identificadores: [], familias: [], ubicaciones: [], sucursales: [] })

export const validarDelta = (cuerpo: unknown): DeltaCatalogo => {
  if (!esObjeto(cuerpo)) throw new ErrorRespuestaCatalogo('el delta no es un objeto')
  const version = leerVersion(cuerpo.version)
  // A reset answer only carries schema/version/reset: the caller takes a snapshot next.
  if (cuerpo.reset === true) return { schema: Number(cuerpo.schema), version, reset: true, borrados: [], ...vacias() }
  leerEsquema(cuerpo)
  const borrados = cuerpo.borrados ?? []
  if (!Array.isArray(borrados) || !borrados.every((b): b is BorradoCatalogo => esObjeto(b) && typeof b.t === 'string' && Number.isSafeInteger(b.id))) {
    throw new ErrorRespuestaCatalogo('borrados inválidos')
  }
  return { schema: ESQUEMA_CATALOGO, version, reset: false, borrados, ...leerTablas(cuerpo) }
}

const porId = <T extends { id: number }>(filas: readonly T[]): Map<number, T> => new Map(filas.map((fila) => [fila.id, fila]))

export const estadoDesdeFilas = (filas: FilasCatalogo, version: number, updatedAt: number): EstadoCatalogo => ({
  schema: ESQUEMA_CATALOGO,
  version,
  updatedAt,
  tablas: {
    productos: porId(filas.productos),
    presentaciones: porId(filas.presentaciones),
    identificadores: porId(filas.identificadores),
    familias: porId(filas.familias),
    ubicaciones: porId(filas.ubicaciones),
    sucursales: porId(filas.sucursales),
  },
})

export const estadoDesdeSnapshot = (snapshot: SnapshotCatalogo, ahora: number): EstadoCatalogo =>
  estadoDesdeFilas(snapshot, snapshot.version, ahora)

const aplicarEnTabla = <T extends { id: number }>(
  actual: ReadonlyMap<number, T>,
  upserts: readonly T[],
  borrados: readonly number[],
): Map<number, T> => {
  const nueva = new Map(actual)
  for (const fila of upserts) nueva.set(fila.id, fila)
  for (const id of borrados) nueva.delete(id)
  return nueva
}

/** Upserts by id, then deletes. Idempotent: applying the same delta twice gives the same state. */
export const aplicarDelta = (
  estado: EstadoCatalogo,
  delta: DeltaCatalogo,
  ahora: number,
): { estado: EstadoCatalogo; cambios: CambiosCatalogo } => {
  const borradosPorTabla = new Map<TablaCatalogo, number[]>()
  for (const { t, id } of delta.borrados) {
    const tabla = TABLA_POR_NOMBRE_SQL[t]
    if (!tabla) continue
    borradosPorTabla.set(tabla, [...(borradosPorTabla.get(tabla) ?? []), id])
  }
  const cambio = <K extends TablaCatalogo>(tabla: K) => ({ upserts: delta[tabla] as FilasPorTabla[K][], borrados: borradosPorTabla.get(tabla) ?? [] })
  const cambios: CambiosCatalogo = {
    productos: cambio('productos'),
    presentaciones: cambio('presentaciones'),
    identificadores: cambio('identificadores'),
    familias: cambio('familias'),
    ubicaciones: cambio('ubicaciones'),
    sucursales: cambio('sucursales'),
  }
  const tablas: TablasCatalogo = {
    productos: aplicarEnTabla(estado.tablas.productos, cambios.productos.upserts, cambios.productos.borrados),
    presentaciones: aplicarEnTabla(estado.tablas.presentaciones, cambios.presentaciones.upserts, cambios.presentaciones.borrados),
    identificadores: aplicarEnTabla(estado.tablas.identificadores, cambios.identificadores.upserts, cambios.identificadores.borrados),
    familias: aplicarEnTabla(estado.tablas.familias, cambios.familias.upserts, cambios.familias.borrados),
    ubicaciones: aplicarEnTabla(estado.tablas.ubicaciones, cambios.ubicaciones.upserts, cambios.ubicaciones.borrados),
    sucursales: aplicarEnTabla(estado.tablas.sucursales, cambios.sucursales.upserts, cambios.sucursales.borrados),
  }
  return { estado: { schema: ESQUEMA_CATALOGO, version: delta.version, updatedAt: ahora, tablas }, cambios }
}
