// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { EmpresaConfig } from '../../../application/ports/configRepository'

const h = vi.hoisted(() => ({ upload: vi.fn(), sign: vi.fn(), save: vi.fn(), banco: vi.fn(), previsualizar: vi.fn(), sesion: { sessionId: '5' as string | null }, cargar: vi.fn() }))
vi.mock('../../../infrastructure/supabase/DocumentosEmpresaStorage', () => ({ uploadDocumentoEmpresa: h.upload, getDocumentoEmpresaSignedUrl: h.sign }))
vi.mock('../../../infrastructure/services', () => ({ configService: { saveEmpresaConfig: h.save }, turnoService: { estadoBancoQr: h.banco } }))
vi.mock('../../../context/CashSessionContext', () => ({ useCashSession: () => h.sesion }))
vi.mock('../../pantalla/PantallaClienteContext', () => ({ usePantallaCliente: () => ({ previsualizarQr: h.previsualizar }) }))
vi.mock('../../../config/empresaStore', () => ({ loadEmpresaConfig: h.cargar }))
import { CobroQrSection } from '../CobroQrSection'

const base: EmpresaConfig = { razonSocial: 'X', nit: '', direccion: '', ciudad: '', telefono: '', email: '', pieDocumento: '', selloUrl: '', firmaUrl: '', firmaNombre: '', firmaCargo: '', qrCobroUrl: '', qrCobroTitular: '', qrCobroActualizadoEn: '', qrCobroActualizadoPor: '', qrModo: 'ESTATICO' }

beforeEach(() => {
  vi.clearAllMocks()
  h.sesion.sessionId = '5'
  h.sign.mockResolvedValue('https://x.test/qr-firmado.png')
  h.banco.mockResolvedValue({ ultimoLatido: null, minutosDesde: 0.67, enLinea: true })
  h.upload.mockResolvedValue('qr-cobro.png')
})
afterEach(cleanup)

const montar = (over: Partial<EmpresaConfig> = {}, canEdit = true) => {
  const onChange = vi.fn(); const notify = vi.fn()
  const r = render(<CobroQrSection empresa={{ ...base, ...over }} onChange={onChange} canEdit={canEdit} notify={notify} />)
  return { onChange, notify, ...r }
}
const archivo = (nombre: string, tipo: string, bytes = 1000) => new File([new Uint8Array(bytes)], nombre, { type: tipo })
const subir = (container: HTMLElement, file: File) => fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } })

