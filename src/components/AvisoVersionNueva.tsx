import { useEffect, useState } from 'react'
import { AvisoVersion } from '../ui'
import { useVersionNueva } from '../hooks/useVersionNueva'
import { hayVentanaModalAbierta, useHayTrabajoRegistrado } from '../context/trabajoEnCurso'

/** «Más tarde» esconde la barra este tiempo. */
export const POSPONER_AVISO_MS = 30 * 60_000

/** true mientras haya una ventana modal abierta. Solo observa el DOM si `activo`. */
function useVentanaModalAbierta(activo: boolean): boolean {
  const [abierta, setAbierta] = useState(false)
  useEffect(() => {
    if (!activo || typeof MutationObserver === 'undefined') return
    const revisar = () => setAbierta(hayVentanaModalAbierta())
    revisar()
    const observador = new MutationObserver(revisar)
    observador.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-modal'] })
    return () => observador.disconnect()
  }, [activo])
  return activo && abierta
}

/**
 * Aviso «Versión nueva disponible». Nunca recarga solo: «Actualizar» queda deshabilitado mientras
 * haya trabajo en curso (carrito con líneas, una ventana de cobro/pago/VTD/arqueo abierta, una
 * cotización o pedido sin enviar, una operación de piso) y la barra sigue a la vista.
 * No agrega tráfico a Supabase: solo lee /version.json del propio sitio.
 */
export function AvisoVersionNueva({ recargar = () => window.location.reload() }: { recargar?: () => void }) {
  const { hayNueva } = useVersionNueva()
  const [pospuestoHasta, setPospuestoHasta] = useState(0)
  const trabajoRegistrado = useHayTrabajoRegistrado()
  const visible = hayNueva && pospuestoHasta === 0
  const ventanaAbierta = useVentanaModalAbierta(visible)

  useEffect(() => {
    if (!pospuestoHasta) return
    const id = window.setTimeout(() => setPospuestoHasta(0), Math.max(0, pospuestoHasta - Date.now()))
    return () => window.clearTimeout(id)
  }, [pospuestoHasta])

  if (!visible) return null
  return <AvisoVersion bloqueado={trabajoRegistrado || ventanaAbierta} onActualizar={recargar} onMasTarde={() => setPospuestoHasta(Date.now() + POSPONER_AVISO_MS)} />
}
