import { useEffect, useState } from 'react'
import { createRefreshGate } from './refreshGate'

/** Cada cuánto se pregunta por una versión nueva mientras la pestaña está visible. */
export const VERSION_CHECK_INTERVAL_MS = 5 * 60_000
export const VERSION_URL = '/version.json'

type Fetcher = (input: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>

/** Versión publicada en el servidor, o null si no se pudo leer (red, 404 en dev, JSON raro). */
export const leerVersionPublicada = async (fetcher: Fetcher = fetch): Promise<string | null> => {
  try {
    const respuesta = await fetcher(VERSION_URL, { cache: 'no-store' })
    if (!respuesta.ok) return null
    const cuerpo = (await respuesta.json()) as { version?: unknown }
    return typeof cuerpo?.version === 'string' && cuerpo.version ? cuerpo.version : null
  } catch {
    return null
  }
}

/**
 * ¿Hay una versión del Seller más nueva que la cargada? Lee `/version.json` del propio origen
 * (Vercel, no Supabase) al montar, cada 5 min con la pestaña visible y al volver a ella (con el
 * gate de 15 s). Los errores de red se ignoran. Una vez detectada, deja de preguntar.
 */
export function useVersionNueva({ actual = __APP_VERSION__, fetcher }: { actual?: string; fetcher?: Fetcher } = {}): { hayNueva: boolean } {
  const [hayNueva, setHayNueva] = useState(false)

  useEffect(() => {
    if (hayNueva) return
    let cancelado = false
    const revisar = () => {
      void leerVersionPublicada(fetcher).then((publicada) => {
        if (!cancelado && publicada && publicada !== actual) setHayNueva(true)
      })
    }
    const gate = createRefreshGate()
    const alVolver = () => { if (document.visibilityState === 'visible') gate(revisar) }
    revisar()
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') revisar() }, VERSION_CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('focus', alVolver)
    return () => {
      cancelado = true
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('focus', alVolver)
    }
  }, [actual, fetcher, hayNueva])

  return { hayNueva }
}