describe('Configuración → Cobro con QR', () => {
  it('muestra el encabezado y los dos modos; el de la API del BNB está deshabilitado con «Próximamente»', () => {
    montar()
    expect(screen.getByRole('heading', { name: 'Cobro con QR' })).toBeTruthy()
    expect(screen.getByText('QR que ve el cliente al pagar en caja y en la pantalla del cliente')).toBeTruthy()
    const estatico = screen.getByRole('radio', { name: /QR estático de la tienda/ }) as HTMLInputElement
    const api = screen.getByRole('radio', { name: /QR por venta \(API del BNB\)/ }) as HTMLInputElement
    expect(estatico.checked).toBe(true)
    expect(api.disabled).toBe(true)
    expect(screen.getByText('Próximamente')).toBeTruthy()
    expect(screen.getByText(/Se habilita cuando el BNB entregue el acceso/)).toBeTruthy()
  })

  it('siempre hay una vista previa de 220×220: «Sin QR», la imagen si carga, o «No se pudo cargar el QR»', async () => {
    const sin = montar()
    expect(screen.getByText('Sin QR')).toBeTruthy()
    sin.unmount()
    const ok = montar({ qrCobroUrl: 'qr-cobro.png' })
    expect(((await screen.findByAltText('QR de la tienda')) as HTMLImageElement).src).toBe('https://x.test/qr-firmado.png')
    fireEvent.error(screen.getByAltText('QR de la tienda'))
    expect((await screen.findByRole('status')).textContent).toBe('No se pudo cargar el QR')
    expect(ok.container.querySelector('.image-upload-qr')).toBeTruthy()
  })

  it('si no se pudo firmar la ruta, el recuadro lo dice en vez de quedar vacío', async () => {
    h.sign.mockResolvedValue('')
    montar({ qrCobroUrl: 'qr-cobro.png' })
    expect((await screen.findByText('No se pudo cargar el QR'))).toBeTruthy()
  })

  it('subir una imagen PNG guarda la ruta en qrCobroUrl y sube como qr-cobro', async () => {
    const { container, onChange } = montar()
    subir(container, archivo('mi-qr.png', 'image/png'))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ qrCobroUrl: 'qr-cobro.png' })))
    expect(h.upload).toHaveBeenCalledWith(expect.any(File), 'qr-cobro')
  })

  it('rechaza lo que no es PNG/JPG o pesa más de 2 MB', async () => {
    const { container, notify } = montar()
    subir(container, archivo('qr.gif', 'image/gif'))
    expect(notify).toHaveBeenCalledWith('El QR debe ser una imagen PNG o JPG')
    subir(container, archivo('grande.png', 'image/png', 2 * 1024 * 1024 + 1))
    expect(notify).toHaveBeenCalledWith('El QR pesa más de 2 MB. Sube una imagen más liviana')
    expect(h.upload).not.toHaveBeenCalled()
  })

  it('un no admin lo ve de solo lectura: campos y carga deshabilitados, sin «Guardar»', () => {
    const { container } = montar({ qrCobroUrl: 'qr-cobro.png', qrCobroTitular: 'Cation' }, false)
    expect(screen.getByText('Solo un administrador puede cambiar el QR de cobro.')).toBeTruthy()
    expect((container.querySelector('input[type="file"]') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByLabelText(/Titular de la cuenta/) as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('radio', { name: /QR estático/ }) as HTMLInputElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: /Guardar QR/ })).toBeNull()
  })

  it('guardar manda QR, titular y modo, refresca el store compartido y avisa', async () => {
    h.save.mockResolvedValue({ ...base, qrCobroUrl: 'qr-cobro.png', qrCobroTitular: 'Cation', qrCobroActualizadoEn: '2026-12-01T10:00:00Z', qrCobroActualizadoPor: 'ness@x.com' })
    const { onChange, notify } = montar({ qrCobroUrl: 'qr-cobro.png', qrCobroTitular: 'Cation' })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar QR' }))
    await waitFor(() => expect(h.save).toHaveBeenCalledWith({ qrCobroUrl: 'qr-cobro.png', qrCobroTitular: 'Cation', qrModo: 'ESTATICO' }))
    await waitFor(() => expect(h.cargar).toHaveBeenCalled())
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ qrCobroActualizadoPor: 'ness@x.com' }))
    expect(notify).toHaveBeenCalledWith('QR de cobro guardado')
  })

  it('muestra quién y cuándo lo actualizó, y el estado del banco', async () => {
    montar({ qrCobroUrl: 'qr-cobro.png', qrCobroActualizadoEn: '2026-12-01T10:00:00Z', qrCobroActualizadoPor: 'ness@x.com' })
    expect(screen.getByText(/Actualizado el .* por ness/)).toBeTruthy()
    expect(await screen.findByText(/Pagos del banco: en línea \(último aviso hace 40 s\)/)).toBeTruthy()
  })

  it('el estado del banco sin datos sale en rojo con los minutos', async () => {
    h.banco.mockResolvedValue({ ultimoLatido: null, minutosDesde: 12, enLinea: false })
    montar()
    const linea = await screen.findByText(/Pagos del banco: sin datos hace 12 min/)
    expect(linea.className).toContain('banco-estado-offline')
  })

  it('«Probar en la pantalla del cliente» manda el QR firmado; sin turno abierto está deshabilitado con su explicación', async () => {
    montar({ qrCobroUrl: 'qr-cobro.png', qrCobroTitular: 'Cation' })
    fireEvent.click(screen.getByRole('button', { name: 'Probar en la pantalla del cliente' }))
    await waitFor(() => expect(h.previsualizar).toHaveBeenCalledWith({ imagenUrl: 'https://x.test/qr-firmado.png', monto: 0, estado: 'esperando', titular: 'Cation' }))
    cleanup()
    h.sesion.sessionId = null
    montar({ qrCobroUrl: 'qr-cobro.png' })
    const boton = screen.getByRole('button', { name: 'Probar en la pantalla del cliente' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    expect(boton.title).toContain('Abre un turno de caja')
  })
})
