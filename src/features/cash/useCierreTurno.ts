import { useEffect, useRef, useState } from 'react'
import type { Denominaciones } from '../../application/shared/models'
import { createUuid } from '../../application/shared/createUuid'
import { denominacionesLimpias, denominacionesRestantes, denominacionesTotal } from '../../components/DenominationCount'
import { turnoService } from '../../infrastructure/services'

export const ENTREGA_CIERRE_PREFIJO = 'Entrega de cierre a '

export type PasoCierre = 'cargando' | 'conteo' | 'entrega' | 'confirmar'
export interface EntregaCierre {
  sesionId: string
  registrar: (montoBs: number, motivo: string, idempotencyKey: string) => Promise<void>
}

/**
 * Estado y reglas del cierre en tres pasos (contar → entregar → confirmar). Lo comparten el modal
 * de siempre y el del kit. La entrega se registra como remesa (con idempotencia) recién al
 * confirmar, justo antes del cierre. Sin `entrega` es solo el conteo (arqueo sorpresa).
 */
export function useCierreTurno({ onConfirm, entrega }: {
  onConfirm: (denominaciones: Denominaciones, cajonVacio: boolean) => Promise<void>
  entrega?: EntregaCierre
}) {
  const [paso, setPaso] = useState<PasoCierre>(entrega ? 'cargando' : 'conteo')
  // Entrega de cierre que ya existe en el turno (el cajero la registró y el cierre falló o se
  // canceló): el cajón ya está sin esa plata, así que no se vuelve a pedir el paso 2.
  const [entregaPreviaBs, setEntregaPreviaBs] = useState(0)
  const [contado, setContado] = useState<Denominaciones>({})
  const [cajonEnCero, setCajonEnCero] = useState(false)
  const [entregado, setEntregado] = useState<Denominaciones>({})
  const [receptor, setReceptor] = useState('')
  const [entregaRegistrada, setEntregaRegistrada] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Una clave por instancia del modal (se renueva solo si cambia lo que se entrega).
  const operacion = useRef({ key: createUuid(), content: '' })
  const sesionId = entrega?.sesionId

  useEffect(() => {
    if (!sesionId) return
    let cancelled = false
    turnoService.movimientos(sesionId).then((movimientos) => {
      if (cancelled) return
      setEntregaPreviaBs(movimientos.filter((m) => m.subtipo === 'REMESA' && m.detalle.startsWith(ENTREGA_CIERRE_PREFIJO)).reduce((sum, m) => sum + m.montoBs, 0))
      setPaso('conteo')
    }).catch(() => { if (!cancelled) setPaso('conteo') })
    return () => { cancelled = true }
  }, [sesionId])

  const totalContado = denominacionesTotal(contado)
  const conteoBloqueado = totalContado === 0 && !cajonEnCero
  const totalEntregado = denominacionesTotal(entregado)
  const restantes = denominacionesRestantes(contado, entregado)
  const totalRestante = denominacionesTotal(restantes)
  const entregaValida = totalEntregado > 0 && receptor.trim().length >= 2
  const pideEntrega = !!entrega && entregaPreviaBs === 0 && totalContado > 0

  const confirmar = async () => {
    if (busy || conteoBloqueado) return
    setBusy(true)
    setError('')
    try {
      if (entrega && totalEntregado > 0 && !entregaRegistrada) {
        const motivo = `${ENTREGA_CIERRE_PREFIJO}${receptor.trim()}`
        const content = JSON.stringify([totalEntregado, motivo])
        if (operacion.current.content && operacion.current.content !== content) operacion.current.key = createUuid()
        operacion.current.content = content
        await entrega.registrar(totalEntregado, motivo, operacion.current.key)
        setEntregaRegistrada(true)
      }
      const final = entrega ? restantes : denominacionesLimpias(contado)
      await onConfirm(final, denominacionesTotal(final) === 0)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la entrega. Reintenta.')
    } finally {
      setBusy(false)
    }
  }
  const continuarConteo = () => {
    if (conteoBloqueado) return
    if (!entrega) { void confirmar(); return }
    setPaso(pideEntrega ? 'entrega' : 'confirmar')
  }
  const sinEntrega = () => { setEntregado({}); setReceptor(''); setPaso('confirmar') }

  return {
    paso, setPaso, sesionId, entregaPreviaBs, contado, setContado, cajonEnCero, setCajonEnCero,
    entregado, setEntregado, receptor, setReceptor, entregaRegistrada, error, busy,
    totalContado, conteoBloqueado, totalEntregado, restantes, totalRestante, entregaValida, pideEntrega,
    confirmar, continuarConteo, sinEntrega,
  }
}
