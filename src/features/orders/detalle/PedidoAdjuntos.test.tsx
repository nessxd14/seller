// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { EstadoRespaldo } from '../../../domain/orders/pedidoAdjuntos'
import { PedidoAdjuntosDialog } from './PedidoAdjuntos'

const repository = vi.hoisted(() => ({ listar: vi.fn(), subir: vi.fn(), consultarTituloProceso: vi.fn(), guardarTituloProceso: vi.fn(), consultarEstadoRespaldo: vi.fn() }))
vi.mock('../../../infrastructure/services', () => ({ pedidoAdjuntosRepository: repository }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

const requisito = (datos: Partial<EstadoRespaldo['requisitos'][number]> & Pick<EstadoRespaldo['requisitos'][number], 'requisito' | 'etiqueta' | 'estado'>): EstadoRespaldo['requisitos'][number] => ({
  obligatorio: false, opcional: false, documentos: 0, excepcionMotivo: null, excepcionPor: null, pagado: false, ...datos,
})
const estadoVacio: EstadoRespaldo = {
  requisitos: [],
  resumen: { total: 0, cumplidos: 0, completo: true, faltaObligatorio: false, pendientes: 0, esperaPago: false },
}

it('guarda el tipo de cada archivo y conserva su clasificación al reintentar un fallo parcial', async () => {
  repository.listar.mockResolvedValue([])
  repository.consultarEstadoRespaldo.mockResolvedValue(estadoVacio)
  repository.consultarTituloProceso.mockResolvedValue('')
  repository.subir.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Conexión interrumpida')).mockResolvedValueOnce(undefined)
  const onGuardados = vi.fn()
  const onClose = vi.fn()
  render(<PedidoAdjuntosDialog pedido={{ id: '706', number: 'PED-706', customerName: 'Cliente de prueba', channel: 'corporativo' }} readOnly={false} onClose={onClose} onGuardados={onGuardados} />)

  const pdf = new File(['contenido de prueba'], 'orden.pdf', { type: 'application/pdf' })
  const foto = new File(['contenido de prueba'], 'recepcion.heic')
  const campo = screen.getByLabelText('Archivos de respaldo')
  const tipo = screen.getByRole('combobox', { name: 'Tipo de documento' })
  expect(screen.queryByRole('option', { name: 'Orden de servicios' })).toBeNull()
  expect(screen.getByRole('option', { name: 'Acta de entrega / Constancia de recepción de entrega' })).toBeTruthy()
  expect(screen.queryByRole('option', { name: /^Constancia de recepción$/ })).toBeNull()
  fireEvent.change(campo, { target: { files: [pdf] } })
  expect((await screen.findByRole('alert')).textContent).toContain('Selecciona el tipo de documento')

  fireEvent.change(tipo, { target: { value: 'acta_entrega' } })
  fireEvent.change(campo, { target: { files: [pdf] } })
  expect(await screen.findByText(/Constancia de recepción de entrega · PDF/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir otro documento' }))
  fireEvent.change(tipo, { target: { value: 'factura' } })
  fireEvent.change(campo, { target: { files: [foto] } })
  expect(await screen.findByText('Documentos por guardar')).toBeTruthy()
  expect(await screen.findByText(/Factura · HEIC/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))

  expect((await screen.findByRole('alert')).textContent).toContain('recepcion.heic')
  expect(screen.queryByText('orden.pdf')).toBeNull()
  expect(onGuardados).toHaveBeenCalledExactlyOnceWith(1)
  expect(onClose).not.toHaveBeenCalled()
  const intento = repository.subir.mock.calls[1][1]
  expect(repository.subir.mock.calls[0][1].tipoDocumento).toBe('acta_entrega')
  expect(intento.tipo).toBe('image/heic')
  expect(intento.tipoDocumento).toBe('factura')

  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Documentos cargados' }).getAttribute('aria-selected')).toBe('true'))
  expect(repository.subir).toHaveBeenCalledTimes(3)
  expect(repository.subir.mock.lastCall).toEqual(['706', intento])
})

it('guarda el título institucional, la solicitud y su recepción en un solo grupo', async () => {
  repository.listar.mockResolvedValue([])
  repository.consultarEstadoRespaldo.mockResolvedValue(estadoVacio)
  repository.consultarTituloProceso.mockResolvedValue('')
  repository.guardarTituloProceso.mockResolvedValue('Compra de material')
  repository.subir.mockResolvedValue(undefined)
  render(<PedidoAdjuntosDialog pedido={{ id: '706', number: 'PED-706', customerName: 'Cliente de prueba', channel: 'institucional' }} readOnly={false} onClose={vi.fn()} onGuardados={vi.fn()} />)
  const tipo = screen.getByLabelText('Tipo de documento')
  expect(screen.getByRole('option', { name: 'Solicitud de pago / Recepción de solicitud de pago' })).toBeTruthy()
  expect(screen.queryByRole('option', { name: /^Constancia de recepción de la solicitud$/ })).toBeNull()
  fireEvent.change(tipo, { target: { value: 'solicitud_pago' } })
  expect((screen.getByRole('button', { name: 'Seleccionar archivos' }) as HTMLButtonElement).disabled).toBe(true)
  const titulo = screen.getByLabelText(/Título del proceso de compra/) as HTMLInputElement
  await waitFor(() => expect(titulo.disabled).toBe(false))
  fireEvent.change(titulo, { target: { value: 'Compra de material' } })
  fireEvent.change(screen.getByLabelText(/Nombre o referencia/), { target: { value: 'Solicitud A' } })
  const foto = (nombre: string) => new File(['contenido de prueba'], nombre)
  const campo = screen.getByLabelText('Archivos de respaldo')
  fireEvent.change(campo, { target: { files: [foto('carta-1.heic'), foto('carta-2.heic')] } })
  await screen.findByText('carta-2.heic')
  fireEvent.change(campo, { target: { files: [foto('recibido.heic')] } })
  await screen.findByText('recibido.heic')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))
  await waitFor(() => expect(repository.subir).toHaveBeenCalledTimes(3))
  expect(repository.guardarTituloProceso).toHaveBeenCalledWith('706', 'Compra de material')
  const documentos = repository.subir.mock.calls.map(([, item]) => item)
  expect(documentos.every((item) => item.tipoDocumento === 'solicitud_pago')).toBe(true)
  expect(new Set(documentos.map((item) => item.documentoId)).size).toBe(1)
})

it('muestra la recepción anterior dentro de su solicitud y permite ampliar el grupo original', async () => {
  const datos = { tipo: 'image/heic', bytes: 2, creadoEn: '2026-12-02T15:00:00Z' }
  repository.consultarEstadoRespaldo.mockResolvedValue(estadoVacio)
  repository.listar.mockResolvedValue([
    { ...datos, ruta: '706/recepcion', nombre: 'recibido.heic', tipoDocumento: 'recepcion_solicitud', documentoId: 'recepcion-id', solicitudId: 'solicitud-id' },
    { ...datos, ruta: '706/carta', nombre: 'carta.heic', tipoDocumento: 'solicitud_pago', documentoId: 'solicitud-id', referencia: 'Solicitud A' },
    { ...datos, ruta: '706/constancia', nombre: 'entrega.heic', tipoDocumento: 'constancia_recepcion', documentoId: 'entrega-id', referencia: 'Constancia A' },
  ])
  repository.consultarTituloProceso.mockResolvedValue('Compra de material')
  repository.subir.mockResolvedValue(undefined)
  render(<PedidoAdjuntosDialog pedido={{ id: '706', number: 'PED-706', customerName: 'Cliente de prueba', channel: 'institucional' }} readOnly={false} onClose={vi.fn()} onGuardados={vi.fn()} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Documentos cargados' }))
  fireEvent.click(await screen.findByText('Solicitud A', { exact: true }))
  const grupo = screen.getByText('Solicitud A', { exact: true }).closest('details')!
  expect(grupo.textContent).toContain('2 archivos')
  expect(grupo.textContent).toContain('carta.heic')
  expect(grupo.textContent).toContain('recibido.heic')
  expect(screen.getAllByText('recibido.heic')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Añadir archivos a Constancia A' }))
  expect((screen.getByLabelText('Tipo de documento') as HTMLSelectElement).value).toBe('acta_entrega')
  fireEvent.change(screen.getByLabelText('Archivos de respaldo'), { target: { files: [new File(['prueba'], 'pagina.heic')] } })
  await screen.findByText('pagina.heic')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))
  await waitFor(() => expect(repository.subir).toHaveBeenCalledWith('706', expect.objectContaining({
    tipoDocumento: 'constancia_recepcion', documentoId: 'entrega-id', referencia: 'Constancia A',
  })))
})

it('muestra el estado del respaldo que calcula el servidor y lo refresca tras guardar', async () => {
  const parcial: EstadoRespaldo = {
    requisitos: [
      requisito({ requisito: 'orden_compra', etiqueta: 'Orden de compra', estado: 'cargado', obligatorio: true, documentos: 1 }),
      requisito({ requisito: 'contrato', etiqueta: 'Contrato', estado: 'opcional_vacio', opcional: true }),
      requisito({ requisito: 'factura', etiqueta: 'Factura', estado: 'no_requerido', excepcionMotivo: 'La emite la alcaldía' }),
      requisito({ requisito: 'solicitud_pago', etiqueta: 'Solicitud de pago', estado: 'falta' }),
      requisito({ requisito: 'comprobante_pago', etiqueta: 'Comprobante del medio de pago', estado: 'espera_pago' }),
    ],
    resumen: { total: 3, cumplidos: 1, completo: false, faltaObligatorio: false, pendientes: 1, esperaPago: true },
  }
  const completo: EstadoRespaldo = { ...parcial, resumen: { ...parcial.resumen, completo: true, cumplidos: 3 } }
  repository.listar.mockResolvedValue([])
  repository.consultarTituloProceso.mockResolvedValue('')
  repository.subir.mockResolvedValue(undefined)
  repository.consultarEstadoRespaldo.mockResolvedValueOnce(parcial).mockResolvedValue(completo)
  render(<PedidoAdjuntosDialog pedido={{ id: '706', number: 'PED-706', customerName: 'Cliente de prueba', channel: 'corporativo' }} readOnly={false} onClose={vi.fn()} onGuardados={vi.fn()} />)

  fireEvent.change(screen.getByLabelText('Tipo de documento'), { target: { value: 'acta_entrega' } })
  fireEvent.change(screen.getByLabelText('Archivos de respaldo'), { target: { files: [new File(['contenido de prueba'], 'acta.pdf', { type: 'application/pdf' })] } })
  await screen.findByText('acta.pdf')
  fireEvent.click(screen.getByRole('tab', { name: 'Documentos cargados' }))

  expect(await screen.findByText(/Por completar/)).toBeTruthy()
  expect(repository.consultarEstadoRespaldo).toHaveBeenCalledWith('706', 'corporativo')
  expect(screen.getByText('Obligatorio')).toBeTruthy()
  const fila = (etiqueta: string) => screen.getByText(etiqueta).closest('li')!
  expect(fila('Orden de compra').textContent).toContain('Cargado')
  expect(fila('Contrato').textContent).toContain('Opcional')
  expect(fila('Factura').textContent).toContain('No requerido · La emite la alcaldía')
  expect(fila('Solicitud de pago').textContent).toContain('Pendiente')
  expect(fila('Comprobante del medio de pago').textContent).toContain('Llega con el pago')

  fireEvent.click(screen.getByRole('tab', { name: 'Adjuntar Documentos' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))
  await waitFor(() => expect(repository.subir).toHaveBeenCalledTimes(1))
  expect(await screen.findByText(/Completo/)).toBeTruthy()
  expect(repository.consultarEstadoRespaldo.mock.calls.length).toBeGreaterThanOrEqual(2)
})

