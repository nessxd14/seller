import { afterEach, describe, expect, it, vi } from 'vitest'

// The same catalog served two ways — the old paginated PostgREST reads and the new
// catalogo_snapshot payload — must give the repository exactly the same answers.

const { fromMock, rpcMock, getSessionMock } = vi.hoisted(() => ({ fromMock: vi.fn(), rpcMock: vi.fn(), getSessionMock: vi.fn() }))
vi.mock('../supabaseClient', () => ({ supabase: { from: fromMock, rpc: rpcMock, auth: { getSession: getSessionMock } } }))

// ---- Old shape (PostgREST rows) ----------------------------------------------------------------
const productoRow = (id: number, nombre: string, extra: Record<string, unknown> = {}) => ({
  id, nombre, sku_interno: `S${id}`, marca: 'Marca', unidad_base: 'unidad', precio_base: 5, precio_mayoreo: null,
  precio_institucion: null, precio_corporativo: null, activo: true, imagen_url: null, imagen_miniatura_url: null, stock_min: null, punto_reorden: null, familia_id: null, familia: null, ...extra,
})
const presRow = (id: number, producto_id: number, extra: Record<string, unknown> = {}) => ({
  presentacion_id: id, producto_id, nombre: 'Unidad', factor_unidad_base: 1, es_base: true, activo: true, precio_retail: 5,
  precio_mayoreo: 5, precio_institucion: 5, precio_corporativo: 5, tiene_precio_propio: false, vende_tienda: true, vende_almacen: true, ...extra,
})

const red: Record<string, unknown[]> = {
  producto: [
    productoRow(1, 'Papel Bond Carta', { precio_mayoreo: 4.5, familia_id: 3, familia: { nombre: 'Papelería' } }),
    productoRow(2, 'Bolígrafo Azul', { precio_institucion: 7, marca: 'Pilot', imagen_miniatura_url: 'https://x/m.jpg' }),
  ],
  v_presentacion_precio: [
    presRow(10, 1),
    presRow(11, 1, { nombre: 'Caja', factor_unidad_base: 12, es_base: false, precio_retail: 60 }),
    presRow(12, 1, { nombre: 'Vieja', es_base: false, activo: false }),
    presRow(20, 2, { vende_almacen: false }),
  ],
  identificador: [
    { id: 1, presentacion_id: 10, tipo: 'barra', valor: '779001', es_principal: true },
    { id: 2, presentacion_id: 11, tipo: 'barra', valor: '779111', es_principal: false },
    { id: 3, presentacion_id: 20, tipo: 'fabrica', valor: 'FAB-2', es_principal: null },
  ],
}

// ---- New shape (catalogo_snapshot, nulls stripped, inactive rows included) --------------------
const snapshot = {
  schema: 2,
  version: 77,
  productos: [
    { id: 1, nombre: 'Papel Bond Carta', sku: 'S1', marca: 'Marca', unidad_base: 'unidad', precio_base: 5, precio_mayoreo: 4.5, activo: true, familia_id: 3 },
    { id: 2, nombre: 'Bolígrafo Azul', sku: 'S2', marca: 'Pilot', unidad_base: 'unidad', precio_base: 5, precio_institucion: 7, activo: true, imagen_miniatura_url: 'https://x/m.jpg' },
    { id: 3, nombre: 'Producto inactivo', sku: 'S3', activo: false },
  ],
  presentaciones: [
    { id: 10, producto_id: 1, nombre: 'Unidad', es_base: true, activo: true, factor: 1, precio_retail: 5, precio_mayoreo: 5, precio_institucion: 5, precio_corporativo: 5, precio_propio: false, vende_tienda: true, vende_almacen: true },
    { id: 11, producto_id: 1, nombre: 'Caja', es_base: false, activo: true, factor: 12, precio_retail: 60, precio_mayoreo: 5, precio_institucion: 5, precio_corporativo: 5, precio_propio: false, vende_tienda: true, vende_almacen: true },
    { id: 12, producto_id: 1, nombre: 'Vieja', es_base: false, activo: false, factor: 1, precio_retail: 5, precio_mayoreo: 5, precio_institucion: 5, precio_corporativo: 5, precio_propio: false, vende_tienda: true, vende_almacen: true },
    { id: 20, producto_id: 2, nombre: 'Unidad', es_base: true, activo: true, factor: 1, precio_retail: 5, precio_mayoreo: 5, precio_institucion: 5, precio_corporativo: 5, precio_propio: false, vende_tienda: true, vende_almacen: false },
  ],
  identificadores: [
    { id: 1, presentacion_id: 10, valor: '779001', tipo: 'barra', activo: true, es_principal: true },
    { id: 2, presentacion_id: 11, valor: '779111', tipo: 'barra', activo: true, es_principal: false },
    { id: 3, presentacion_id: 20, valor: 'FAB-2', tipo: 'fabrica', activo: true },
    { id: 4, presentacion_id: 20, valor: 'BAJA-9', tipo: 'barra', activo: false },
  ],
  familias: [{ id: 3, nombre: 'Papelería' }],
  ubicaciones: [{ id: 7, sucursal_id: 1, codigo_zona: 'VENTAS DIRECTAS', activo: true }, { id: 8, sucursal_id: 2, codigo_zona: 'VENTAS DIRECTAS' }],
  sucursales: [{ id: 1, nombre: 'Almacén Central', tipo: 'fisica', control_stock_default: 'ESTRICTO' }, { id: 2, nombre: 'Tienda', tipo: 'fisica', control_stock_default: 'LIBRE' }, { id: 3, nombre: 'Shopify', tipo: 'virtual' }],
}

