// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CobrarVtdPaymentModal } from '../CobrarVtdPaymentModal'

afterEach(cleanup)

it('rebalancea ambos importes y valida el efectivo recibido antes de cobrar', () => {
  const confirmar = vi.fn()
  render(<CobrarVtdPaymentModal ventas={[
    { ventaId: '1', numero: 'VTD-1', estado: 'ABIERTA', totalBs: 90, pagoPosterior: false, creadoEn: '2026-12-05' },
  ]} submitting={false} error="" onClose={() => undefined} onConfirm={confirmar} />)

  fireEvent.click(screen.getByRole('button', { name: 'Pago mixto' }))
  const efectivo = screen.getByRole('spinbutton', { name: 'Efectivo (Bs)' }) as HTMLInputElement
  const qr = screen.getByRole('spinbutton', { name: 'QR (Bs)' }) as HTMLInputElement
  const declara = (input: HTMLInputElement, value: string) => {
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value } })
    fireEvent.blur(input)
  }

  declara(efectivo, '20')
  expect(qr.value).toBe('70')
  declara(qr, '54.75')
  expect(efectivo.value).toBe('35.25')
  const recibido = screen.getByRole('spinbutton', { name: /Recibido en efectivo/ }) as HTMLInputElement
  const confirmarBoton = screen.getByRole('button', { name: 'Confirmar cobro' }) as HTMLButtonElement
  declara(recibido, '30')
  expect(confirmarBoton.disabled).toBe(true)
  declara(recibido, '40')
  fireEvent.click(confirmarBoton)
  expect(confirmar).toHaveBeenCalledExactlyOnceWith([
    { method: 'cash', amountCents: 3525, receivedCents: 4000 },
    { method: 'qr', amountCents: 5475 },
  ])
})
