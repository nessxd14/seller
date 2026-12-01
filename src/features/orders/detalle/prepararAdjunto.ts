import { admiteCompresion, ADJUNTO_MAX_BYTES, ADJUNTO_MAX_MB, validarAdjunto } from '../../../domain/orders/pedidoAdjuntos'
import { comprimirImagenAdjunta } from './comprimirImagenAdjunta'

export async function prepararAdjunto(archivo: File): Promise<{ archivo: File; tipo: string } | { error: string }> {
  const validacion = validarAdjunto(archivo)
  if ('error' in validacion) return validacion

  const { tipo } = validacion
  let salida = archivo
  if (archivo.size >= 256 * 1024 && admiteCompresion(tipo)) {
    try {
      const optimizado = tipo === 'application/pdf'
        ? await (await import('./comprimirPdfAdjunto')).comprimirPdfAdjunto(archivo)
        : await comprimirImagenAdjunta(archivo.slice(0, archivo.size, tipo), tipo)
      if (optimizado && optimizado.size < archivo.size) {
        const nombre = optimizado.type === tipo ? archivo.name : `${archivo.name.replace(/\.png$/i, '')}.webp`
        salida = new File([optimizado], nombre, { type: optimizado.type, lastModified: archivo.lastModified })
      }
    } catch {
      // Los formatos que el navegador no puede recodificar siguen la carga original.
    }
  }
  if (salida.size > ADJUNTO_MAX_BYTES) return { error: `El archivo supera los ${ADJUNTO_MAX_MB} MB permitidos para guardarlo.` }
  return { archivo: salida, tipo: salida === archivo ? tipo : salida.type }
}