const builderRed = (filas: unknown[]) => {
  const builder: Record<string, unknown> = {}
  for (const metodo of ['select', 'eq', 'order']) builder[metodo] = () => builder
  builder.range = (desde: number, hasta: number) => Promise.resolve({ data: filas.slice(desde, hasta + 1), error: null })
  return builder
}

const cargar = async (modo: 'red' | 'snapshot') => {
  vi.stubEnv('VITE_CATALOGO_LOCAL', modo === 'red' ? '0' : '1')
  vi.resetModules()
  fromMock.mockReset().mockImplementation((tabla: string) => builderRed(red[tabla] ?? []))
  rpcMock.mockReset().mockImplementation(async (funcion: string) => {
    if (funcion === 'catalogo_version') return { data: 77, error: null }
    if (funcion === 'catalogo_snapshot') return { data: structuredClone(snapshot), error: null }
    return { data: null, error: { code: 'XX', message: `inesperada ${funcion}` } }
  })
  getSessionMock.mockReset().mockResolvedValue({ data: { session: { access_token: 't' } } })
  const { catalogoLocal } = await import('../CatalogoLocal.supabase')
  const repo = await import('../ProductRepository.supabase')
  await catalogoLocal.asegurarCarga()
  return { catalogoLocal, repo }
}

const consultas = async (repo: Awaited<ReturnType<typeof cargar>>['repo']) => ({
  todos: await repo.productRepository.search({ query: '', active: true, page: { page: 1, pageSize: 50 } }),
  porNombre: await repo.productRepository.search({ query: 'boligrafo', active: true, page: { page: 1, pageSize: 10 } }),
  porCodigo: await repo.productRepository.search({ query: '779111', active: true, page: { page: 1, pageSize: 10 } }),
  porMarca: await repo.productRepository.search({ query: 'pilot', active: true, page: { page: 1, pageSize: 10 } }),
  porId: await repo.productRepository.getById('1'),
  porSku: await repo.productRepository.findBySku('S2'),
  presentaciones1: await repo.listPresentations(1),
  presentaciones2: await repo.listPresentations(2),
  identificadores: await repo.listIdentifiersForProducts(['1', '2']),
  escaneoCaja: await repo.productRepository.resolveScannedCode('779111'),
  escaneoFabrica: await repo.productRepository.resolveScannedCode('FAB-2'),
})

afterEach(() => { vi.unstubAllEnvs() })

describe('catálogo persistente: mismas respuestas que el cargador por red', () => {
  it('búsqueda, presentaciones, identificadores y escaneo coinciden', async () => {
    const porRed = await consultas((await cargar('red')).repo)
    const { repo, catalogoLocal } = await cargar('snapshot')
    expect(catalogoLocal.estado()?.version).toBe(77)
    fromMock.mockClear(); rpcMock.mockClear()
    const porSnapshot = await consultas(repo)

    expect(porSnapshot).toEqual(porRed)
    // Served from memory: no PostgREST reads, no RPCs.
    expect(fromMock).not.toHaveBeenCalled()
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('precios de canal y "heredado" vienen de las columnas del producto', async () => {
    const { repo } = await cargar('snapshot')
    const [papel] = (await repo.productRepository.search({ query: 'papel', active: true, page: { page: 1, pageSize: 5 } })).items
    expect(papel).toMatchObject({ precioRetail: 5, precioMayoreo: 4.5, precioInstitucional: 5, familiaNombre: 'Papelería' })
    expect(papel.preciosHeredados).toEqual({ mayoreo: false, institucional: true, corporativo: true })
  })

  it('un identificador inactivo no encuentra nada localmente', async () => {
    const { repo } = await cargar('snapshot')
    expect((await repo.productRepository.search({ query: 'BAJA-9', active: true, page: { page: 1, pageSize: 5 } })).total).toBe(0)
  })

  it('marcas, sucursales y ubicación de Venta Directa sin red', async () => {
    const { repo } = await cargar('snapshot')
    const { configRepository } = await import('../ConfigRepository.supabase')
    const { getUbicacionVentasDirectas } = await import('../VentaDirectaRepository.supabase')
    fromMock.mockClear(); rpcMock.mockClear()
    expect(await repo.listBrands()).toEqual({ marcas: ['Marca', 'Pilot'], sinMarca: 0 })
    expect(await configRepository.listSucursales()).toEqual([{ id: 1, nombre: 'Almacén Central', tipo: 'fisica' }, { id: 2, nombre: 'Tienda', tipo: 'fisica' }])
    expect(await getUbicacionVentasDirectas()).toBe(7)
    expect(fromMock).not.toHaveBeenCalled()
  })

  it('servidor en otro esquema: vuelve solo al cargador por red', async () => {
    vi.stubEnv('VITE_CATALOGO_LOCAL', '1')
    vi.resetModules()
    fromMock.mockReset().mockImplementation((tabla: string) => builderRed(red[tabla] ?? []))
    rpcMock.mockReset().mockImplementation(async (funcion: string) =>
      funcion === 'catalogo_snapshot' ? { data: { ...structuredClone(snapshot), schema: 1 }, error: null } : { data: 77, error: null })
    getSessionMock.mockReset().mockResolvedValue({ data: { session: { access_token: 't' } } })
    const { catalogoLocal } = await import('../CatalogoLocal.supabase')
    await catalogoLocal.asegurarCarga()
    await vi.waitFor(() => expect(catalogoLocal.listo()).toBe(true))
    expect(catalogoLocal.estado()).toBeNull()
    expect(fromMock).toHaveBeenCalledWith('producto')
  })
})
