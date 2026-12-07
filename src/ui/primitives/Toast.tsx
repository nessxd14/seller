import { CircleCheck } from 'lucide-react'
import s from './Toast.module.css'

/** Aviso corto abajo al centro («Turno abierto.», «Cuaderno agregado.»). */
export function Toast({ message }: { message: string | null }) {
  if (!message) return null
  return <div className={s.toast} role="status"><CircleCheck aria-hidden />{message}</div>
}
