import { describe, expect, it } from 'vitest'
import { CAMBIO_METODO_SOLO_UN_PAGO, estadoMenuCambio, hintUi, metodoNuevoPorDefecto, motivoSugerido, notaEfectoCambio, TEXTO_PAGO_MIXTO, TEXTO_SOLICITUD_ABIERTA, TEXTO_TURNO_CERRADO } from './cambioMetodo'

const hora = () => '10:05'
const unPago = [{ metodo: 'EFECTIVO', ventaPagoId: '11' }]

describe('método nuevo y motivo por defecto', () => {
  it('efectivo → QR; cualquier otro → efectivo', () => {
    expect(metodoNuevoPorDefecto('EFECTIVO')).toBe('QR')
    expect(metodoNuevoPorDefecto('QR')).toBe('EFECTIVO')
    expect(metodoNuevoPorDefecto('TRANSFERENCIA')).toBe('EFECTIVO')
  })
  it('el motivo sigue la dirección solo entre efectivo y QR', () => {
    expect(motivoSugerido('EFECTIVO', 'QR')).toBe('QR_MARCADO_EFECTIVO')
    expect(motivoSugerido('QR', 'EFECTIVO')).toBe('EFECTIVO_MARCADO_QR')
    expect(motivoSugerido('EFECTIVO', 'TRANSFERENCIA')).toBeNull()
    expect(motivoSugerido('TRANSFERENCIA', 'QR')).toBeNull()
  })
})

describe('nota del efecto sobre el cajón', () => {
  it('efectivo → QR baja el cajón y explica la búsqueda del pago', () => {
    const t = notaEfectoCambio('EFECTIVO', 'QR', 92.5)
    expect(t).toContain('tu cajón esperado baja Bs 92,50')
    expect(t).toContain('el cobro pasa a QR por verificar')
    expect(t).toContain('lo busca entre los pagos que llegan al QR de la tienda')
    expect(t.endsWith('Ness o el gerente revisan la solicitud.')).toBe(true)
  })
  it('efectivo → transferencia baja el cajón y pasa a transferencia por verificar', () => {
    const t = notaEfectoCambio('EFECTIVO', 'TRANSFERENCIA', 40)
    expect(t).toContain('baja Bs 40,00')
    expect(t).toContain('pasa a transferencia por verificar')
  })
  it('digital → efectivo sube el cajón', () => {
    expect(notaEfectoCambio('QR', 'EFECTIVO', 40)).toContain('tu cajón esperado sube Bs 40,00')
    expect(notaEfectoCambio('TRANSFERENCIA', 'EFECTIVO', 40)).toContain('sube Bs 40,00')
  })
  it('nunca menciona el total esperado', () => {
    for (const [a, b] of [['EFECTIVO', 'QR'], ['QR', 'EFECTIVO'], ['QR', 'TRANSFERENCIA']] as const) {
      expect(notaEfectoCambio(a, b, 10)).not.toMatch(/total|esperado:? Bs \d+ de/i)
    }
  })
})

describe('estado de «Cambiar método de pago…»', () => {
  it('con un pago y turno abierto o en revisión está disponible', () => {
    expect(estadoMenuCambio({ pagos: unPago, sesionEstado: 'ABIERTA', solicitudAbierta: false })).toEqual({ disponible: true, ventaPagoId: '11', metodoActual: 'EFECTIVO' })
    expect(estadoMenuCambio({ pagos: unPago, sesionEstado: 'EN_REVISION', solicitudAbierta: false }).disponible).toBe(true)
  })
  it('turno cerrado → «El turno ya cerró»', () => {
    expect(estadoMenuCambio({ pagos: unPago, sesionEstado: 'CERRADA', solicitudAbierta: false })).toEqual({ disponible: false, motivo: TEXTO_TURNO_CERRADO })
  })
  it('pago mixto → texto del gerente (mientras la constante esté activa)', () => {
    expect(CAMBIO_METODO_SOLO_UN_PAGO).toBe(true)
    expect(estadoMenuCambio({ pagos: [{ metodo: 'EFECTIVO', ventaPagoId: '1' }, { metodo: 'QR', ventaPagoId: '2' }], sesionEstado: 'ABIERTA', solicitudAbierta: false })).toEqual({ disponible: false, motivo: TEXTO_PAGO_MIXTO })
  })
  it('ya hay una solicitud abierta → deshabilitado', () => {
    expect(estadoMenuCambio({ pagos: unPago, sesionEstado: 'ABIERTA', solicitudAbierta: true })).toEqual({ disponible: false, motivo: TEXTO_SOLICITUD_ABIERTA })
  })
  it('sin id de pago o con un método que no se cambia no hay entrada', () => {
    expect(estadoMenuCambio({ pagos: [{ metodo: 'EFECTIVO' }], sesionEstado: 'ABIERTA', solicitudAbierta: false }).disponible).toBe(false)
    expect(estadoMenuCambio({ pagos: [{ metodo: 'CHEQUE', ventaPagoId: '3' }], sesionEstado: 'ABIERTA', solicitudAbierta: false }).disponible).toBe(false)
  })
})

describe('chip del banco', () => {
  it('QR encontrado: verde con importe, hora y destino', () => {
    expect(hintUi({ tipo: 'QR_ENCONTRADO', importe: 92.5, fecha: '2026-12-01T10:05:00Z' }, hora)).toEqual({ tono: 'ok', chip: 'QR encontrado', texto: 'Bs 92,50 · 10:05 · al QR de la tienda', verificado: true })
  })
  it('sin QR en banco: verde, «Confirma el cambio»', () => {
    expect(hintUi({ tipo: 'SIN_QR_EN_BANCO' }, hora)).toMatchObject({ tono: 'ok', chip: 'Sin QR en banco', texto: 'Confirma el cambio', verificado: true })
  })
  it('no encontrado (o sin dato): ámbar, «Revisar antes de aprobar», no cuenta como verificado', () => {
    expect(hintUi({ tipo: 'NO_ENCONTRADO' }, hora)).toMatchObject({ tono: 'warn', chip: 'No encontrado', texto: 'Revisar antes de aprobar', verificado: false })
    expect(hintUi(undefined, hora).verificado).toBe(false)
  })
})
