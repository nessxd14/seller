import { empresaStore } from './empresaStore'
import { getDocumentoEmpresaSignedUrl } from '../infrastructure/supabase/DocumentosEmpresaStorage'

/** La URL firmada dura 1 h: se reutiliza 50 min y después se vuelve a firmar. */
export const QR_COBRO_URL_CACHE_MS = 50 * 60 * 1000

let cache: { path: string; url: string | null; en: number } | null = null

export function resetQrCobroCache(): void { cache = null }

/** ¿Hay un QR estático cargado? (no mira el modo: el modo API todavía no existe). */
export const hayQrCobro = (): boolean => !!empresaStore.qrCobroPath

/**
 * URL firmada de la imagen del QR de la tienda, o null si no hay QR o no se pudo firmar. La firma la hace SIEMPRE el
 * Seller del cajero: la tablet (rol `pantalla`) no tiene acceso al bucket y solo recibe la URL ya firmada.
 */
export async function obtenerUrlQrCobro(ahora: number = Date.now()): Promise<string | null> {
  const path = empresaStore.qrCobroPath
  if (!path) return null
  if (cache && cache.path === path && cache.url && ahora - cache.en < QR_COBRO_URL_CACHE_MS) return cache.url
  const url = (await getDocumentoEmpresaSignedUrl(path)) || null
  cache = { path, url, en: ahora }
  return url
}
