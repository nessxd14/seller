// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PedidoAdjuntosDialog } from './PedidoAdjuntos'

const repository = vi.hoisted(() => ({ listar: vi.fn(), subir: vi.fn() }))
vi.mock('../../../infrastructure/services', () => ({ pedidoAdjuntosRepository: repository }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

it('guarda el tipo de cada archivo y conserva su clasificación al reintentar un fallo parcial', async () => {
  repository.listar.mockResolvedValue([])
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
  fireEvent.change(tipo, { target: { value: 'constancia_recepcion' } })
  fireEvent.change(campo, { target: { files: [foto] } })
  expect(await screen.findByText('Por guardar · 2 archivos')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar adjuntos' }))

  expect((await screen.findByRole('alert')).textContent).toContain('recepcion.heic')
  expect(screen.queryByText('orden.pdf')).toBeNull()
  expect(onGuardados).toHaveBeenCalledExactlyOnceWith(1)
  expect(onClose).not.toHaveBeenCalled()
  const intento = repository.subir.mock.calls[1][1]
  expect(repository.subir.mock.calls[0][1].tipoDocumento).toBe('acta_entrega')
  expect(intento.tipo).toBe('image/heic')
  expect(intento.tipoDocumento).toBe('constancia_recepcion')

  fireEvent.click(screen.getByRole('button', { name: 'Guardar adjuntos' }))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(repository.subir).toHaveBeenCalledTimes(3)
  expect(repository.subir.mock.lastCall).toEqual(['706', intento])
})
