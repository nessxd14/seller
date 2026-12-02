import type { SalesChannel } from '../../domain/common/types'
import type { EstadoRequisitoRespaldo, EstadoRespaldo, PedidoAdjunto, PedidoAdjuntosRepository, RequisitoRespaldo, TipoDocumentoPedido } from '../../domain/orders/pedidoAdjuntos'

const adjuntos = new Map<string, { datos: PedidoAdjunto; archivo: File }>()
const titulos = new Map<string, string>()
const archivosDelPedido = (id: string) => [...adjuntos.values()].filter(({ datos }) => datos.ruta.startsWith(`${id}/`))

// Reglas locales: solo para el modo mock. En Supabase las calcula pedido_respaldo_estado.
type Regla = readonly [requisito: string, etiqueta: string, nivel: 'obligatorio' | 'requerido' | 'opcional', tipos: readonly TipoDocumentoPedido[]]
function reglasLocales(canal: SalesChannel): Regla[] {
  if (canal === 'retail') return []
  const pago: Regla = canal === 'institucional'
    ? ['comprobante_pago', 'Cheque, voucher o comprobante SIGEP', 'requerido', ['voucher_pago', 'foto_cheque', 'comprobante_sigep']]
    : ['comprobante_pago', 'Comprobante del medio de pago', 'requerido', ['voucher_pago', 'foto_cheque', 'comprobante_pago']]
  const acta: Regla = ['acta_entrega', 'Acta de entrega firmada', 'requerido', ['acta_entrega']]
  if (canal === 'mayoreo') return [acta, pago]
  return [
    ['titulo', 'Título del proceso de compra', canal === 'institucional' ? 'obligatorio' : 'opcional', []],
    ['orden_compra', 'Orden de compra', 'obligatorio', ['orden_compra']],
    ['contrato', 'Contrato', 'opcional', ['contrato']],
    acta,
    ['constancia_recepcion', 'Constancia de recepción de la entrega', 'requerido', ['constancia_recepcion']],
    ['factura', 'Factura', 'requerido', ['factura']],
    ['solicitud_pago', 'Solicitud de pago', 'requerido', ['solicitud_pago']],
    ['recepcion_solicitud', 'Recepción de la solicitud', 'requerido', ['recepcion_solicitud']],
    pago,
  ]
}

function estadoLocal(canal: SalesChannel, archivos: PedidoAdjunto[], titulo: string): EstadoRespaldo {
  const documentos = (tipos: readonly TipoDocumentoPedido[]) => new Set(
    archivos.filter((a) => a.tipoDocumento && tipos.includes(a.tipoDocumento)).map((a) => a.documentoId || a.ruta))
  const solicitudes = documentos(['solicitud_pago'])
  const recibidas = new Set(archivos.filter((a) => a.tipoDocumento === 'recepcion_solicitud' && a.solicitudId).map((a) => a.solicitudId))
  const requisitos = reglasLocales(canal).map(([requisito, etiqueta, nivel, tipos]): RequisitoRespaldo => {
    const docs = requisito === 'titulo' ? (titulo.trim() ? 1 : 0) : documentos(tipos).size
    const cumple = requisito === 'recepcion_solicitud' ? solicitudes.size > 0 && [...solicitudes].every((id) => recibidas.has(id)) : docs > 0
    const estado: EstadoRequisitoRespaldo = cumple ? 'cargado' : nivel === 'opcional' ? 'opcional_vacio' : requisito === 'comprobante_pago' ? 'espera_pago' : 'falta'
    return { requisito, etiqueta, obligatorio: nivel === 'obligatorio', opcional: nivel === 'opcional', estado, documentos: docs, excepcionMotivo: null, excepcionPor: null, pagado: false }
  })
  const contados = requisitos.filter((r) => !r.opcional)
  const cumplidos = contados.filter((r) => r.estado === 'cargado').length
  return {
    requisitos,
    resumen: {
      total: contados.length, cumplidos, completo: cumplidos === contados.length,
      faltaObligatorio: requisitos.some((r) => r.obligatorio && r.estado === 'falta'),
      pendientes: requisitos.filter((r) => r.estado === 'falta').length,
      esperaPago: requisitos.some((r) => r.estado === 'espera_pago'),
    },
  }
}

export const pedidoAdjuntosMock: PedidoAdjuntosRepository = {
  async contar(ids) {
    return Object.fromEntries(ids.map((id) => [id, archivosDelPedido(id).length]))
  },
  async listar(id) {
    return archivosDelPedido(id).reverse().map(({ datos }) => datos)
  },
  async subir(pedidoId, { id, archivo, tipo, tipoDocumento, documentoId, referencia, solicitudId }) {
    const ruta = `${pedidoId}/${id}`
    if (!adjuntos.has(ruta)) {
      const datos = { ruta, nombre: archivo.name, tipo, bytes: archivo.size, creadoEn: new Date().toISOString(), tipoDocumento: tipoDocumento ?? null, documentoId, referencia, solicitudId }
      adjuntos.set(ruta, { datos, archivo })
    }
  },
  async descargar(ruta) {
    const adjunto = adjuntos.get(ruta)
    if (!adjunto) throw new Error('No se encontró el adjunto.')
    return adjunto.archivo
  },
  async consultarTituloProceso(pedidoId) {
    return titulos.get(pedidoId) ?? ''
  },
  async guardarTituloProceso(pedidoId, titulo) {
    const normalizado = titulo.trim()
    titulos.set(pedidoId, normalizado)
    return normalizado
  },
  async consultarEstadoRespaldo(pedidoId, canal) {
    return estadoLocal(canal, archivosDelPedido(pedidoId).map(({ datos }) => datos), titulos.get(pedidoId) ?? '')
  },
}
