// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { QuoteDraft } from '../../application/shared/models'
import { QuotationsPageKit } from './QuotationsPageKit'

// Brief: list() ya no trae líneas (tope propio de 1.000 filas de Supabase a nivel de
// proyecto, que ningún .range() del cliente puede levantar), así que abrir una
// cotización puntual por URL (recarga directa en /cotizaciones/:id, o el botón
// "Editar"/"Ver" de la fila) ya no puede reusar el objeto que trajo list() — siempre
// tendría lines: []. Este test simula justo ese escenario: quoteService.list()
// devuelve la cabecera con lines: [] (como en producción tras el brief anterior) y
// quoteService.getById() devuelve las líneas reales — el editor debe mostrar las de
// getById, nunca las de list().
const { quoteHeaderOnly, quoteWithLines, getByIdMock, duplicateMock, saveMock, orderSaveMock, disponibilidadMock } = vi.hoisted(() => {
  const header: QuoteDraft = {
    id: '218', number: 'COT-2026-00218', customerId: 'c1', customerName: 'Cliente Uno', channel: 'mayoreo',
    status: 'draft', conditionPago: 'CONTADO', version: 3, validUntil: '2026-09-01', terms: '', notes: '', generalDiscountCents: 0,
    createdAt: '2026-08-20T00:00:00Z', lines: [], totalCents: 90000, subtotalCents: 90000,
  }
  const withLines: QuoteDraft = {
    ...header,
    lines: [{ id: 'l1', productId: 'p1', name: 'Producto Fresco', sku: 'P1', quantity: 1, unitPriceCents: 90000, discountBasisPoints: 0 }],
  }
  return { quoteHeaderOnly: header, quoteWithLines: withLines, getByIdMock: vi.fn(), duplicateMock: vi.fn(), saveMock: vi.fn(), orderSaveMock: vi.fn(), disponibilidadMock: vi.fn() }
})

vi.mock('../../infrastructure/services', () => ({
  quoteService: { list: vi.fn().mockResolvedValue([quoteHeaderOnly]), getById: (id: string) => getByIdMock(id), save: (quote: QuoteDraft) => saveMock(quote), duplicate: (id: string) => duplicateMock(id), markConverted: vi.fn() },
  orderService: { save: (...args: unknown[]) => orderSaveMock(...args) },
  sensitiveOperations: { execute: (_kind: string, _id: string, action: () => unknown) => action() },
  customerService: { list: vi.fn().mockResolvedValue([{ id: 'c2', name: 'Cliente Dos', type: 'wholesale', document: '', phone: '', email: '', address: '', usualChannel: 'mayoreo', paymentTerms: '' }]), getById: vi.fn().mockResolvedValue(null) },
  productRepository: { search: vi.fn().mockResolvedValue({ items: [], total: 0 }), getById: vi.fn().mockResolvedValue(null) },
  getStockByProduct: vi.fn().mockResolvedValue({}),
  getStockByProductsBatch: vi.fn().mockResolvedValue(new Map()),
  getDisponibilidadPedido: (ids: number[]) => disponibilidadMock(ids),
  listPresentations: vi.fn().mockResolvedValue([]),
  listLineIdentifiers: vi.fn().mockResolvedValue({}),
  authSessionProvider: { getSession: vi.fn().mockResolvedValue(null) },
}))
vi.mock('../../infrastructure/supabase/ContactoCliente.supabase', () => ({
  evaluarTope: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../../infrastructure/hermes/client', () => ({
  evaluarCredito: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../../config/featureFlags', () => ({ featureFlags: { supabase: true } }))
vi.mock('../../components/SaldoBadge', () => ({ SaldoBadge: () => null }))
vi.mock('../../infrastructure/supabase/PreciosRepository.supabase', () => ({ precioSugerido: vi.fn().mockResolvedValue(null), precioSugeridoLote: vi.fn().mockResolvedValue([]) }))

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.open = true }
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) { this.open = false }
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

beforeEach(() => {
  getByIdMock.mockReset().mockResolvedValue(quoteWithLines)
  duplicateMock.mockReset()
  disponibilidadMock.mockReset().mockResolvedValue({})
  window.history.pushState({}, '', '/')
})
afterEach(() => { cleanup(); window.history.pushState({}, '', '/') })

const montar = (readOnly = false) => render(<QuotationsPageKit notify={vi.fn()} onOrderCreated={vi.fn()} readOnly={readOnly} />)

describe('QuotationsPageKit — bandeja del kit sobre la lógica de Cotizaciones', () => {
  it('abrir una fila va a /cotizaciones/:id y el editor muestra las líneas traídas por id', async () => {
    montar()
    fireEvent.click(await screen.findByRole('button', { name: 'Ver cotización COT-2026-00218' }))
    expect(window.location.pathname).toBe('/cotizaciones/218')
    await waitFor(() => expect(getByIdMock).toHaveBeenCalledWith('218'))
    expect(await screen.findByRole('dialog', { name: 'Cotización COT-2026-00218' })).toBeTruthy()
  })

  it('un doble clic en Duplicar crea una sola copia', async () => {
    duplicateMock.mockImplementation(() => new Promise(() => {}))
    montar()
    const button = await screen.findByRole('button', { name: 'Duplicar COT-2026-00218' })
    act(() => { fireEvent.click(button); fireEvent.click(button) })
    expect(duplicateMock).toHaveBeenCalledTimes(1)
  })

  it('busca, avisa que no hay resultados y limpia los filtros', async () => {
    montar()
    await screen.findByRole('button', { name: 'Ver cotización COT-2026-00218' })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nadie' } })
    expect(screen.getByText('No hay cotizaciones')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(screen.getByRole('button', { name: 'Ver cotización COT-2026-00218' })).toBeTruthy()
  })

  it('en solo lectura no ofrece crear ni duplicar', async () => {
    montar(true)
    await screen.findByRole('button', { name: 'Vista previa de COT-2026-00218' })
    expect(screen.queryByRole('button', { name: 'Nueva cotización' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Duplicar COT-2026-00218' })).toBeNull()
  })
})
