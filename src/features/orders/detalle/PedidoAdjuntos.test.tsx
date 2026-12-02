// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PedidoAdjuntosDialog } from './PedidoAdjuntos'

const repository = vi.hoisted(() => ({ listar: vi.fn(), subir: vi.fn(), consultarTituloProceso: vi.fn(), guardarTituloProceso: vi.fn() }))
vi.mock('../../../infrastructure/services', () => ({ pedidoAdjuntosRepository: repository }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

it('guarda el tipo de cada archivo y conserva su clasificación al reintentar un fallo parcial', async () => {
  repository.listar.mockResolvedValue([])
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
  fireEvent.change(campo, { target: { files: [pdf] } })
  expect((await screen.findByRole('alert')).textContent).toContain('Selecciona el tipo de documento')

  fireEvent.change(tipo, { target: { value: 'acta_entrega' } })
  fireEvent.change(campo, { target: { files: [pdf] } })
  expect(await screen.findByText(/Acta de entrega · PDF/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Añadir otro documento' }))
  fireEvent.change(tipo, { target: { value: 'constancia_recepcion' } })
  fireEvent.change(campo, { target: { files: [foto] } })
  expect(await screen.findByText('Documentos por guardar')).toBeTruthy()
  expect(await screen.findByText(/Constancia de recepción · HEIC/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))

  expect((await screen.findByRole('alert')).textContent).toContain('recepcion.heic')
  expect(screen.queryByText('orden.pdf')).toBeNull()
  expect(onGuardados).toHaveBeenCalledExactlyOnceWith(1)
  expect(onClose).not.toHaveBeenCalled()
  const intento = repository.subir.mock.calls[1][1]
  expect(repository.subir.mock.calls[0][1].tipoDocumento).toBe('acta_entrega')
  expect(intento.tipo).toBe('image/heic')
  expect(intento.tipoDocumento).toBe('constancia_recepcion')

  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Documentos cargados' }).getAttribute('aria-selected')).toBe('true'))
  expect(repository.subir).toHaveBeenCalledTimes(3)
  expect(repository.subir.mock.lastCall).toEqual(['706', intento])
})

it('guarda el título institucional y vincula las páginas y la recepción a su solicitud', async () => {
  repository.listar.mockResolvedValue([])
  repository.consultarTituloProceso.mockResolvedValue('')
  repository.guardarTituloProceso.mockResolvedValue('Compra de material')
  repository.subir.mockResolvedValue(undefined)
  render(<PedidoAdjuntosDialog pedido={{ id: '706', number: 'PED-706', customerName: 'Cliente de prueba', channel: 'institucional' }} readOnly={false} onClose={vi.fn()} onGuardados={vi.fn()} />)
  const tipo = screen.getByLabelText('Tipo de documento')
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
  fireEvent.click(screen.getByRole('button', { name: 'Añadir otro documento' }))
  fireEvent.change(tipo, { target: { value: 'recepcion_solicitud' } })
  const opcion = (screen.getByRole('option', { name: 'Solicitud A' }) as HTMLOptionElement).value
  fireEvent.change(screen.getByLabelText('Solicitud de pago asociada'), { target: { value: opcion } })
  fireEvent.change(campo, { target: { files: [foto('recibido.heic')] } })
  await screen.findByText('recibido.heic')
  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))
  await waitFor(() => expect(repository.subir).toHaveBeenCalledTimes(3))
  expect(repository.guardarTituloProceso).toHaveBeenCalledWith('706', 'Compra de material')
  expect(repository.subir.mock.calls.map(([, item]) => [item.tipoDocumento, item.documentoId, item.solicitudId])).toEqual([
    ['solicitud_pago', opcion, undefined], ['solicitud_pago', opcion, undefined],
    ['recepcion_solicitud', expect.any(String), opcion],
  ])
})
