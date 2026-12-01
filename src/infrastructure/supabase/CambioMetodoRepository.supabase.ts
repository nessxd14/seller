// Cambio de método de pago. Llama a las RPC de la migración 20261201120000_cambio_metodo_pago
// (almacen_cation): solicitar / retirar / aprobar / rechazar / listar. Los mensajes de error de
// Postgres ya vienen en español para el usuario: se propagan tal cual vía toError.
import { supabase } from './supabaseClient'
import { toError } from './postgrestError'
import type { CambioMetodoRepository } from '../../application/ports/repositories'
import type { BancoHint, CambioMetodoEstado, CambioMetodoMotivo, CambioMetodoSolicitud, MetodoCambiable } from '../../application/shared/models'

type Id = number | string

interface BancoHintRow { tipo: BancoHint['tipo']; importe?: number | string | null; fecha?: string | null; banco_id?: string | null }
interface SolicitudRow {
  id: Id; venta_id: Id; numero: string | null; cliente?: string | null; venta_pago_id: Id; sesion_caja_id: Id; sesion_estado: string
  metodo_anterior: MetodoCambiable; metodo_nuevo: MetodoCambiable; monto: number | string; motivo_tipo: CambioMetodoMotivo; detalle: string
  estado: CambioMetodoEstado; solicitado_por?: string | null; solicitado_en: string; resuelto_por?: string | null; resuelto_en?: string | null
  nota_resolucion?: string | null; cobro_en?: string | null; banco_hint?: BancoHintRow | null
}

const toHint = (h: BancoHintRow | null | undefined): BancoHint | undefined => {
  if (!h) return undefined
  if (h.tipo === 'QR_ENCONTRADO') return { tipo: 'QR_ENCONTRADO', importe: Number(h.importe ?? 0), fecha: h.fecha ?? '', bancoId: h.banco_id ?? undefined }
  return { tipo: h.tipo === 'SIN_QR_EN_BANCO' ? 'SIN_QR_EN_BANCO' : 'NO_ENCONTRADO' }
}

const rowToSolicitud = (r: SolicitudRow): CambioMetodoSolicitud => ({
  id: String(r.id),
  ventaId: String(r.venta_id),
  numero: r.numero,
  cliente: r.cliente ?? undefined,
  ventaPagoId: String(r.venta_pago_id),
  sesionCajaId: String(r.sesion_caja_id),
  sesionEstado: r.sesion_estado,
  metodoAnterior: r.metodo_anterior,
  metodoNuevo: r.metodo_nuevo,
  montoBs: Number(r.monto),
  motivoTipo: r.motivo_tipo,
  detalle: r.detalle,
  estado: r.estado,
  solicitadoPor: r.solicitado_por ?? undefined,
  solicitadoEn: r.solicitado_en,
  resueltoPor: r.resuelto_por ?? undefined,
  resueltoEn: r.resuelto_en ?? undefined,
  notaResolucion: r.nota_resolucion ?? undefined,
  cobroEn: r.cobro_en ?? undefined,
  bancoHint: toHint(r.banco_hint),
})

export const cambioMetodoRepository: CambioMetodoRepository = {
  async solicitar({ ventaPagoId, metodoNuevo, motivoTipo, detalle }) {
    const { data, error } = await supabase.rpc('solicitar_cambio_metodo_pago', {
      p_venta_pago_id: Number(ventaPagoId), p_metodo_nuevo: metodoNuevo, p_motivo_tipo: motivoTipo, p_detalle: detalle,
    })
    if (error) throw toError(error)
    const r = data as { solicitud_id: Id; venta_id: Id; numero?: string | null }
    return { solicitudId: String(r.solicitud_id), ventaId: String(r.venta_id), numero: r.numero ?? undefined, estado: 'SOLICITADA' }
  },
  async retirar(solicitudId) {
    const { error } = await supabase.rpc('retirar_solicitud_cambio_metodo', { p_solicitud_id: Number(solicitudId) })
    if (error) throw toError(error)
  },
  async aprobar(solicitudId, nota) {
    const { error } = await supabase.rpc('aprobar_solicitud_cambio_metodo', { p_solicitud_id: Number(solicitudId), p_nota: nota?.trim() || null })
    if (error) throw toError(error)
  },
  async rechazar(solicitudId, nota) {
    const { error } = await supabase.rpc('rechazar_solicitud_cambio_metodo', { p_solicitud_id: Number(solicitudId), p_nota: nota })
    if (error) throw toError(error)
  },
  async listar(estado = 'SOLICITADA', limite = 50) {
    const { data, error } = await supabase.rpc('listar_solicitudes_cambio_metodo', { p_estado: estado, p_limite: limite })
    if (error) throw toError(error)
    return ((data ?? []) as SolicitudRow[]).map(rowToSolicitud)
  },
}
