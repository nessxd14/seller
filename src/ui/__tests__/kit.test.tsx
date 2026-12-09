// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CartPanel, type CartPanelProps } from '../venta/CartPanel'
import { ProductCard } from '../venta/ProductCard'
import { CashCountForm } from '../caja/CashCountForm'
import { CajaView, type CajaViewProps } from '../caja/CajaView'
import type { CatalogProduct } from '../venta/types'

// jsdom no trae la API popover ni ResizeObserver.
HTMLElement.prototype.showPopover ??= function () {}
HTMLElement.prototype.hidePopover ??= function () {}
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} } as unknown as typeof ResizeObserver

afterEach(cleanup)

const cart = (extra: Partial<CartPanelProps> = {}): CartPanelProps => ({
  mode: 'sale', onModeChange: vi.fn(), onQuantity: vi.fn(), onLineAction: vi.fn(),
  lines: [{ key: 'shop:A', name: 'Cuaderno', detail: 'Unidad', quantity: 2, amount: 3700, origin: 'shop', canMove: true }],
  onCustomer: vi.fn(), sellers: [{ value: '', label: 'Sin asignar' }], seller: '', onSeller: vi.fn(),
  summary: { subtotal: 3700, discount: 0, total: 3700, totalLabel: 'Total' },
  checkoutLabel: 'Cobrar', onCheckout: vi.fn(), onSuspend: vi.fn(), onSaveDraft: vi.fn(), onRetakeDraft: vi.fn(), draftsCount: 0,
  onPreview: vi.fn(), suspendedCount: 0, onRestoreSuspended: vi.fn(), ...extra,
})

describe('CartPanel', () => {
  it('muestra unidades y total, y avisa cambios de cantidad', () => {
    const props = cart()
    render(<CartPanel {...props} />)
    expect(screen.getByText('2 unidades')).toBeTruthy()
    expect(screen.getAllByText('Bs 37,00')).toHaveLength(3) // línea, subtotal y total
    fireEvent.click(screen.getByRole('button', { name: 'Aumentar Cuaderno' }))
    expect(props.onQuantity).toHaveBeenCalledWith('shop:A', 3)
  })

  it('el selector de operación cambia de modo y Ctrl + clic en la línea la quita', () => {
    const props = cart()
    render(<CartPanel {...props} modes={['sale', 'transfer']} />)
    expect(screen.getByRole('button', { name: 'Venta' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Traslado' }))
    expect(props.onModeChange).toHaveBeenCalledWith('transfer')
    fireEvent.click(screen.getByRole('button', { name: 'Editar Cuaderno' }), { ctrlKey: true })
    expect(props.onLineAction).toHaveBeenCalledWith('shop:A', 'remove')
  })

  it('en Traslado no muestra totales ni Cobrar', () => {
    render(<CartPanel {...cart({ mode: 'transfer', route: { from: 'Almacén Central', to: 'Tienda' } })} />)
    expect(screen.queryByText('Total')).toBeNull()
    expect(screen.getByRole('button', { name: /Preparar solicitud/ })).toBeTruthy()
  })
})

describe('ProductCard', () => {
  const product: CatalogProduct = { id: 'P', name: 'Pegamento', detail: '120 ml', sku: 'PEG', price: 850, shopStock: 0, warehouseStock: 38, canAddShop: false, canAddVtd: true }
  it('sin stock en tienda ofrece solo VTD', () => {
    const onAdd = vi.fn()
    render(<ProductCard product={product} mode="sale" onAdd={onAdd} />)
    expect(screen.getByText('Solo almacén')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar VTD de Pegamento' }))
    expect(onAdd).toHaveBeenCalledWith('P', 'warehouse')
  })
})

describe('CashCountForm', () => {
  it('suma denominaciones en centavos', () => {
    render(<CashCountForm counts={{ 20000: 2, 50: 3 }} onCount={vi.fn()} drawerEmpty={false} onDrawerEmpty={vi.fn()} totalLabel="Fondo de apertura" />)
    expect(screen.getByRole('status').textContent).toContain('Bs 401,50')
  })
})

describe('CajaView', () => {
  it('sin turno muestra Iniciar caja', () => {
    const onDeclare = vi.fn()
    const props = { profileLabel: 'Mi turno de caja', stage: 'idle', register: { name: 'Caja Tienda', branch: 'Sucursal Central', available: true }, onDeclare } as unknown as CajaViewProps
    render(<CajaView {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Declarar caja' }))
    expect(onDeclare).toHaveBeenCalled()
  })
})
