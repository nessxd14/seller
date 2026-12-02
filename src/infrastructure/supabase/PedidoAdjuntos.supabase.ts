import { esTipoDocumentoPedido, type PedidoAdjunto, type PedidoAdjuntosRepository } from '../../domain/orders/pedidoAdjuntos'
import { porLotes } from './paginacion'
import { supabase } from './supabaseClient'

const bucket = () => supabase.storage.from('pedido-adjuntos')
const TAMANO_PAGINA = 100
type FilaAdjunto = Pick<PedidoAdjunto, 'ruta' | 'nombre' | 'tipo' | 'bytes'> & {
  creado_en: string; tipo_documento: string | null; documento_id: string | null; referencia: string | null; solicitud_id: string | null
}
type ConteoAdjunto = { pedido_id: string; cantidad: number }

export const pedidoAdjuntosSupabase: PedidoAdjuntosRepository = {
  async contar(ids) {
    const filas = await porLotes(ids, 200, async (lote) => {
      const { data, error } = await supabase.rpc('pedido_adjuntos_conteos', { p_pedido_ids: lote })
      if (error) throw error
      return (data ?? []) as ConteoAdjunto[]
    })
    return Object.fromEntries(filas.map(({ pedido_id, cantidad }) => [pedido_id, cantidad]))
  },

  async listar(pedidoId) {
    const archivos: PedidoAdjunto[] = []
    let cursor = ''
    for (;;) {
      const { data, error } = await supabase.rpc('pedido_adjuntos_listar_respaldo', {
        p_pedido_id: pedidoId, p_despues_de: cursor,
      })
      if (error) throw error
      const filas = (data ?? []) as FilaAdjunto[]
      archivos.push(...filas.map(({ creado_en, tipo_documento, documento_id, solicitud_id, ...fila }) => ({
        ...fila, creadoEn: creado_en, tipoDocumento: esTipoDocumentoPedido(tipo_documento) ? tipo_documento : null,
        documentoId: documento_id, solicitudId: solicitud_id,
      })))
      if (filas.length < TAMANO_PAGINA) break
      cursor = filas[filas.length - 1].ruta
    }
    return archivos.sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
  },

  async subir(pedidoId, { id, archivo, tipo, tipoDocumento, documentoId, referencia, solicitudId }) {
    const ruta = `${pedidoId}/${id}`
    const storage = bucket()
    const contenido = archivo.type === tipo ? archivo : archivo.slice(0, archivo.size, tipo)
    const { error } = await storage.upload(ruta, contenido, {
      cacheControl: '0', upsert: false,
      metadata: {
        nombre: archivo.name,
        ...(tipoDocumento && { tipo_documento: tipoDocumento }),
        ...(documentoId && { documento_id: documentoId }),
        ...(referencia && { referencia }),
        ...(solicitudId && { solicitud_id: solicitudId }),
      },
    })
    if (error) {
      // Si se perdió la respuesta de una carga, el mismo UUID identifica el objeto ya guardado.
      const { data: existe } = await storage.exists(ruta)
      if (!existe) throw error
    }
  },

  async descargar(ruta) {
    const { data, error } = await bucket().download(ruta)
    if (error) throw error
    return data
  },
  async consultarTituloProceso(pedidoId) {
    const { data, error } = await supabase.rpc('pedido_adjuntos_titulo_proceso', { p_pedido_id: pedidoId })
    if (error) throw error
    return typeof data === 'string' ? data : ''
  },
  async guardarTituloProceso(pedidoId, titulo) {
    const { data, error } = await supabase.rpc('pedido_adjuntos_guardar_proceso', { p_pedido_id: pedidoId, p_titulo: titulo })
    if (error) throw error
    return typeof data === 'string' ? data : ''
  },
}
