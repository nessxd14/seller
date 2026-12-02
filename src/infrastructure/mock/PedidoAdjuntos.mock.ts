import type { PedidoAdjunto, PedidoAdjuntosRepository } from '../../domain/orders/pedidoAdjuntos'

const adjuntos = new Map<string, { datos: PedidoAdjunto; archivo: File }>()
const archivosDelPedido = (id: string) => [...adjuntos.values()].filter(({ datos }) => datos.ruta.startsWith(`${id}/`))

export const pedidoAdjuntosMock: PedidoAdjuntosRepository = {
  async contar(ids) {
    return Object.fromEntries(ids.map((id) => [id, archivosDelPedido(id).length]))
  },
  async listar(id) {
    return archivosDelPedido(id).reverse().map(({ datos }) => datos)
  },
  async subir(pedidoId, { id, archivo, tipo, tipoDocumento }) {
    const ruta = `${pedidoId}/${id}`
    if (!adjuntos.has(ruta)) {
      const datos = { ruta, nombre: archivo.name, tipo, bytes: archivo.size, creadoEn: new Date().toISOString(), tipoDocumento: tipoDocumento ?? null }
      adjuntos.set(ruta, { datos, archivo })
    }
  },
  async descargar(ruta) {
    const adjunto = adjuntos.get(ruta)
    if (!adjunto) throw new Error('No se encontró el adjunto.')
    return adjunto.archivo
  },
}
