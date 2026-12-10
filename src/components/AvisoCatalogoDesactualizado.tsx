import { useSyncExternalStore } from 'react'
import { catalogoLocal } from '../infrastructure/supabase/CatalogoLocal.supabase'

const suscribir = (oyente: () => void) => catalogoLocal.suscribir(oyente)
const leer = () => catalogoLocal.desactualizado()

/**
 * Small, non-blocking marker shown only when the last successful catalog sync is older than
 * 30 min (offline or the server failing). The local catalog keeps working meanwhile.
 */
export function AvisoCatalogoDesactualizado() {
  const desactualizado = useSyncExternalStore(suscribir, leer, () => false)
  if (!desactualizado) return null
  return (
    <span className="aviso-catalogo-desactualizado" role="status" title="No se pudo confirmar el catálogo con el servidor en los últimos 30 minutos. Se siguen usando los datos guardados.">
      Catálogo desactualizado
    </span>
  )
}
