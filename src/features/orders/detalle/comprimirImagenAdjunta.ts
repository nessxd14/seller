const MAX_PIXELES = 32_000_000
const LADO_MAX_FOTO = 2800
type Dimensiones = { ancho: number; alto: number }

// APNG usa acTL antes de los datos de imagen. Dibujarlo al lienzo perdería sus fotogramas.
async function esPngEstatico(imagen: Blob): Promise<boolean> {
  const bytes = new DataView(await imagen.arrayBuffer())
  if (bytes.byteLength < 8 || bytes.getUint32(0) !== 0x89504e47 || bytes.getUint32(4) !== 0x0d0a1a0a) return false
  for (let inicio = 8; inicio + 12 <= bytes.byteLength;) {
    const longitud = bytes.getUint32(inicio)
    const clase = bytes.getUint32(inicio + 4)
    inicio += longitud + 12
    if (inicio > bytes.byteLength || clase === 0x6163544c) return false // acTL
    if (clase === 0x49444154) return true // IDAT
  }
  return false
}

export async function comprimirImagenAdjunta(imagen: Blob, tipo: string, escaneo?: Dimensiones): Promise<Blob | undefined> {
  if (tipo === 'image/png' && !(await esPngEstatico(imagen))) return
  const formato = tipo === 'image/png' ? 'image/webp' : 'image/jpeg'
  const bitmap = await createImageBitmap(imagen, { imageOrientation: escaneo ? 'none' : 'from-image' })
  const lienzo = document.createElement('canvas')
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELES) return
    if (escaneo && (bitmap.width !== escaneo.ancho || bitmap.height !== escaneo.alto)) return
    const escala = escaneo ? 1 : Math.min(1, LADO_MAX_FOTO / Math.max(bitmap.width, bitmap.height))
    lienzo.width = Math.max(1, Math.round(bitmap.width * escala))
    lienzo.height = Math.max(1, Math.round(bitmap.height * escala))
    const contexto = lienzo.getContext('2d', { alpha: formato === 'image/webp' })
    if (!contexto) return
    contexto.imageSmoothingQuality = 'high'
    contexto.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height)
    const reducido = await new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, formato, escaneo ? 0.88 : 0.9))
    if (reducido?.type === formato && reducido.size > 0 && reducido.size < imagen.size) return reducido
  } finally {
    bitmap.close()
    lienzo.width = 0
    lienzo.height = 0
  }
}
