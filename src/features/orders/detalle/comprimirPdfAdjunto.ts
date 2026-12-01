import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFObject } from 'pdf-lib'
import { comprimirImagenAdjunta } from './comprimirImagenAdjunta'

const nombre = PDFName.of
const MIN_BYTES_IMAGEN = 256 * 1024
const MAX_PAGINAS = 60

function tieneFirma(objeto: PDFObject, visitados: Set<PDFObject>): boolean {
  if (visitados.has(objeto)) return false
  visitados.add(objeto)
  if (objeto instanceof PDFRawStream) return tieneFirma(objeto.dict, visitados)
  if (objeto instanceof PDFArray) return objeto.asArray().some((hijo) => tieneFirma(hijo, visitados))
  if (!(objeto instanceof PDFDict)) return false

  const tipo = objeto.get(nombre('Type'))
  return tipo === nombre('Sig') || tipo === nombre('DocTimeStamp') || objeto.get(nombre('FT')) === nombre('Sig')
    || ['ByteRange', 'SigFlags', 'DocMDP'].some((clave) => objeto.has(nombre(clave)))
    || objeto.values().some((hijo) => tieneFirma(hijo, visitados))
}

function imagenDePagina(imagen: PDFRawStream, anchoPagina: number, altoPagina: number) {
  const { dict } = imagen
  if (dict.get(nombre('Subtype')) !== nombre('Image') || dict.get(nombre('Filter')) !== nombre('DCTDecode')) return
  const color = dict.get(nombre('ColorSpace'))
  if (color !== nombre('DeviceRGB') && color !== nombre('DeviceGray')) return
  // La recodificación solo opera sobre imágenes opacas de 8 bits sin interpretación especial.
  if (['Decode', 'DecodeParms', 'ImageMask', 'Mask', 'SMask', 'SMaskInData', 'Alternates'].some((clave) => dict.has(nombre(clave)))) return
  const profundidad = dict.get(nombre('BitsPerComponent'))
  const ancho = dict.get(nombre('Width'))
  const alto = dict.get(nombre('Height'))
  if (!(profundidad instanceof PDFNumber && ancho instanceof PDFNumber && alto instanceof PDFNumber) || profundidad.asNumber() !== 8) return
  const anchoPx = ancho.asNumber()
  const altoPx = alto.asNumber()
  if (anchoPx < 1.5 * anchoPagina || altoPx < 1.5 * altoPagina || Math.abs(anchoPx / altoPx - anchoPagina / altoPagina) > 0.1) return
  if (imagen.getContentsSize() < MIN_BYTES_IMAGEN) return
  return { ancho: anchoPx, alto: altoPx }
}

export async function comprimirPdfAdjunto(archivo: File): Promise<Blob | undefined> {
  const bytes = await archivo.arrayBuffer()
  const original = new TextDecoder('latin1').decode(bytes)
  // En un PDF con revisiones incrementales puede haber firmas fuera del índice actual.
  if (/\/(ByteRange|DocTimeStamp|SigFlags)\b/.test(original) || (original.match(/^startxref\s/gm)?.length ?? 0) > 1) return
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true })
  if (['AcroForm', 'Perms', 'OutputIntents'].some((clave) => pdf.catalog.has(nombre(clave)))) return
  const visitados = new Set<PDFObject>()
  if (pdf.context.enumerateIndirectObjects().some(([, objeto]) => tieneFirma(objeto, visitados))) return
  const paginas = pdf.getPages()
  if (paginas.length > MAX_PAGINAS) return

  const procesados = new Set<PDFRef>()
  let reducido = false
  for (const pagina of paginas) {
    const { width, height } = pagina.getSize()
    const recursos = pagina.node.Resources()?.lookupMaybe(nombre('XObject'), PDFDict)
    for (const [, referencia] of recursos?.entries() ?? []) {
      if (!(referencia instanceof PDFRef) || procesados.has(referencia)) continue
      const imagen = pdf.context.lookup(referencia)
      if (!(imagen instanceof PDFRawStream)) continue
      const dimensiones = imagenDePagina(imagen, width, height)
      if (!dimensiones) continue
      procesados.add(referencia)

      const jpg = new Blob([new Uint8Array(imagen.getContents())], { type: 'image/jpeg' })
      const optimizado = await comprimirImagenAdjunta(jpg, jpg.type, dimensiones)
      if (!optimizado) continue
      const diccionario = imagen.dict.clone()
      diccionario.set(nombre('ColorSpace'), nombre('DeviceRGB'))
      pdf.context.assign(referencia, PDFRawStream.of(diccionario, new Uint8Array(await optimizado.arrayBuffer())))
      reducido = true
    }
  }

  if (reducido) {
    const optimizado = await pdf.save({ addDefaultPage: false, updateFieldAppearances: false })
    if (optimizado.byteLength < archivo.size) return new Blob([new Uint8Array(optimizado)], { type: 'application/pdf' })
  }
}
