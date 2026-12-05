import type { SalesChannel } from '../common/types'

export const tiposDocumentoPedido = {
  orden_compra: 'Orden de compra',
  contrato: 'Contrato',
  acta_entrega: 'Acta de entrega / Constancia de recepción de entrega',
  constancia_recepcion: 'Constancia de recepción',
  factura: 'Factura',
  voucher_pago: 'Voucher de pago',
  foto_cheque: 'Foto del cheque',
  solicitud_pago: 'Solicitud de pago / Recepción de solicitud de pago',
  recepcion_solicitud: 'Constancia de recepción de la solicitud',
  comprobante_sigep: 'Comprobante de pago SIGEP',
  comprobante_pago: 'Comprobante de otro medio de pago',
} as const

export type TipoDocumentoPedido = keyof typeof tiposDocumentoPedido

export const esTipoDocumentoPedido = (valor: unknown): valor is TipoDocumentoPedido =>
  typeof valor === 'string' && Object.hasOwn(tiposDocumentoPedido, valor)

export function tipoDocumentoUnificado(tipo: TipoDocumentoPedido): TipoDocumentoPedido {
  if (tipo === 'constancia_recepcion') return 'acta_entrega'
  if (tipo === 'recepcion_solicitud') return 'solicitud_pago'
  return tipo
}

export const requiereTipoDocumentoPedido = (canal: SalesChannel) => canal !== 'retail'
export const tieneProcesoCompra = (canal: SalesChannel) => canal === 'institucional' || canal === 'corporativo'
export const pagosPedido: readonly TipoDocumentoPedido[] = ['voucher_pago', 'foto_cheque', 'comprobante_sigep', 'comprobante_pago']

export function admiteTipoDocumento(canal: SalesChannel, tipo: TipoDocumentoPedido): boolean {
  if (canal === 'retail') return false
  if (canal === 'mayoreo') return tipo === 'acta_entrega' || (tipo !== 'comprobante_sigep' && pagosPedido.includes(tipo))
  if (tipo === 'comprobante_sigep') return canal === 'institucional'
  if (tipo === 'comprobante_pago') return canal === 'corporativo'
  return true
}

interface DatosDocumentoPedido {
  documentoId?: string | null
  referencia?: string | null
}

export interface PedidoAdjunto extends DatosDocumentoPedido {
  ruta: string
  nombre: string
  tipo: string | null
  bytes: number | null
  creadoEn: string
  tipoDocumento: TipoDocumentoPedido | null
  solicitudId?: string | null
}

export interface AdjuntoPendiente extends DatosDocumentoPedido {
  id: string
  archivo: File
  tipo: string
  tipoDocumento?: TipoDocumentoPedido
}

export interface PedidoAdjuntosRepository {
  contar(ids: readonly string[]): Promise<Record<string, number>>
  listar(pedidoId: string): Promise<PedidoAdjunto[]>
  subir(pedidoId: string, pendiente: AdjuntoPendiente): Promise<void>
  descargar(ruta: string): Promise<Blob>
  consultarTituloProceso(pedidoId: string): Promise<string>
  guardarTituloProceso(pedidoId: string, titulo: string): Promise<string>
}

export function requisitosRespaldoPedido(canal: SalesChannel, archivos: readonly PedidoAdjunto[], titulo: string | null) {
  if (!requiereTipoDocumentoPedido(canal)) return []
  const tipos = new Set(archivos.flatMap(({ tipoDocumento }) => tipoDocumento ? [tipoDocumentoUnificado(tipoDocumento)] : []))
  const requisitos: { etiqueta: string; listo: boolean | null }[] = []
  if (canal === 'institucional') requisitos.push({ etiqueta: 'Título del proceso de compra', listo: titulo === null ? null : Boolean(titulo.trim()) })
  if (tieneProcesoCompra(canal)) requisitos.push({ etiqueta: tiposDocumentoPedido.orden_compra, listo: tipos.has('orden_compra') })
  requisitos.push({ etiqueta: tiposDocumentoPedido.acta_entrega, listo: tipos.has('acta_entrega') })
  if (tieneProcesoCompra(canal)) requisitos.push(
    { etiqueta: tiposDocumentoPedido.factura, listo: tipos.has('factura') },
    { etiqueta: tiposDocumentoPedido.solicitud_pago, listo: tipos.has('solicitud_pago') },
  )
  requisitos.push({
    etiqueta: canal === 'institucional' ? 'Cheque, voucher o comprobante SIGEP' : 'Comprobante del medio de pago',
    listo: pagosPedido.some((tipo) => admiteTipoDocumento(canal, tipo) && tipos.has(tipo)),
  })
  return requisitos
}

export const admiteAdjuntos = (canal: SalesChannel) =>
  canal === 'institucional' || canal === 'corporativo' || canal === 'mayoreo' || canal === 'retail'

// Debe coincidir con file_size_limit y allowed_mime_types del bucket pedido-adjuntos.
export const ADJUNTO_MAX_MB = 10
export const ADJUNTO_MAX_BYTES = ADJUNTO_MAX_MB * 1024 ** 2
const ADJUNTO_MAX_ORIGEN_MB = 40
export const admiteCompresion = (tipo: string) => ['application/pdf', 'image/jpeg', 'image/png'].includes(tipo)
const tiposPorExtension: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', avif: 'image/avif', gif: 'image/gif',
  tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp',
}
const tipos = new Set(Object.values(tiposPorExtension))
export const ADJUNTO_ACCEPT = Object.keys(tiposPorExtension).map((extension) => `.${extension}`).join(',')

export function validarAdjunto(archivo: File): { tipo: string } | { error: string } {
  if (!archivo.size) return { error: 'El archivo está vacío.' }
  const extension = archivo.name.slice(archivo.name.lastIndexOf('.') + 1).toLowerCase()
  const tipo = archivo.type && archivo.type !== 'application/octet-stream'
    ? archivo.type.toLowerCase()
    : Object.hasOwn(tiposPorExtension, extension) ? tiposPorExtension[extension] : ''
  if (!tipos.has(tipo)) return { error: 'Elige un PDF o una imagen compatible.' }
  const limite = admiteCompresion(tipo) ? ADJUNTO_MAX_ORIGEN_MB : ADJUNTO_MAX_MB
  if (archivo.size > limite * 1024 ** 2) return { error: `Supera el máximo de ${limite} MB.` }
  return { tipo }
}
