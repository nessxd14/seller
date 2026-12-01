import type { BancoHint, CambioMetodoMotivo, MetodoCambiable } from '../../application/shared/models'

/** v1: solo tickets con UNA línea de pago. Pendiente de confirmar con Ness; poner en false para aceptar pagos mixtos. */
export const CAMBIO_METODO_SOLO_UN_PAGO = true

export const METODOS_CAMBIABLES: readonly MetodoCambiable[] = ['EFECTIVO', 'QR', 'TRANSFERENCIA']
export const DETALLE_CAMBIO_MIN = 10
export const DETALLE_CAMBIO_MAX = 300
export const NOTA_RECHAZO_CAMBIO_MIN = 5

export const TEXTO_PAGO_MIXTO = 'Ticket con pago mixto: pide la corrección al gerente'
export const TEXTO_TURNO_CERRADO = 'El turno ya cerró'
export const TEXTO_SOLICITUD_ABIERTA = 'Ya hay una solicitud de cambio de método pendiente'

export const esMetodoCambiable = (metodo: string): metodo is MetodoCambiable => (METODOS_CAMBIABLES as readonly string[]).includes(metodo)

export const ETIQUETA_METODO: Record<MetodoCambiable, string> = { EFECTIVO: 'Efectivo', QR: 'QR', TRANSFERENCIA: 'Transferencia' }

export const MOTIVOS_CAMBIO: { id: CambioMetodoMotivo; etiqueta: string }[] = [
  { id: 'QR_MARCADO_EFECTIVO', etiqueta: 'Pagó con QR, marqué efectivo' },
  { id: 'EFECTIVO_MARCADO_QR', etiqueta: 'Pagó en efectivo, marqué QR' },
  { id: 'CLIENTE_CAMBIO', etiqueta: 'El cliente cambió de idea' },
  { id: 'OTRO', etiqueta: 'Otro' },
]

export interface PagoDeTicket { metodo: string; ventaPagoId?: string }

export type EstadoMenuCambio =
  | { disponible: true; ventaPagoId: string; metodoActual: MetodoCambiable }
  | { disponible: false; motivo: string }

/**
 * Si «Cambiar método de pago…» se puede usar en una fila de venta.
 * `pagos` son las líneas reales de venta_pago (sin el saldo a favor, que no es una línea de pago).
 */
export function estadoMenuCambio(input: { pagos: PagoDeTicket[]; sesionEstado: string; solicitudAbierta: boolean }): EstadoMenuCambio {
  if (input.sesionEstado !== 'ABIERTA' && input.sesionEstado !== 'EN_REVISION') return { disponible: false, motivo: TEXTO_TURNO_CERRADO }
  if (input.solicitudAbierta) return { disponible: false, motivo: TEXTO_SOLICITUD_ABIERTA }
  if (CAMBIO_METODO_SOLO_UN_PAGO && input.pagos.length !== 1) return { disponible: false, motivo: TEXTO_PAGO_MIXTO }
  const pago = input.pagos[0]
  if (!pago || !pago.ventaPagoId || !esMetodoCambiable(pago.metodo)) return { disponible: false, motivo: 'Solo se cambian pagos en efectivo, QR o transferencia' }
  return { disponible: true, ventaPagoId: pago.ventaPagoId, metodoActual: pago.metodo }
}

/** Efectivo → QR; cualquier otro → Efectivo. */
export const metodoNuevoPorDefecto = (actual: MetodoCambiable): MetodoCambiable => (actual === 'EFECTIVO' ? 'QR' : 'EFECTIVO')

/** Motivo que corresponde a la dirección elegida; solo existe para Efectivo ↔ QR. */
export function motivoSugerido(anterior: MetodoCambiable, nuevo: MetodoCambiable): CambioMetodoMotivo | null {
  if (anterior === 'EFECTIVO' && nuevo === 'QR') return 'QR_MARCADO_EFECTIVO'
  if (anterior === 'QR' && nuevo === 'EFECTIVO') return 'EFECTIVO_MARCADO_QR'
  return null
}

const bs = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * Efecto de la aprobación sobre el cajón. Solo habla de la diferencia (Bs X), nunca del esperado:
 * el conteo ciego se respeta.
 */
export function notaEfectoCambio(anterior: MetodoCambiable, nuevo: MetodoCambiable, montoBs: number): string {
  const cierre = 'Ness o el gerente revisan la solicitud.'
  if (anterior === 'EFECTIVO' && nuevo === 'QR') return `Al aprobarse, tu cajón esperado baja Bs ${bs(montoBs)} y el cobro pasa a QR por verificar: el sistema lo busca entre los pagos que llegan al QR de la tienda. ${cierre}`
  if (anterior === 'EFECTIVO') return `Al aprobarse, tu cajón esperado baja Bs ${bs(montoBs)} y el cobro pasa a ${ETIQUETA_METODO[nuevo].toLowerCase()} por verificar. ${cierre}`
  if (nuevo === 'EFECTIVO') return `Al aprobarse, tu cajón esperado sube Bs ${bs(montoBs)}. ${cierre}`
  return `Al aprobarse, el cobro pasa de ${ETIQUETA_METODO[anterior].toLowerCase()} a ${ETIQUETA_METODO[nuevo].toLowerCase()} y queda por verificar. Tu cajón no cambia. ${cierre}`
}

export type TonoHint = 'ok' | 'warn'
export interface HintUi { tono: TonoHint; chip: string; texto: string; verificado: boolean }

/** Chip de la bandeja del gerente según `banco_hint`. «Verificado» = verde, entra en «Aprobar los N verificados». */
export function hintUi(hint: BancoHint | undefined, hora: (iso: string) => string): HintUi {
  switch (hint?.tipo) {
    case 'QR_ENCONTRADO': return { tono: 'ok', chip: 'QR encontrado', texto: `Bs ${bs(hint.importe)} · ${hora(hint.fecha)} · al QR de la tienda`, verificado: true }
    case 'SIN_QR_EN_BANCO': return { tono: 'ok', chip: 'Sin QR en banco', texto: 'Confirma el cambio', verificado: true }
    default: return { tono: 'warn', chip: 'No encontrado', texto: 'Revisar antes de aprobar', verificado: false }
  }
}
