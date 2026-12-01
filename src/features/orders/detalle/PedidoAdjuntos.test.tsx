// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PedidoAdjuntosDialog } from './PedidoAdjuntos'

const repository = vi.hoisted(() => ({ listar: vi.fn(), subir: vi.fn() }))
vi.mock('../../../infrastructure/services', () => ({ pedidoAdjuntosRepository: repository }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

it('reintenta únicamente los archivos con error usando el mismo identificador', async () => {
  repository.listar.mockResolvedValue([])
  repository.subir.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Conexión interrumpida')).mockResolvedValueOnce(undefined)
  const onGuardados = vi.fn()
  const onClose = vi.fn()
  render(<PedidoAdjuntosDialog pedido={{ id: '706', number: 'PED-706', customerName: 'Cliente de prueba' }} readOnly={false} onClose={onClose} onGuardados={onGuardados} />)

  const pdf = new File(['contenido de prueba'], 'orden.pdf', { type: 'application/pdf' })
  const foto = new File(['contenido de prueba'], 'recepcion.heic')
  fireEvent.change(screen.getByLabelText('Archivos de respaldo'), { target: { files: [pdf, foto] } })
  expect(await screen.findByText('Por guardar · 2 archivos')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar adjuntos' }))

  expect((await screen.findByRole('alert')).textContent).toContain('recepcion.heic')
  expect(screen.queryByText('orden.pdf')).toBeNull()
  expect(onGuardados).toHaveBeenCalledExactlyOnceWith(1)
  expect(onClose).not.toHaveBeenCalled()
  const intento = repository.subir.mock.calls[1][1]
  expect(intento.tipo).toBe('image/heic')

  fireEvent.click(screen.getByRole('button', { name: 'Guardar adjuntos' }))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(repository.subir).toHaveBeenCalledTimes(3)
  expect(repository.subir.mock.lastCall).toEqual(['706', intento])
})
