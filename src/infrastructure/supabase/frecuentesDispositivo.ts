/**
 * Ranking de Frecuentes guardado en el dispositivo (localStorage). Solo se guardan los ids, en
 * orden: los productos (precio, nombre, activo) se siguen leyendo frescos en cada apertura.
 *
 * El ranking es de 30 días y no cambia minuto a minuto, pero calcularlo pagina toda
 * v_reporte_productos_vendidos (vista lenta). Vale 6 h y se recalcula al cambiar el día en
 * Bolivia (la primera apertura del día). Si localStorage falla o el JSON está roto, se calcula
 * como antes.
 */

export const FRECUENTES_TTL_MS = 6 * 3_600_000
const PREFIJO = 'seller:frecuentes:v1'

/** El ranking no se filtra por sucursal: la clave lleva `all`. */
export const claveFrecuentes = (limit: number, sucursalId?: number | null): string =>
  `${PREFIJO}:${sucursalId ?? 'all'}:${limit}`

const fechaBolivia = (epochMs: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date(epochMs))

const storage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Ids del ranking guardado si sigue vigente; null si no hay, venció, cambió el día o está roto. */
export const leerRankingFrecuentes = (clave: string, ahora: number = Date.now()): number[] | null => {
  try {
    const crudo = storage()?.getItem(clave)
    if (!crudo) return null
    const valor = JSON.parse(crudo) as { at?: unknown; ids?: unknown }
    const { at, ids } = valor ?? {}
    if (typeof at !== 'number' || !Number.isFinite(at)) return null
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'number' && Number.isFinite(id))) return null
    if (ahora - at >= FRECUENTES_TTL_MS || at > ahora) return null
    if (fechaBolivia(at) !== fechaBolivia(ahora)) return null
    return ids as number[]
  } catch {
    return null
  }
}

export const guardarRankingFrecuentes = (clave: string, ids: readonly number[], ahora: number = Date.now()): void => {
  try {
    storage()?.setItem(clave, JSON.stringify({ at: ahora, ids }))
  } catch {
    // Sin espacio o sin permiso: la próxima apertura vuelve a calcular, como antes.
  }
}
