import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// listFrecuentes guarda el ranking (solo ids) en el dispositivo; los productos se leen frescos.
// Se mockea el cliente de Supabase y se cuentan las consultas por tabla/vista.

const ventas = [
  { producto_id: 1, cantidad_base: 1 }, { producto_id: 1, cantidad_base: 1 }, { producto_id: 1, cantidad_base: 1 },
  { producto_id: 2, cantidad_base: 50 }, { producto_id: 2, cantidad_base: 50 },
  { producto_id: 3, cantidad_base: 2 }, { producto_id: 3, cantidad_base: 1 },
]
const producto = (id: number, nombre: string, precio: number) => ({
  id, nombre, sku_interno: `SKU-${id}`, marca: null, unidad_base: 'unidad', precio_base: precio,
  precio_mayoreo: null, precio_institucion: null, precio_corporativo: null, activo: true,
  imagen_url: null, stock_min: null, punto_reorden: null, familia_id: null, familia: null,
})

const h = vi.hoisted(() => ({ calls: {} as Record<string, number>, precio: 10, falloVentas: false }))

function chain(table: string) {
  h.calls[table] = (h.calls[table] ?? 0) + 1
  const obj: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'gte', 'order', 'range']) obj[m] = () => obj
  const respuesta = () => {
    if (table === 'v_reporte_productos_vendidos') {
      if (h.falloVentas) return { data: null, error: new Error('vista caída') }
      return { data: ventas, error: null }
    }
    // El orden de vuelta de producto no es el del ranking: se reordena en el repositorio.
    if (table === 'producto') return { data: [producto(3, 'Tres', h.precio), producto(1, 'Uno', h.precio), producto(2, 'Dos', h.precio)], error: null }
    return { data: [], error: null }
  }
  obj.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(respuesta()).then(ok, ko)
  return obj
}

vi.mock('../supabaseClient', () => ({ supabase: { from: (t: string) => chain(t) } }))
vi.mock('../CatalogoLocal.supabase', () => ({ catalogoLocal: { indice: () => null, estado: () => null } }))

const store = new Map<string, string>()
const fakeStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
  clear: () => store.clear(),
}
const CLAVE = 'seller:frecuentes:v1:all:12'
// 10-dic-2026 10:00 en Bolivia (UTC−4).
const MANANA_BOLIVIA = Date.UTC(2026, 11, 10, 14, 0, 0)

describe('listFrecuentes — ranking en caché del dispositivo', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MANANA_BOLIVIA)
    vi.stubGlobal('localStorage', fakeStorage)
    store.clear()
    h.calls = {}
    h.precio = 10
    h.falloVentas = false
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  const cargar = async () => (await import('../ProductRepository.supabase')).listFrecuentes()

  it('ordena por veces y desempata por unidades; guarda solo ids', async () => {
    const items = await cargar()
    expect(items.map((p) => p.nombre)).toEqual(['Uno', 'Dos', 'Tres'])
    expect(JSON.parse(store.get(CLAVE)!)).toEqual({ at: MANANA_BOLIVIA, ids: [1, 2, 3] })
  })

  it('segunda llamada dentro del TTL: 0 a v_reporte_productos_vendidos y 1 a producto, con precio fresco', async () => {
    await cargar()
    h.calls = {}
    h.precio = 99
    vi.setSystemTime(MANANA_BOLIVIA + 60_000)
    const items = await cargar()
    expect(h.calls.v_reporte_productos_vendidos ?? 0).toBe(0)
    expect(h.calls.producto).toBe(1)
    expect(items.map((p) => p.nombre)).toEqual(['Uno', 'Dos', 'Tres'])
    expect(items.every((p) => p.precioRetail === 99)).toBe(true)
  })

  it('pasado el TTL de 6 h recalcula', async () => {
    await cargar()
    h.calls = {}
    vi.setSystemTime(MANANA_BOLIVIA + 6 * 3_600_000)
    await cargar()
    expect(h.calls.v_reporte_productos_vendidos).toBe(1)
  })

  it('al cambiar el día en Bolivia recalcula aunque no hayan pasado 6 h', async () => {
    vi.setSystemTime(Date.UTC(2026, 11, 11, 3, 30)) // 23:30 del 10-dic en Bolivia
    await cargar()
    h.calls = {}
    vi.setSystemTime(Date.UTC(2026, 11, 11, 4, 30)) // 00:30 del 11-dic en Bolivia
    await cargar()
    expect(h.calls.v_reporte_productos_vendidos).toBe(1)
  })

  it('JSON corrupto en el almacenamiento → recalcula', async () => {
    store.set(CLAVE, '{no es json')
    await cargar()
    expect(h.calls.v_reporte_productos_vendidos).toBe(1)
    store.set(CLAVE, JSON.stringify({ at: MANANA_BOLIVIA, ids: ['x'] }))
    h.calls = {}
    await cargar()
    expect(h.calls.v_reporte_productos_vendidos).toBe(1)
  })

  it('si localStorage falla, calcula como antes', async () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('bloqueado') } })
    const items = await cargar()
    expect(items).toHaveLength(3)
    expect(h.calls.v_reporte_productos_vendidos).toBe(1)
  })

  it('dos aperturas a la vez hacen una sola carga', async () => {
    const mod = await import('../ProductRepository.supabase')
    const [a, b] = await Promise.all([mod.listFrecuentes(), mod.listFrecuentes()])
    expect(a).toEqual(b)
    expect(h.calls.v_reporte_productos_vendidos).toBe(1)
    expect(h.calls.producto).toBe(1)
  })

  it('una falla no se guarda', async () => {
    h.falloVentas = true
    await expect(cargar()).rejects.toThrow('vista caída')
    expect(store.has(CLAVE)).toBe(false)
    h.falloVentas = false
    await expect(cargar()).resolves.toHaveLength(3)
  })
})
