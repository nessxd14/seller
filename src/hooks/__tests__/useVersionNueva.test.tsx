// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VERSION_CHECK_INTERVAL_MS, useVersionNueva } from '../useVersionNueva'

const ms = (n: number) => act(async () => { await vi.advanceTimersByTimeAsync(n) })
const respuesta = (version: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve({ version }) } as Response)
let visibilidad: DocumentVisibilityState = 'visible'

beforeEach(() => {
  vi.useFakeTimers()
  visibilidad = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibilidad)
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('useVersionNueva', () => {
  it('pide /version.json sin caché al montar; misma versión → no hay nueva', async () => {
    const fetcher = vi.fn(() => respuesta('abc1234'))
    const { result } = renderHook(() => useVersionNueva({ actual: 'abc1234', fetcher }))
    await ms(0)
    expect(fetcher).toHaveBeenCalledWith('/version.json', { cache: 'no-store' })
    expect(result.current.hayNueva).toBe(false)
  })

  it('versión distinta → hayNueva', async () => {
    const fetcher = vi.fn(() => respuesta('def5678'))
    const { result } = renderHook(() => useVersionNueva({ actual: 'abc1234', fetcher }))
    await ms(0)
    expect(result.current.hayNueva).toBe(true)
  })

  it('vuelve a preguntar cada 5 min solo con la pestaña visible', async () => {
    const fetcher = vi.fn(() => respuesta('abc1234'))
    renderHook(() => useVersionNueva({ actual: 'abc1234', fetcher }))
    await ms(0)
    await ms(VERSION_CHECK_INTERVAL_MS)
    expect(fetcher).toHaveBeenCalledTimes(2)
    visibilidad = 'hidden'
    await ms(VERSION_CHECK_INTERVAL_MS)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('al volver a la pestaña pregunta, con el gate de 15 s', async () => {
    const fetcher = vi.fn(() => respuesta('abc1234'))
    renderHook(() => useVersionNueva({ actual: 'abc1234', fetcher }))
    await ms(20_000)
    act(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')) })
    await ms(0)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('errores de red, 404 o JSON sin versión se ignoran', async () => {
    const fetcher = vi.fn()
      .mockImplementationOnce(() => Promise.reject(new Error('sin red')))
      .mockImplementationOnce(() => respuesta(undefined, false))
      .mockImplementationOnce(() => respuesta(42))
    const { result } = renderHook(() => useVersionNueva({ actual: 'abc1234', fetcher }))
    await ms(0)
    await ms(VERSION_CHECK_INTERVAL_MS)
    await ms(VERSION_CHECK_INTERVAL_MS)
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(result.current.hayNueva).toBe(false)
  })
})
