import { describe, expect, it, vi } from 'vitest'
import { crearAlmacenMemoria } from './almacen'
import { aplicarDelta, ErrorEsquemaCatalogo, ErrorRespuestaCatalogo, estadoDesdeSnapshot, validarDelta, validarSnapshot } from './estado'
import { SincronizadorCatalogo, type CanalCatalogo, type ServidorCatalogo } from './sincronizador'
import { ESQUEMA_CATALOGO, type EstadoCatalogo } from './tipos'

const prod = (id: number, extra: Record<string, unknown> = {}) => ({ id, nombre: `Producto ${id}`, activo: true, precio_base: 10, ...extra })
const pres = (id: number, producto_id: number, extra: Record<string, unknown> = {}) => ({ id, producto_id, nombre: 'Unidad', es_base: true, activo: true, factor: 1, precio_retail: 10, ...extra })
const ident = (id: number, presentacion_id: number, valor: string, extra: Record<string, unknown> = {}) => ({ id, presentacion_id, valor, tipo: 'barra', activo: true, ...extra })

const snapshot = (version: number, extra: Record<string, unknown> = {}) => ({
  schema: ESQUEMA_CATALOGO, version,
  productos: [prod(1), prod(2)], presentaciones: [pres(10, 1), pres(20, 2)], identificadores: [ident(100, 10, '779001')],
  familias: [{ id: 5, nombre: 'Papel' }], ubicaciones: [{ id: 7, sucursal_id: 1, codigo_zona: 'VENTAS DIRECTAS' }], sucursales: [{ id: 1, nombre: 'Almacén', tipo: 'fisica' }],
  ...extra,
})

const delta = (version: number, extra: Record<string, unknown> = {}) => ({
  schema: ESQUEMA_CATALOGO, version, reset: false,
  productos: [], presentaciones: [], identificadores: [], familias: [], ubicaciones: [], sucursales: [], borrados: [], ...extra,
})

const local = (version: number, ahora = 1_000): EstadoCatalogo => estadoDesdeSnapshot(validarSnapshot(snapshot(version)), ahora)

interface ServidorFalso extends ServidorCatalogo {
  version: ReturnType<typeof vi.fn<() => Promise<number>>>
  snapshot: ReturnType<typeof vi.fn<() => Promise<unknown>>>
  delta: ReturnType<typeof vi.fn<(desde: number) => Promise<unknown>>>
}

const servidor = (r: { version?: number; snapshot?: unknown; delta?: unknown } = {}): ServidorFalso => ({
  version: vi.fn(async () => r.version ?? 1),
  snapshot: vi.fn(async () => r.snapshot ?? snapshot(r.version ?? 1)),
  delta: vi.fn(async () => r.delta ?? delta(r.version ?? 1)),
})

const crear = (srv: ServidorCatalogo, inicial: EstadoCatalogo | null = null, canal?: CanalCatalogo) => {
  const almacen = crearAlmacenMemoria(inicial)
  const alEsquemaIncompatible = vi.fn()
  let reloj = 5_000
  const sinc = new SincronizadorCatalogo({ servidor: srv, almacen, canal, ahora: () => (reloj += 1), alEsquemaIncompatible })
  return { sinc, almacen, alEsquemaIncompatible }
}

