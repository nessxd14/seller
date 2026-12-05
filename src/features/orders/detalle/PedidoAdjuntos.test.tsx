// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PedidoAdjuntosDialog, ResumenDocumentosPedido } from './PedidoAdjuntos'

const repository = vi.hoisted(() => ({ listar: vi.fn(), subir: vi.fn(), consultarTituloProceso: vi.fn(), guardarTituloProceso: vi.fn() }))
vi.mock('../../../infrastructure/services', () => ({ pedidoAdjuntosRepository: repository }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

it('guarda el tipo de cada archivo y conserva su clasificación al reintentar un fallo parcial', async () => {
  repository.listar.mockResolvedValue([])
  repository.consultarTituloProceso.mockResolvedValue('')
  let confirmarPrimero = () => {}
  const primeraSubida = new Promise<void>((resolve) => { confirmarPrimero = resolve })
  repository.subir.mockReturnValueOnce(primeraSubida).mockRejectedValueOnce(new Error('Conexión interrumpida')).mockResolvedValueOnce(undefined)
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
  expect(screen.getByRole('region', { name: 'Documentos por guardar' })).toBeTruthy()
  expect(await screen.findByText(/Factura · HEIC/)).toBeTruthy()
  expect(screen.getByText('2 archivos por guardar')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))
  const avance = screen.getByRole('progressbar', { name: 'Archivos procesados' }) as HTMLProgressElement
  expect(avance.max).toBe(2)
  expect(avance.value).toBe(0)
  confirmarPrimero()

  expect((await screen.findByRole('alert')).textContent).toContain('recepcion.heic')
  expect(screen.queryByText('orden.pdf')).toBeNull()
  expect(onGuardados).toHaveBeenCalledExactlyOnceWith(1)
  expect(onClose).not.toHaveBeenCalled()
  const intento = repository.subir.mock.calls[1][1]
  expect(repository.subir.mock.calls[0][1].tipoDocumento).toBe('acta_entrega')
  expect(intento.tipo).toBe('image/heic')
  expect(intento.tipoDocumento).toBe('factura')

  fireEvent.click(screen.getByRole('tab', { name: 'Documentos cargados' }))
  expect(screen.getByText('Carga parcial')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: 'Adjuntar Documentos' }))
  expect(screen.getByText('1 archivo por guardar')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Guardar todo' }))
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Documentos cargados' }).getAttribute('aria-selected')).toBe('true'))
  expect(repository.subir).toHaveBeenCalledTimes(3)
  expect(repository.subir.mock.lastCall).toEqual(['706', intento])
  expect(screen.getByText('Carga guardada')).toBeTruthy()
})

it('guarda el título institucional, la solicitud y su recepción en un solo grupo', async () => {
  repository.listar.mockResolvedValue([])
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

it('identifica como cargados los documentos históricos agrupados bajo el tipo vigente', async () => {
  const archivo = { ruta: '706/doc', nombre: 'Respaldo.pdf', tipo: 'application/pdf', bytes: 100, creadoEn: '2026-12-01' }
  repository.listar.mockResolvedValue([
    { ...archivo, tipoDocumento: 'constancia_recepcion' },
    { ...archivo, ruta: '706/solicitud', tipoDocumento: 'recepcion_solicitud' },
    { ...archivo, ruta: '706/pago', tipoDocumento: 'comprobante_sigep' },
  ])
  repository.consultarTituloProceso.mockResolvedValue('Licitación diciembre')

  render(<ResumenDocumentosPedido pedidoId="706" canal="institucional" revision={0} />)

  expect(await screen.findByText('3 archivos · 2 requisitos pendientes')).toBeTruthy()
  expect(screen.getByText('Acta de entrega / Constancia de recepción de entrega').textContent).toContain('Cargado')
  expect(screen.getByText('Solicitud de pago / Recepción de solicitud de pago').textContent).toContain('Cargado')
  expect(screen.getByText('Orden de compra').textContent).toContain('Pendiente')
  expect(screen.getByText('Factura').textContent).toContain('Pendiente')
})

it('permite reintentar el título si su consulta falla sin marcarlo pendiente', async () => {
  repository.listar.mockResolvedValue([])
  repository.consultarTituloProceso.mockRejectedValueOnce(new Error('Sin conexión')).mockResolvedValueOnce('Licitación diciembre')

  render(<ResumenDocumentosPedido pedidoId="706" canal="institucional" revision={0} />)

  expect(await screen.findByText('Sin verificar')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar título' }))
  await waitFor(() => expect(screen.queryByText('Sin verificar')).toBeNull())
  expect(screen.getByText('Título del proceso de compra').textContent).toContain('Cargado')
})
