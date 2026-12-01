import type { PedidoAdjunto, PedidoAdjuntosRepository } from '../../domain/orders/pedidoAdjuntos'
import { porLotes } from './paginacion'
import { supabase } from './supabaseClient'

const bucket = () => supabase.storage.from('pedido-adjuntos')
const TAMANO_PAGINA = 100
type FilaAdjunto = Omit<PedidoAdjunto, 'creadoEn'> & { creado_en: string }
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
      const { data, error } = await supabase.rpc('pedido_adjuntos_listar', {
        p_pedido_id: pedidoId, p_despues_de: cursor,
      })
      if (error) throw error
      const filas = (data ?? []) as FilaAdjunto[]
      archivos.push(...filas.map(({ creado_en, ...fila }) => ({ ...fila, creadoEn: creado_en })))
      if (filas.length < TAMANO_PAGINA) break
      cursor = filas[filas.length - 1].ruta
    }
    return archivos.sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
  },

  async subir(pedidoId, { id, archivo, tipo }) {
    const ruta = `${pedidoId}/${id}`
    const storage = bucket()
    const contenido = archivo.type === tipo ? archivo : archivo.slice(0, archivo.size, tipo)
    const { error } = await storage.upload(ruta, contenido, {
      cacheControl: '0', upsert: false, metadata: { nombre: archivo.name },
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
}
