import { Check, Clock, X } from 'lucide-react'
import { ESTADO_QR_TEXTO, estadoQrDe, metodoVisual, TIPOS_CAJA, type EstadoQr, type TipoCajaId } from './iconosCaja'
import { Tooltip } from './Tooltip'

const bs = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const MAX_ICONOS = 2
const ESTADO_QR_CORTO: Record<EstadoQr, string> = { verificado: 'verificado', esperando: 'esperando', 'sin-confirmar': 'sin confirmar', 'monto-distinto': 'monto distinto' }

export interface PagoVisual { metodo: string; montoBs?: number; estadoVerificacion?: string }

/** Círculo tintado del tipo de movimiento. Con `onClick` es un botón que filtra por ese tipo. */
export function TipoIcono({ tipo, tamano = 28, titulo, onClick }: { tipo: TipoCajaId; tamano?: 28 | 30 | 40; titulo?: string; onClick?: () => void }) {
  const v = TIPOS_CAJA[tipo]
  const Icono = v.icono
  const estilo = { background: v.bg, color: v.ink }
  const clase = `tipo-icono t${tamano}`
  if (!onClick) return <span className={clase} style={estilo} aria-hidden="true"><Icono /></span>
  return <button type="button" className={`${clase} tipo-icono-boton`} style={estilo} aria-label={`Filtrar por ${v.label}`} title={titulo} onClick={onClick}><Icono aria-hidden="true" /></button>
}

const PUNTO_QR: Record<EstadoQr, { icono: typeof Check; clase: string }> = {
  verificado: { icono: Check, clase: 'ok' },
  esperando: { icono: Clock, clase: 'espera' },
  'sin-confirmar': { icono: X, clase: 'error' },
  'monto-distinto': { icono: Check, clase: 'distinto' },
}

/** Punto de 12 px (abajo a la derecha del icono QR): ✓ verificado, reloj esperando, ✕ sin confirmar, ámbar monto distinto. */
export function PuntoQr({ estado }: { estado: EstadoQr }) {
  const { icono: Icono, clase } = PUNTO_QR[estado]
  return <span className={`punto-qr ${clase}`} aria-hidden="true"><Icono /></span>
}

/** Texto del tooltip: un método → «Efectivo» / «QR · verificado por el banco»; varios → «Mixto · …». */
export function textoMetodos(pagos: PagoVisual[]): string {
  if (pagos.length === 0) return 'Sin método'
  const detalle = (p: PagoVisual) => {
    const nombre = metodoVisual(p.metodo).label
    if (pagos.length === 1) return p.metodo === 'QR' ? `${nombre} · ${ESTADO_QR_TEXTO[estadoQrDe(p.estadoVerificacion ?? 'OK')]}` : nombre
    const monto = p.montoBs != null ? ` Bs ${bs(p.montoBs)}` : ''
    const estado = p.metodo === 'QR' && p.estadoVerificacion ? ` (${ESTADO_QR_CORTO[estadoQrDe(p.estadoVerificacion)]})` : ''
    return `${nombre}${monto}${estado}`
  }
  return pagos.length === 1 ? detalle(pagos[0]) : `Mixto · ${pagos.map(detalle).join(' · ')}`
}

/**
 * Cuadrados de método de pago. Varios métodos se solapan (−7 px, aro blanco) en orden de pago:
 * los dos primeros más un «+N» oscuro. Siempre con tooltip accesible.
 */
export function MetodosIconos({ pagos }: { pagos: PagoVisual[] }) {
  const visibles = pagos.slice(0, MAX_ICONOS)
  const extra = pagos.length - visibles.length
  return <Tooltip texto={textoMetodos(pagos)} className="metodos-iconos-envoltura">
    <span className="metodos-iconos" data-total={pagos.length}>
      {visibles.map((p, i) => {
        const v = metodoVisual(p.metodo)
        const Icono = v.icono
        return <span key={`${p.metodo}-${i}`} className="metodo-icono" style={{ background: v.bg, color: v.ink }}>
          <Icono aria-hidden="true" />
          {p.metodo === 'QR' && p.estadoVerificacion && <PuntoQr estado={estadoQrDe(p.estadoVerificacion)} />}
        </span>
      })}
      {extra > 0 && <span className="metodo-icono metodo-icono-mas">+{extra}</span>}
    </span>
  </Tooltip>
}

/** Icono suelto de método (para pagos por verificar) con punto de estado. */
export function MetodoIconoGrande({ metodo, estadoVerificacion }: { metodo: string; estadoVerificacion?: string }) {
  const v = metodoVisual(metodo)
  const Icono = v.icono
  return <span className="metodo-icono grande" style={{ background: v.bg, color: v.ink }} aria-hidden="true">
    <Icono />
    {metodo === 'QR' && estadoVerificacion && <PuntoQr estado={estadoQrDe(estadoVerificacion)} />}
  </span>
}