describe('SincronizadorCatalogo.sync', () => {
  it('sin datos locales toma un snapshot y lo guarda', async () => {
    const srv = servidor({ version: 40 })
    const { sinc, almacen } = crear(srv)
    await sinc.iniciar()
    expect(srv.snapshot).toHaveBeenCalledTimes(1)
    expect(srv.version).not.toHaveBeenCalled()
    expect(sinc.estado()?.version).toBe(40)
    expect(almacen.actual()?.version).toBe(40)
    expect(sinc.estado()?.tablas.productos.size).toBe(2)
  })

  it('versión igual: solo pregunta la versión', async () => {
    const srv = servidor({ version: 40 })
    const { sinc } = crear(srv, local(40))
    await sinc.iniciar()
    expect(await sinc.sync()).toBe('sin-cambios')
    expect(srv.snapshot).not.toHaveBeenCalled()
    expect(srv.delta).not.toHaveBeenCalled()
  })

  it('versión mayor: pide el delta desde la versión local y lo aplica', async () => {
    const srv = servidor({ version: 45, delta: delta(45, { productos: [prod(1, { nombre: 'Renombrado', marca: 'Nueva' })] }) })
    const { sinc, almacen } = crear(srv, local(40))
    await sinc.iniciar()
    await vi.waitFor(() => expect(sinc.estado()?.version).toBe(45))
    expect(srv.delta).toHaveBeenCalledWith(40)
    expect(srv.snapshot).not.toHaveBeenCalled()
    expect(sinc.estado()?.tablas.productos.get(1)?.marca).toBe('Nueva')
    expect(sinc.estado()?.tablas.productos.get(2)?.nombre).toBe('Producto 2')
    expect(almacen.actual()?.version).toBe(45)
  })

  it('versión menor (base restaurada): toma un snapshot completo', async () => {
    const srv = servidor({ version: 30 })
    const { sinc } = crear(srv, local(40))
    await sinc.iniciar()
    expect(await sinc.sync()).toBe('snapshot')
    expect(srv.delta).not.toHaveBeenCalled()
    expect(sinc.estado()?.version).toBe(30)
  })

  it('reset del delta: descarta lo local y toma un snapshot', async () => {
    const srv = servidor({ version: 50, delta: { schema: ESQUEMA_CATALOGO, version: 50, reset: true }, snapshot: snapshot(50, { productos: [prod(9)] }) })
    const { sinc } = crear(srv, local(40))
    await sinc.iniciar()
    await vi.waitFor(() => expect(sinc.estado()?.version).toBe(50))
    expect(srv.snapshot).toHaveBeenCalledTimes(1)
    expect([...(sinc.estado()?.tablas.productos.keys() ?? [])]).toEqual([9])
  })

  it('aplica borrados por tabla y desactiva identificadores', async () => {
    const srv = servidor({
      version: 41,
      delta: delta(41, { identificadores: [ident(100, 10, '779001', { activo: false })], borrados: [{ t: 'producto', id: 2 }, { t: 'presentacion', id: 20 }, { t: 'otra_tabla', id: 1 }] }),
    })
    const { sinc } = crear(srv, local(40))
    await sinc.iniciar()
    await vi.waitFor(() => expect(sinc.estado()?.version).toBe(41))
    const tablas = sinc.estado()!.tablas
    expect(tablas.productos.has(2)).toBe(false)
    expect(tablas.presentaciones.has(20)).toBe(false)
    expect(tablas.productos.has(1)).toBe(true)
    expect(tablas.identificadores.get(100)?.activo).toBe(false)
  })

  it('un fallo conserva los datos locales y la versión', async () => {
    const srv = servidor({ version: 45 })
    srv.delta.mockRejectedValue(new Error('offline'))
    const { sinc, almacen } = crear(srv, local(40))
    await sinc.iniciar()
    expect(await sinc.sync()).toBe('fallo')
    expect(sinc.estado()?.version).toBe(40)
    expect(sinc.estado()?.tablas.productos.size).toBe(2)
    expect(almacen.actual()?.version).toBe(40)
  })

  it('un fallo sin datos locales no deja nada instalado y no rechaza', async () => {
    const srv = servidor()
    srv.snapshot.mockRejectedValue(new Error('offline'))
    const { sinc } = crear(srv)
    await expect(sinc.iniciar()).resolves.toBeUndefined()
    expect(sinc.estado()).toBeNull()
  })

  it('una respuesta malformada se trata como fallo', async () => {
    const { sinc } = crear(servidor({ version: 41, delta: { schema: ESQUEMA_CATALOGO, version: 41, productos: [{ nombre: 'sin id' }] } }), local(40))
    await sinc.iniciar()
    expect(await sinc.sync()).toBe('fallo')
    expect(sinc.estado()?.version).toBe(40)
  })

  it('esquema distinto: avisa para volver al camino anterior y no instala nada', async () => {
    const { sinc, alEsquemaIncompatible } = crear(servidor({ snapshot: { ...snapshot(40), schema: 1 } }))
    await sinc.iniciar()
    expect(sinc.estado()).toBeNull()
    expect(alEsquemaIncompatible).toHaveBeenCalledWith(expect.any(ErrorEsquemaCatalogo))
  })

  it('un solo sync a la vez', async () => {
    const srv = servidor({ version: 40 })
    const { sinc } = crear(srv, local(40))
    await sinc.iniciar()
    await sinc.sync() // joins the background sync started by iniciar()
    srv.version.mockClear()
    const [a, b, c] = await Promise.all([sinc.sync(), sinc.sync(), sinc.sync()])
    expect([a, b, c]).toEqual(['sin-cambios', 'sin-cambios', 'sin-cambios'])
    expect(srv.version).toHaveBeenCalledTimes(1)
  })

  it('con datos locales los muestra antes de que termine el sync', async () => {
    let liberar: (v: number) => void = () => {}
    const srv = servidor()
    srv.version.mockImplementation(() => new Promise<number>((resolve) => { liberar = resolve }))
    const { sinc } = crear(srv, local(40))
    await sinc.iniciar()
    expect(sinc.estado()?.version).toBe(40)
    liberar(40)
  })

  it('registra la hora del último sync exitoso, no la de un fallo', async () => {
    const srv = servidor({ version: 40 })
    const { sinc } = crear(srv, local(40, 1_000))
    await sinc.iniciar()
    await vi.waitFor(() => expect(sinc.ultimoSyncExitoso()).toBeGreaterThan(5_000))
    const exito = sinc.ultimoSyncExitoso()
    srv.version.mockRejectedValue(new Error('offline'))
    await sinc.sync()
    expect(sinc.ultimoSyncExitoso()).toBe(exito)
  })
})

