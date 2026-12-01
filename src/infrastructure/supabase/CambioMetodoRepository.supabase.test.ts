import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('./supabaseClient', () => ({ supabase: { rpc } }))
import { cambioMetodoRepository } from './CambioMetodoRepository.supabase'

beforeEach(() => rpc.mockReset())

describe('RPC de cambio de método de pago', () => {
  it('solicitar manda los cuatro parámetros y mapea el resultado', async () => {
    rpc.mockResolvedValue({ data: { solicitud_id: 7, venta_id: 5, numero: 'VTA-5', estado: 'SOLICITADA' }, error: null })
    const r = await cambioMetodoRepository.solicitar({ ventaPagoId: '11', metodoNuevo: 'QR', motivoTipo: 'QR_MARCADO_EFECTIVO', detalle: 'Pagó con QR y marqué efectivo' })
    expect(rpc).toHaveBeenCalledWith('solicitar_cambio_metodo_pago', { p_venta_pago_id: 11, p_metodo_nuevo: 'QR', p_motivo_tipo: 'QR_MARCADO_EFECTIVO', p_detalle: 'Pagó con QR y marqué efectivo' })
    expect(r).toEqual({ solicitudId: '7', ventaId: '5', numero: 'VTA-5', estado: 'SOLICITADA' })
  })

  it('retirar, aprobar y rechazar llaman a su RPC con ids numéricos', async () => {
    rpc.mockResolvedValue({ data: {}, error: null })
    await cambioMetodoRepository.retirar('7')
    expect(rpc).toHaveBeenLastCalledWith('retirar_solicitud_cambio_metodo', { p_solicitud_id: 7 })
    await cambioMetodoRepository.aprobar('7', '  ok  ')
    expect(rpc).toHaveBeenLastCalledWith('aprobar_solicitud_cambio_metodo', { p_solicitud_id: 7, p_nota: 'ok' })
    await cambioMetodoRepository.aprobar('7')
    expect(rpc).toHaveBeenLastCalledWith('aprobar_solicitud_cambio_metodo', { p_solicitud_id: 7, p_nota: null })
    await cambioMetodoRepository.rechazar('7', 'No hay QR en el banco')
    expect(rpc).toHaveBeenLastCalledWith('rechazar_solicitud_cambio_metodo', { p_solicitud_id: 7, p_nota: 'No hay QR en el banco' })
  })

  it('listar usa SOLICITADA por defecto, acepta null (todos) y mapea a camelCase con el hint', async () => {
    rpc.mockResolvedValue({ data: [
      { id: 7, venta_id: 5, numero: 'VTA-5', cliente: 'Ana', venta_pago_id: 11, sesion_caja_id: 3, sesion_estado: 'ABIERTA', metodo_anterior: 'EFECTIVO', metodo_nuevo: 'QR', monto: '92.50',
        motivo_tipo: 'QR_MARCADO_EFECTIVO', detalle: 'Pagó con QR', estado: 'SOLICITADA', solicitado_por: 'caja@x.com', solicitado_en: '2026-12-01T10:00:00Z', cobro_en: '2026-12-01T09:58:00Z',
        banco_hint: { tipo: 'QR_ENCONTRADO', importe: 92.5, fecha: '2026-12-01T09:59:00Z', banco_id: 'BNB' } },
      { id: 8, venta_id: 6, numero: null, venta_pago_id: 12, sesion_caja_id: 3, sesion_estado: 'ABIERTA', metodo_anterior: 'QR', metodo_nuevo: 'EFECTIVO', monto: 10,
        motivo_tipo: 'OTRO', detalle: 'detalle largo', estado: 'SOLICITADA', solicitado_en: '2026-12-01T10:01:00Z', banco_hint: { tipo: 'SIN_QR_EN_BANCO' } },
    ], error: null })
    const lista = await cambioMetodoRepository.listar()
    expect(rpc).toHaveBeenCalledWith('listar_solicitudes_cambio_metodo', { p_estado: 'SOLICITADA', p_limite: 50 })
    expect(lista[0]).toMatchObject({ id: '7', ventaPagoId: '11', montoBs: 92.5, metodoAnterior: 'EFECTIVO', metodoNuevo: 'QR', solicitadoPor: 'caja@x.com', bancoHint: { tipo: 'QR_ENCONTRADO', importe: 92.5, bancoId: 'BNB' } })
    expect(lista[1].bancoHint).toEqual({ tipo: 'SIN_QR_EN_BANCO' })
    await cambioMetodoRepository.listar(null, 20)
    expect(rpc).toHaveBeenLastCalledWith('listar_solicitudes_cambio_metodo', { p_estado: null, p_limite: 20 })
  })

  it('un hint desconocido o ausente en una resuelta no inventa nada', async () => {
    rpc.mockResolvedValue({ data: [{ id: 9, venta_id: 6, numero: 'V', venta_pago_id: 1, sesion_caja_id: 1, sesion_estado: 'CERRADA', metodo_anterior: 'QR', metodo_nuevo: 'EFECTIVO', monto: 1, motivo_tipo: 'OTRO', detalle: 'detalle largo', estado: 'APROBADA', solicitado_en: 'x', banco_hint: null }], error: null })
    expect((await cambioMetodoRepository.listar(null))[0].bancoHint).toBeUndefined()
  })

  it('propaga el mensaje de la base', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'El turno ya cerró.' } })
    await expect(cambioMetodoRepository.retirar('1')).rejects.toThrow('El turno ya cerró.')
  })
})
