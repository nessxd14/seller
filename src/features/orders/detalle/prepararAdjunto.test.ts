import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { comprimirImagenAdjunta } from './comprimirImagenAdjunta'
import { prepararAdjunto } from './prepararAdjunto'

vi.mock('./comprimirImagenAdjunta', () => ({ comprimirImagenAdjunta: vi.fn() }))
afterEach(() => vi.resetAllMocks())

const PDF = 'application/pdf'
const JPEG = 'image/jpeg'

// El encabezado basta para construir la imagen PDF. La prueba en navegador usa JPEG reales.
async function escaneoDePrueba(firmado = false) {
  const datos = new Uint8Array(400 * 1024)
  datos.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x09, 0x60, 0x07, 0x08, 3])
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const pagina = pdf.addPage([450, 600])
  const imagen = await pdf.embedJpg(datos)
  pagina.drawImage(imagen, { x: 0, y: 0, width: 450, height: 600 })
  pagina.drawText('Recepcion conforme', { x: 18, y: 55, font: await pdf.embedFont(StandardFonts.Helvetica) })
  if (firmado) {
    // Firma en un objeto comprimido para probar la detección al leer el documento.
    const firma = pdf.context.register(pdf.context.obj({ Type: 'Sig', ByteRange: [0, 100, 200, 300] }))
    pdf.catalog.set(PDFName.of('FirmaPrueba'), firma)
  }
  return new File([new Uint8Array(await pdf.save())], 'recepcion.pdf', { type: PDF })
}

describe('preparación de documentos de respaldo', () => {
  it('reemplaza la imagen de un escaneo y conserva las dimensiones de la página y del JPEG', async () => {
    const archivo = await escaneoDePrueba()
    vi.mocked(comprimirImagenAdjunta).mockResolvedValue(new Blob([new Uint8Array(2000)], { type: JPEG }))

    const resultado = await prepararAdjunto(archivo)
    expect(resultado).toHaveProperty('tipo', PDF)
    if (!('archivo' in resultado)) throw new Error(resultado.error)
    expect(resultado.archivo.name).toBe(archivo.name)
    expect(resultado.archivo.size).toBeLessThan(archivo.size)
    expect(comprimirImagenAdjunta).toHaveBeenCalledWith(expect.any(Blob), JPEG, { ancho: 1800, alto: 2400 })

    const pdf = await PDFDocument.load(await resultado.archivo.arrayBuffer())
    expect(pdf.getPages().map((pagina) => pagina.getSize())).toEqual([{ width: 450, height: 600 }])
    const jpeg = pdf.context.enumerateIndirectObjects().map(([, objeto]) => objeto).find(
      (objeto) => objeto instanceof PDFRawStream && objeto.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    )
    expect(jpeg).toBeInstanceOf(PDFRawStream)
    expect((jpeg as PDFRawStream).getContentsSize()).toBe(2000)
  })

  it('conserva íntegro el PDF con firma incluso si el objeto de firma está comprimido', async () => {
    const archivo = await escaneoDePrueba(true)
    expect(await prepararAdjunto(archivo)).toEqual({ archivo, tipo: PDF })
    expect(comprimirImagenAdjunta).not.toHaveBeenCalled()
  })

  it('acepta una foto grande si cabe tras la compresión y conserva imágenes que no reducen', async () => {
    const grande = new File([new Uint8Array(12 * 1024 ** 2)], 'respaldo.png', { type: 'image/png' })
    vi.mocked(comprimirImagenAdjunta).mockResolvedValueOnce(new Blob([new Uint8Array(1000)], { type: 'image/webp' }))
    const resultado = await prepararAdjunto(grande)
    expect(resultado).toMatchObject({ archivo: { name: 'respaldo.webp', size: 1000 }, tipo: 'image/webp' })
    expect(await prepararAdjunto(grande)).toHaveProperty('error')

    const original = new File([new Uint8Array(400 * 1024)], 'sin-cambios.jpg', { type: JPEG })
    vi.mocked(comprimirImagenAdjunta).mockRejectedValueOnce(new Error('Formato ilegible'))
    expect(await prepararAdjunto(original)).toEqual({ archivo: original, tipo: JPEG })
  })
})
