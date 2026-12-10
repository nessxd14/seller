// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const version = vi.hoisted(() => ({ hayNueva: true }))
vi.mock('../../hooks/useVersionNueva', () => ({ useVersionNueva: () => ({ hayNueva: version.hayNueva }) }))
import { AvisoVersionNueva, POSPONER_AVISO_MS } from '../AvisoVersionNueva'
import { registrarTrabajo, useTrabajoEnCurso } from '../../context/trabajoEnCurso'

const botonActualizar = () => screen.getByRole('button', { name: 'Actualizar' })

beforeEach(() => { version.hayNueva = true })
afterEach(() => { cleanup(); vi.useRealTimers() })

function Carrito({ lineas }: { lineas: number }) {
  useTrabajoEnCurso(lineas > 0, 'carrito')
  return null
}

describe('AvisoVersionNueva', () => {
  it('sin versión nueva no muestra nada', () => {
    version.hayNueva = false
    render(<AvisoVersionNueva recargar={vi.fn()} />)
    expect(screen.queryByText(/versión nueva/)).toBeNull()
  })

  it('con carrito vacío «Actualizar» recarga; con líneas queda deshabilitado y la barra sigue', () => {
    const recargar = vi.fn()
    const { rerender } = render(<><Carrito lineas={0} /><AvisoVersionNueva recargar={recargar} /></>)
    expect(screen.getByText('Hay una versión nueva del Seller.')).toBeTruthy()
    expect((botonActualizar() as HTMLButtonElement).disabled).toBe(false)

    rerender(<><Carrito lineas={2} /><AvisoVersionNueva recargar={recargar} /></>)
    expect((botonActualizar() as HTMLButtonElement).disabled).toBe(true)
    expect(botonActualizar().parentElement?.getAttribute('title')).toBe('Termina lo que estás haciendo primero')
    fireEvent.click(botonActualizar())
    expect(recargar).not.toHaveBeenCalled()

    rerender(<><Carrito lineas={0} /><AvisoVersionNueva recargar={recargar} /></>)
    fireEvent.click(botonActualizar())
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('una ventana modal abierta (cobro, arqueo, VTD…) también bloquea', async () => {
    render(<AvisoVersionNueva recargar={vi.fn()} />)
    const ventana = document.createElement('div')
    ventana.setAttribute('role', 'dialog')
    ventana.setAttribute('aria-modal', 'true')
    await act(async () => { document.body.appendChild(ventana) })
    expect((botonActualizar() as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { ventana.remove() })
    expect((botonActualizar() as HTMLButtonElement).disabled).toBe(false)
  })

  it('un trabajo registrado fuera de React también bloquea', () => {
    const soltar = registrarTrabajo('edición de pedido')
    render(<AvisoVersionNueva recargar={vi.fn()} />)
    expect((botonActualizar() as HTMLButtonElement).disabled).toBe(true)
    act(() => soltar())
    expect((botonActualizar() as HTMLButtonElement).disabled).toBe(false)
  })

  it('«Más tarde» la esconde 30 minutos', async () => {
    vi.useFakeTimers()
    render(<AvisoVersionNueva recargar={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Más tarde' }))
    expect(screen.queryByText(/versión nueva/)).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(POSPONER_AVISO_MS - 1000) })
    expect(screen.queryByText(/versión nueva/)).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(screen.getByText('Hay una versión nueva del Seller.')).toBeTruthy()
  })
})
