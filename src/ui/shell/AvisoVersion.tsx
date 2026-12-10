import { RefreshCw } from 'lucide-react'
import { useId } from 'react'
import { Button } from '../primitives/Button'
import s from './AvisoVersion.module.css'

export const MOTIVO_ACTUALIZAR_BLOQUEADO = 'Termina lo que estás haciendo primero'

/**
 * Barra delgada y no bloqueante: «Hay una versión nueva del Seller». Vista tonta: quien la
 * monta decide cuándo mostrarla, si «Actualizar» está bloqueado y qué hace cada botón.
 */
export function AvisoVersion({ bloqueado, onActualizar, onMasTarde }: { bloqueado: boolean; onActualizar: () => void; onMasTarde: () => void }) {
  const hintId = useId()
  return (
    <div className={s.bar} data-seller-ui-flotante="" role="status" aria-live="polite">
      <span className={s.text}><RefreshCw aria-hidden />Hay una versión nueva del Seller.</span>
      <span className={s.actions}>
        <span title={bloqueado ? MOTIVO_ACTUALIZAR_BLOQUEADO : undefined}>
          <Button size="sm" variant="primary" disabled={bloqueado} aria-describedby={bloqueado ? hintId : undefined} onClick={onActualizar}>Actualizar</Button>
        </span>
        {bloqueado && <span id={hintId} className={s.hint}>{MOTIVO_ACTUALIZAR_BLOQUEADO}</span>}
        <Button size="sm" variant="ghost" onClick={onMasTarde}>Más tarde</Button>
      </span>
    </div>
  )
}
