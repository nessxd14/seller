// Backend selector facade: swaps between the mock (localStorage) implementations
// and the Supabase-backed implementations based on featureFlags.supabase, while
// keeping the exact same external shape so feature pages don't need to know which
// backend is active. Defaults to mocks (featureFlags.supabase === false).
import { featureFlags } from '../config/featureFlags'
import * as mockServices from './mock/services'
import * as supabaseServices from './supabase/services'
import { mockAuthSessionProvider } from './mock/MockAuthSessionProvider'
import { supabaseAuthSessionProvider } from './supabase/SupabaseAuthSessionProvider'
import { pedidoEdicionSupabase } from './supabase/PedidoEdicion.supabase'
import { pedidoAdjuntosSupabase } from './supabase/PedidoAdjuntos.supabase'
import { pedidoAdjuntosMock } from './mock/PedidoAdjuntos.mock'
import { demandaRepository as demandaSupabase } from './supabase/DemandaRepository.supabase'
import { demandaRepository as demandaMock } from './mock/DemandaRepository.mock'
import { pisoRepository as pisoSupabase } from './supabase/PisoRepository.supabase'
import { pisoRepository as pisoMock } from './mock/PisoRepository.mock'
export { simularCambioDeAlmacen } from './mock/PedidoEdicion.mock'

export const authSessionProvider = featureFlags.supabase ? supabaseAuthSessionProvider : mockAuthSessionProvider

export const quoteService = featureFlags.supabase ? supabaseServices.quoteService : mockServices.quoteService
export const orderService = featureFlags.supabase ? supabaseServices.orderService : mockServices.orderService
// Brief edición de pedidos: pedido_detalle / editar_pedido / línea de tiempo / avisos / resumen de lista.
export const pedidoEdicionService = featureFlags.supabase ? pedidoEdicionSupabase : mockServices.pedidoEdicionService
export const pedidoAdjuntosRepository = featureFlags.supabase ? pedidoAdjuntosSupabase : pedidoAdjuntosMock
export const customerService = featureFlags.supabase ? supabaseServices.customerService : mockServices.customerService
export const productRepository = featureFlags.supabase ? supabaseServices.productRepository : mockServices.productRepository
// "Un cliente busca algo": anota demanda no cubierta (RPC anotar_demanda / demanda_previa).
export const demandaRepository = featureFlags.supabase ? demandaSupabase : demandaMock
// Piso: turno, "Ventas de caja · Es mía" y "Venta no realizada" (RPC piso_turno_*, reclamar_venta, registrar_venta_no_realizada).
export const pisoRepository = featureFlags.supabase ? pisoSupabase : pisoMock
export const getStockByProduct =featureFlags.supabase ? supabaseServices.getStockByProduct : mockServices.getStockByProduct
export const getStockByProductsBatch = featureFlags.supabase ? supabaseServices.getStockByProductsBatch : mockServices.getStockByProductsBatch
export const getDisponibilidadPedido = featureFlags.supabase ? supabaseServices.getDisponibilidadPedido : mockServices.getDisponibilidadPedido
export const getStockBySucursalBatch = featureFlags.supabase ? supabaseServices.getStockBySucursalBatch : mockServices.getStockBySucursalBatch
export const listPresentations = featureFlags.supabase ? supabaseServices.listPresentations : mockServices.listPresentations
export const listLineIdentifiers = featureFlags.supabase ? supabaseServices.listLineIdentifiers : mockServices.listLineIdentifiers
export const listBrands = featureFlags.supabase ? supabaseServices.listBrands : mockServices.listBrands
export const listFrecuentes = featureFlags.supabase ? supabaseServices.listFrecuentes : mockServices.listFrecuentes

// Idempotency dedupe is a client-side concern independent of the backend.
export const sensitiveOperations = mockServices.sensitiveOperations
export const cashService = featureFlags.supabase ? supabaseServices.cashService : mockServices.cashService
export const saleService = featureFlags.supabase ? supabaseServices.saleService : mockServices.saleService
export const transferService = featureFlags.supabase ? supabaseServices.transferService : mockServices.transferService
export const ventaDirectaService = featureFlags.supabase ? supabaseServices.ventaDirectaService : mockServices.ventaDirectaService
export const anulacionService = featureFlags.supabase ? supabaseServices.anulacionService : mockServices.anulacionService
export const borradorOperacionService = featureFlags.supabase ? supabaseServices.borradorOperacionService : mockServices.borradorOperacionService
export const configService = featureFlags.supabase ? supabaseServices.configService : mockServices.configService
export const reportsService = featureFlags.supabase ? supabaseServices.reportsService : mockServices.reportsService
export const comisionesService = featureFlags.supabase ? supabaseServices.comisionesService : mockServices.comisionesService

// Brief Caja-1: solo tiene implementación Supabase — el modo mock sigue con el flujo
// simple de abrir/cerrar caja de siempre (ver CashPage.tsx), así que nunca debería
// llegar a llamar nada de acá; el throw es la señal clara si algún día lo hace.
// Arqueos periódicos: en mock no hay nada programado, así que la lista viene vacía y registrar no hace nada.
const turnoServiceMock: Pick<typeof supabaseServices.turnoService, 'arqueos' | 'arqueoPeriodico'> = {
  arqueos: async () => ({ ahoraServidor: new Date().toISOString(), arqueos: [] }),
  arqueoPeriodico: async () => ({ numero: 0, estado: 'CUMPLIDO' }),
}
export const turnoService = featureFlags.supabase ? supabaseServices.turnoService : new Proxy({} as typeof supabaseServices.turnoService, {
  get(_target, prop) {
    if (prop === 'arqueos' || prop === 'arqueoPeriodico') return turnoServiceMock[prop]
    return () => { throw new Error('turnoService no está disponible en modo mock — CashPage.tsx debe usar el flujo mock de siempre.') }
  },
})

// Piso: solo tiene implementación Supabase (las RPC viven en la base); en modo mock la pantalla
// /piso no puede usarse y el throw es la señal clara.
export const pedidoVendedorService = featureFlags.supabase ? supabaseServices.pedidoVendedorService : new Proxy({} as typeof supabaseServices.pedidoVendedorService, {
  get() { return () => { throw new Error('pedidoVendedorService no está disponible en modo mock.') } },
})
