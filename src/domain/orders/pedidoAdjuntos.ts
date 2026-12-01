import type { SalesChannel } from '../common/types'

export interface PedidoAdjunto {
  ruta: string
  nombre: string
  tipo: string | null
  bytes: number | null
  creadoEn: string
}

export interface AdjuntoPendiente {
  id: string
  archivo: File
  tipo: string
}

export interface PedidoAdjuntosRepository {
  contar(ids: readonly string[]): Promise<Record<string, number>>
  listar(pedidoId: string): Promise<PedidoAdjunto[]>
  subir(pedidoId: string, pendiente: AdjuntoPendiente): Promise<void>
  descargar(ruta: string): Promise<Blob>
}

export const admiteAdjuntos = (canal: SalesChannel) =>
  canal === 'institucional' || canal === 'corporativo' || canal === 'retail'

// Debe coincidir con file_size_limit y allowed_mime_types del bucket pedido-adjuntos.
export const ADJUNTO_MAX_MB = 10
const tiposPorExtension: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', avif: 'image/avif', gif: 'image/gif',
  tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp',
}
const tipos = new Set(Object.values(tiposPorExtension))
export const ADJUNTO_ACCEPT = Object.keys(tiposPorExtension).map((extension) => `.${extension}`).join(',')

export function validarAdjunto(archivo: File): { tipo: string } | { error: string } {
  if (!archivo.size) return { error: 'El archivo está vacío.' }
  if (archivo.size > ADJUNTO_MAX_MB * 1024 ** 2) return { error: `Supera el máximo de ${ADJUNTO_MAX_MB} MB.` }
  const extension = archivo.name.slice(archivo.name.lastIndexOf('.') + 1).toLowerCase()
  const tipo = archivo.type && archivo.type !== 'application/octet-stream'
    ? archivo.type.toLowerCase()
    : Object.hasOwn(tiposPorExtension, extension) ? tiposPorExtension[extension] : ''
  return tipos.has(tipo) ? { tipo } : { error: 'Elige un PDF o una imagen compatible.' }
}
