// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { TableList } from '../shared/Tray'
import { ConfirmDialog } from '../shared/Forms'
import { CustomerFormDialog } from '../comercial/ClientesView'
import { VtdAdjustDialog } from '../venta-directa/VentaDirectaView'
import type { VtdSale } from '../venta-directa/types'
import { Trash2 } from 'lucide-react'

// jsdom no trae <dialog> modal, popover ni ResizeObserver.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
HTMLElement.prototype.showPopover ??= function () {}
HTMLElement.prototype.hidePopover ??= function () {}
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} } as unknown as typeof ResizeObserver

afterEach(cleanup)

describe('TableList', () => {
  it('elige la fila sin anidar botones y deja usar los botones de la celda', () => {
    const onSelect = vi.fn()
    const onAttach = vi.fn()
    render(<TableList label="Pedidos" template="1fr auto" rows={[{ id: 'PED-1' }]} rowKey={(r) => r.id} onSelect={onSelect} rowLabel={(r) => `Ver ${r.id}`}
      columns={[{ label: 'Pedido' }, { label: '' }]} cells={(r) => [r.id, <button type="button" onClick={onAttach}>Adjuntar</button>]} />)
    expect(document.querySelector('button button')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver PED-1' }))
    expect(onSelect).toHaveBeenCalledWith({ id: 'PED-1' })
    fireEvent.click(screen.getByRole('button', { name: 'Adjuntar' }))
    expect(onAttach).toHaveBeenCalled()
  })
})

describe('ConfirmDialog', () => {
  it('exige el motivo antes de confirmar', () => {
    const onConfirm = vi.fn()
    render(<ConfirmDialog open onClose={vi.fn()} icon={Trash2} title="Anular" reasonLabel="Motivo" confirmLabel="Anular" onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: 'Anular' }))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('motivo')
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Pedido duplicado' } })
    fireEvent.click(screen.getByRole('button', { name: 'Anular' }))
    expect(onConfirm).toHaveBeenCalledWith('Pedido duplicado')
  })
})

describe('CustomerFormDialog', () => {
  it('pide NIT a una institución', () => {
    const onSave = vi.fn()
    render(<CustomerFormDialog open onClose={vi.fn()} onSave={onSave}
      typeOptions={[{ value: 'retail', label: 'Minorista' }, { value: 'institutional', label: 'Institución / Gobierno' }]} documentOptions={[{ value: 'CI', label: 'CI' }]} />)
    fireEvent.change(screen.getByLabelText('Tipo de cliente'), { target: { value: 'institutional' } })
    fireEvent.change(screen.getByLabelText('Nombre o razón social'), { target: { value: 'U.E. Nueva' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }))
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('NIT obligatorio'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }))
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ type: 'institutional', documentType: 'NIT', documentNumber: '123456' }))
  })
})

describe('VtdAdjustDialog', () => {
  const sale: VtdSale = {
    id: 'VTD-1', customer: 'Elena', created: '08:53', stage: 'requested', payment: 'unpaid', paid: 0, timeline: [],
    shortage: { lineKey: 'A', available: 5, at: '09:05' },
    lines: [{ key: 'A', name: 'Papel', pack: 'Resma', sku: 'A', qty: 6, price: 5300 }, { key: 'B', name: 'Lápiz', pack: 'Caja', sku: 'B', qty: 2, price: 2800 }],
  }
  it('parte de lo que Almacén tiene y recalcula el total', () => {
    const onConfirm = vi.fn()
    render(<VtdAdjustDialog sale={sale} onClose={vi.fn()} onConfirm={onConfirm} />)
    expect(screen.getByText('Bs 321,00')).toBeTruthy() // 5 × 53 + 2 × 28
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Faltante en almacén' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar ajuste' }))
    expect(onConfirm).toHaveBeenCalledWith({ A: 5, B: 2 }, 'Faltante en almacén')
  })
})