describe('varias pestañas', () => {
  it('no pisa el almacén con un delta más viejo: recarga lo guardado', async () => {
    const srv = servidor({ version: 41, delta: delta(41, { productos: [prod(1, { nombre: 'De la 41' })] }) })
    const { sinc, almacen } = crear(srv, local(40))
    await sinc.iniciar()
    srv.version.mockClear()
    // Another tab stores version 42 while this one is still at 40.
    const otraPestana = aplicarDelta(local(40), validarDelta(delta(42, { productos: [prod(1, { nombre: 'De la 42' })] })), 9_000).estado
    await almacen.guardarCompleto(otraPestana)
    await sinc.sync()
    await vi.waitFor(() => expect(sinc.estado()?.version).toBe(42))
    expect(almacen.actual()?.tablas.productos.get(1)?.nombre).toBe('De la 42')
    expect(sinc.estado()?.tablas.productos.get(1)?.nombre).toBe('De la 42')
  })

  it('publica la versión nueva y recarga del almacén al recibir aviso de otra pestaña', async () => {
    let oyente: (v: number) => void = () => {}
    const canal: CanalCatalogo = { publicar: vi.fn(), alRecibir: (fn) => { oyente = fn; return () => {} } }
    const srv = servidor({ version: 41, delta: delta(41) })
    const { sinc, almacen } = crear(srv, local(40), canal)
    await sinc.iniciar()
    await vi.waitFor(() => expect(canal.publicar).toHaveBeenCalledWith(41))

    await almacen.guardarCompleto(local(43))
    srv.version.mockClear()
    oyente(43)
    await vi.waitFor(() => expect(sinc.estado()?.version).toBe(43))
    expect(srv.version).not.toHaveBeenCalled()
  })
})

describe('validación de respuestas', () => {
  it('rechaza versión ausente o filas sin id', () => {
    expect(() => validarSnapshot({ ...snapshot(1), version: null })).toThrow(ErrorRespuestaCatalogo)
    expect(() => validarSnapshot({ ...snapshot(1), productos: [{ nombre: 'x' }] })).toThrow(ErrorRespuestaCatalogo)
    expect(() => validarSnapshot(null)).toThrow(ErrorRespuestaCatalogo)
  })

  it('el delta es idempotente', () => {
    const d = validarDelta(delta(41, { productos: [prod(1, { marca: 'X' })], borrados: [{ t: 'producto', id: 2 }] }))
    const una = aplicarDelta(local(40), d, 1).estado
    const dos = aplicarDelta(una, d, 1).estado
    expect([...dos.tablas.productos.entries()]).toEqual([...una.tablas.productos.entries()])
  })
})
