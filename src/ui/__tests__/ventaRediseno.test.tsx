// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Plus } from 'lucide-react'
import { CartLine } from '../venta/CartPanel'
import { SideTab } from '../venta/SideTab'
import { ProductCard } from '../venta/ProductCard'
import type { CartLineView, CatalogProduct } from '../venta/types'

afterEach(cleanup)

const line: CartLineView = { key: '1', name: 'Cuaderno', detail: 'CUA', quantity: 2, amount: 3700, origin: 'shop', canMove: true }

describe('Botón VTD por línea', () => {
  it('apagado en Tienda, verde en Almacén, y bloqueado cuando ya se pidió', () => {
    const onToggle = vi.fn()
    const { rerender } = render(<ul><CartLine line={line} transfer={false} onQuantity={vi.fn()} onLineAction={vi.fn()}
      vtdToggle={{ active: false, title: 'Pedir a almacén (VTD)', onToggle }} /></ul>)
    const button = screen.getByRole('button', { name: 'Pedir a almacén (VTD)' })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(button)
    expect(onToggle).toHaveBeenCalledOnce()

    rerender(<ul><CartLine line={{ ...line, origin: 'warehouse' }} transfer={false} onQuantity={vi.fn()} onLineAction={vi.fn()}
      vtdToggle={{ active: true, requested: true, title: 'Ya solicitado a almacén', onToggle }} /></ul>)
    const requested = screen.getByRole('button', { name: 'Ya solicitado a almacén' })
    expect(requested.getAttribute('aria-pressed')).toBe('true')
    expect((requested as HTMLButtonElement).disabled).toBe(true)
  })

  it('no aparece en un ítem personalizado', () => {
    render(<ul><CartLine line={{ ...line, custom: true }} transfer={false} onQuantity={vi.fn()} onLineAction={vi.fn()}
      vtdToggle={{ active: false, title: 'Pedir a almacén (VTD)', onToggle: vi.fn() }} /></ul>)
    expect(screen.queryByRole('button', { name: 'Pedir a almacén (VTD)' })).toBeNull()
    expect(screen.getByText('Personalizado · sin inventario')).toBeTruthy()
  })
})

describe('Pestaña lateral', () => {
  it('abre su panel, lo cierra con Escape y avisa el cambio', () => {
    const onOpenChange = vi.fn()
    const { rerender } = render(<SideTab icon={Plus} label="Agregar ítem personalizado (F10)" tip="Ítem personalizado · F10" open={false} onOpenChange={onOpenChange}><p>Formulario</p></SideTab>)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar ítem personalizado (F10)' }))
    expect(onOpenChange).toHaveBeenCalledWith(true)
    rerender(<SideTab icon={Plus} label="Agregar ítem personalizado (F10)" tip="Ítem personalizado · F10" open onOpenChange={onOpenChange}><p>Formulario</p></SideTab>)
    expect(screen.getByRole('dialog', { name: 'Agregar ítem personalizado (F10)' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
  })
})

describe('Tarjeta de producto (estilo Almacén)', () => {
  const base: CatalogProduct = { id: 'P', name: 'Pegamento', detail: '120 ml', sku: 'PEG', price: 850, shopStock: 4, warehouseStock: 38, canAddShop: true, canAddVtd: true }
  it('muestra el estado del stock y «En carrito»', () => {
    render(<ProductCard product={{ ...base, inCart: 2 }} mode="sale" onAdd={vi.fn()} />)
    expect(screen.getByText('En ambos')).toBeTruthy()
    expect(screen.getByText(/En carrito · 2/)).toBeTruthy()
  })
  it('Mayús + clic en Agregar la manda como VTD', () => {
    const onAdd = vi.fn()
    render(<ProductCard product={base} mode="sale" onAdd={onAdd} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Pegamento' }), { shiftKey: true })
    expect(onAdd).toHaveBeenCalledWith('P', 'warehouse')
  })
})
