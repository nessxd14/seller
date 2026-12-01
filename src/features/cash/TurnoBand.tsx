import { ArrowDownLeft, ArrowUpRight, LockKeyhole, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { TurnoResumen, TurnoSesion } from '../../application/shared/models'
import { InfoHint } from '../../components/InfoHint'
import { formatMoney, money } from '../../domain/common/money'

const bs = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const MINUTO_MS = 60_000
const ESTADO_TURNO: Record<TurnoSesion['estado'], string> = { ABIERTA: 'Abierto', EN_REVISION: 'En revisión', CERRADA: 'Cerrado' }

type Pista = { title: string; text: string }
export type AccionTurno = 'GASTO' | 'REMESA' | 'INYECCION'

const hhmm = (d: Date) => d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })

/** Cuánto lleva abierto el turno («2 h 5 min»); se refresca cada minuto y se detiene al cerrarse. */
function useDuracion(sesion: TurnoSesion): string {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), MINUTO_MS); return () => window.clearInterval(id) }, [])
  const endAt = sesion.cerradaEn ? new Date(sesion.cerradaEn).getTime() : now
  const minutos = Math.max(0, Math.round((endAt - new Date(sesion.abiertaEn).getTime()) / MINUTO_MS))
  const horas = Math.floor(minutos / 60)
  return `${horas > 0 ? `${horas} h ` : ''}${minutos % 60} min`
}

/**
 * Banda del turno (una fila, degradado del héroe): estado, cajero, esperado (solo gerente) y
 * las acciones del turno. `readOnly` (vista remota del gerente) no muestra acciones.
 */
export function TurnoBand({ sesion, isManager, resumen, updatedAt, readOnly, hints, onAccion, onCerrarTurno, onActualizar }: {
  sesion: TurnoSesion
  isManager: boolean
  resumen: TurnoResumen | null
  updatedAt: Date | null
  readOnly: boolean
  hints: { gasto: Pista; remesa: Pista; inyeccion: Pista }
  onAccion: (accion: AccionTurno) => void
  onCerrarTurno: () => void
  onActualizar: () => void
}) {
  const duracion = useDuracion(sesion)
  return <section className="turno-banda" aria-label="Turno">
    <div className="turno-banda-turno">
      <p className="turno-banda-linea"><strong className={`cash-status ${sesion.estado.toLowerCase()}`}>● {ESTADO_TURNO[sesion.estado]}</strong><span>Turno #{sesion.id}</span> · <span>{sesion.cajaNombre}</span></p>
      <h2>{sesion.abiertaPor ?? 'Cajero'}</h2>
      <p className="turno-banda-desde">
        Desde {new Date(sesion.abiertaEn).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })} · {duracion} · {updatedAt ? `actualizado ${hhmm(updatedAt)}` : 'actualizando…'}
        <button type="button" className="turno-banda-refrescar" aria-label="Actualizar" title="Actualizar" onClick={onActualizar}><RefreshCw aria-hidden="true" /></button>
      </p>
      {sesion.cerradaEn && <p className="turno-banda-desde">Cerrado {new Date(sesion.cerradaEn).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })}</p>}
    </div>
    {/* B3: esperado/diferencia NUNCA para un cajero — solo si isManager, y aun así el dato viene de
        resumen_turno (ya redactado server-side para cajero), nunca recalculado acá. */}
    {isManager && <div className="turno-banda-esperado">
      <span>Efectivo esperado</span>
      <strong>{resumen?.esperadoEfectivoBs != null ? formatMoney(money(Math.round(resumen.esperadoEfectivoBs * 100))) : '—'}</strong>
      {resumen?.diferenciaRelevoBs ? <small>Relevo: {resumen.diferenciaRelevoBs >= 0 ? '+' : ''}{bs(resumen.diferenciaRelevoBs)}</small> : null}
    </div>}
    {!readOnly && <div className="turno-banda-acciones" role="toolbar" aria-label="Acciones del turno">
      <span className="cash-action-with-hint"><button type="button" className="turno-action-gasto" onClick={() => onAccion('GASTO')}><ArrowUpRight aria-hidden="true" /> Registrar gasto</button><InfoHint title={hints.gasto.title} text={hints.gasto.text} /></span>
      <span className="cash-action-with-hint"><button type="button" onClick={() => onAccion('REMESA')}><ArrowUpRight aria-hidden="true" /> Remesa</button><InfoHint title={hints.remesa.title} text={hints.remesa.text} /></span>
      <span className="cash-action-with-hint"><button type="button" onClick={() => onAccion('INYECCION')}><ArrowDownLeft aria-hidden="true" /> Inyección</button><InfoHint title={hints.inyeccion.title} text={hints.inyeccion.text} /></span>
      <button type="button" className="turno-action-cerrar" onClick={onCerrarTurno}><LockKeyhole aria-hidden="true" /> Cerrar turno</button>
    </div>}
  </section>
}
