// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { KitShell, type KitShellProps } from '../KitShell'

vi.mock('../../context/CashSessionContext', () => ({ useCashSession: () => ({ sessionId: null }) }))
vi.mock('../useTurnoFooterLabel', () => ({ useTurnoFooterLabel: () => 'Caja cerrada' }))
vi.mock('../../features/cash/arqueos/ArqueoCampana', () => ({ ArqueoCampana: () => <div data-testid="campana" /> }))
afterEach(cleanup)

const props = (extra: Partial<KitShellProps> = {}): KitShellProps => ({
  active: 'Venta', onNavigate: vi.fn(), isEnabled: (m) => m !== 'Configuración', onOpenShortcuts: vi.fn(),
  notify: vi.fn(), esVenta: true, modo: 'venta', children: <p>pantalla</p>, ...extra,
})

describe('KitShell', () => {
  it('muestra solo los módulos permitidos y navega con el nombre de PosPage', () => {
    const onNavigate = vi.fn()
    render(<KitShell {...props({ onNavigate })} />)
    const menu = screen.getByRole('navigation', { name: 'Módulos de Seller' })
    expect(within(menu).queryByRole('button', { name: 'Configuración' })).toBeNull()
    fireEvent.click(within(menu).getByRole('button', { name: 'Venta Directa' }))
    expect(onNavigate).toHaveBeenCalledWith('Venta Directa')
  })

  it('conserva las acciones de la cabecera anterior', () => {
    const onRegistrarPago = vi.fn()
    const onSignOut = vi.fn()
    render(<KitShell {...props({ onRegistrarPago, onSignOut })} />)
    expect(screen.getByTestId('campana')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(onRegistrarPago).toHaveBeenCalledOnce()
    expect(onSignOut).toHaveBeenCalledOnce()
  })

  it('deja las pantallas actuales y sus avisos bajo las clases de las que cuelgan sus estilos', () => {
    render(<KitShell {...props({ esVenta: false, extras: <span>aviso</span> })} />)
    for (const texto of ['pantalla', 'aviso']) expect(screen.getByText(texto).closest('.app-shell.pos-root.seller-shell.module-mode')).not.toBeNull()
  })
})
