// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfigPageKit } from './ConfigPageKit'

const repo = vi.hoisted(() => ({
  getEmpresaConfig: vi.fn(), saveEmpresaConfig: vi.fn(), listUsers: vi.fn(), listSucursales: vi.fn(), listCajas: vi.fn(),
}))
vi.mock('../../infrastructure/services', () => ({ configService: repo }))
vi.mock('../../config/empresaStore', () => ({ loadEmpresaConfig: vi.fn() }))
const flags = vi.hoisted(() => ({ supabase: false }))
vi.mock('../../config/featureFlags', () => ({ featureFlags: flags }))
vi.mock('../../infrastructure/supabase/DocumentosEmpresaStorage', () => ({ uploadDocumentoEmpresa: vi.fn(), getDocumentoEmpresaSignedUrl: vi.fn().mockResolvedValue('') }))
vi.mock('../../infrastructure/supabase/PendienteSyncHermesRepository', () => ({ pendienteSyncHermesRepository: { listPendientes: vi.fn().mockResolvedValue([]) } }))
vi.mock('../../infrastructure/supabase/PendienteSyncHermesPagoRepository', () => ({ pendienteSyncHermesPagoRepository: { listPendientes: vi.fn().mockResolvedValue([]) } }))
vi.mock('../../infrastructure/hermes/client', () => ({ registrarCargoSaldo: vi.fn(), registrarPago: vi.fn() }))

afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); flags.supabase = false })

const empresa = {
  razonSocial: 'Cation SRL', nit: '123', direccion: '', ciudad: 'Trinidad', telefono: '', email: '',
  pieDocumento: '', selloUrl: '', firmaUrl: '', firmaNombre: '', firmaCargo: '',
}
const preparar = () => {
  repo.getEmpresaConfig.mockResolvedValue(empresa)
  repo.saveEmpresaConfig.mockImplementation(async (value) => value)
  repo.listUsers.mockResolvedValue([{ id: '1', nombre: 'Andrea', email: 'andrea@x.bo', rol: 'admin', activo: true }])
  repo.listSucursales.mockResolvedValue([])
  repo.listCajas.mockResolvedValue([])
}

describe('ConfigPageKit', () => {
  it('guarda los cambios de la empresa', async () => {
    preparar()
    const notify = vi.fn()
    render(<ConfigPageKit notify={notify} canEdit />)
    fireEvent.change(await screen.findByLabelText('Razón social'), { target: { value: 'Nueva SRL' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(notify).toHaveBeenCalledWith('Datos de la empresa guardados'))
    expect(repo.saveEmpresaConfig).toHaveBeenCalledWith({ ...empresa, razonSocial: 'Nueva SRL' })
  })

  it('sin permiso no deja editar ni guardar', async () => {
    preparar()
    render(<ConfigPageKit notify={vi.fn()} canEdit={false} />)
    expect((await screen.findByLabelText('Razón social') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Guardar cambios' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Solo un administrador puede editar los datos de la empresa.')).toBeTruthy()
  })

  it('con Supabase ofrece sello, firma y las colas de Hermes', async () => {
    preparar()
    flags.supabase = true
    render(<ConfigPageKit notify={vi.fn()} canEdit />)
    expect(await screen.findByLabelText('Sello')).toBeTruthy()
    expect(screen.getByLabelText('Firma')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sincronización Hermes' }))
    await waitFor(() => expect(screen.getAllByText('No hay sincronizaciones pendientes')).toHaveLength(2))
  })

  it('filtra usuarios, recuerda los formatos y no ofrece Totales ni Hermes en modo mock', async () => {
    preparar()
    render(<ConfigPageKit notify={vi.fn()} canEdit />)
    await screen.findByLabelText('Razón social')
    expect(screen.queryByRole('button', { name: 'Totales' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sincronización Hermes' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Usuarios' }))
    expect(screen.getByText('andrea@x.bo')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Buscar usuario'), { target: { value: 'zzz' } })
    expect(screen.getByText('No encontramos usuarios')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Impresión' }))
    fireEvent.click(screen.getByLabelText('Térmico 58 mm'))
    fireEvent.click(screen.getByLabelText('Rollo 80 mm'))
    expect(Object.values({ ...localStorage })).toEqual(expect.arrayContaining(['ticket-58', 'rollo-80']))
  })
})
