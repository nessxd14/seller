import { useEffect, useState } from 'react'
import { turnoService } from '../infrastructure/services'
import { featureFlags } from '../config/featureFlags'

// Brief Caja-1 B2: el pie ya no es texto fijo — refleja el turno real ("Caja Tienda ·
// Turno de <nombre>" o "Caja cerrada"). En modo mock no hay turno de cajero (ver
// CashPage.tsx), así que conserva el texto de siempre.
export function useTurnoFooterLabel(sessionId: string | null): string {
  const [label, setLabel] = useState('Caja 01 · En línea')
  useEffect(() => {
    if (!featureFlags.supabase) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- refleja el turno abierto/cerrado en cuanto cambia sessionId
    if (!sessionId) { setLabel('Caja cerrada'); return }
    let cancelled = false
    void turnoService.getSesionAbierta().then((sesion) => {
      if (cancelled) return
      setLabel(sesion ? `${sesion.cajaNombre} · Turno de ${sesion.abiertaPor ?? 'cajero'}` : 'Caja cerrada')
    })
    return () => { cancelled = true }
  }, [sessionId])
  return label
}
