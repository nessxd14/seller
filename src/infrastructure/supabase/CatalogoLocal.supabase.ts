import { supabase } from './supabaseClient'
import { leerTodo } from './paginacion'
import { PRODUCT_COLUMNS } from './productoColumnas'
import { featureFlags } from '../../config/featureFlags'
import { construirIndice, type FilaIdentificador, type FilaPresentacionCatalogo, type IndiceCatalogo } from '../../domain/catalog/catalogoLocal'
import type { ProductoRow } from '../../domain/catalog/mapeoProducto'
import { crearAlmacenIndexedDb, crearAlmacenMemoria, hayIndexedDb } from '../../lib/catalogoLocal/almacen'
import { datosParaIndice } from '../../lib/catalogoLocal/datosIndice'
import { ErrorEsquemaCatalogo } from '../../lib/catalogoLocal/estado'
import { crearCanalBroadcast, SincronizadorCatalogo, type ServidorCatalogo } from '../../lib/catalogoLocal/sincronizador'
import type { EstadoCatalogo } from '../../lib/catalogoLocal/tipos'

// Catálogo activo en memoria (≈1.660 productos, 2.740 presentaciones, 2.300 identificadores).
// Se carga una vez por sesión y responde búsqueda, presentaciones, identificadores y códigos
// sin ida y vuelta a la red. Stock, reservas y precios sugeridos NO pasan por acá.
// Si no está cargado o falla, el repositorio sigue usando la red como siempre.

export const REINTENTO_CARGA_MS = 60_000
export const VENTANA_REFRESCO_MS = 30_000
export const EDAD_MAXIMA_SIN_VERSION_MS = 15 * 60_000
const CODIGO_FUNCION_INEXISTENTE = 'PGRST202'

const PRESENTACION_COLUMNS = 'presentacion_id,producto_id,nombre,factor_unidad_base,es_base,activo,precio_retail,precio_mayoreo,precio_institucion,precio_corporativo,tiene_precio_propio,vende_tienda,vende_almacen'

/** `null` = no se pudo leer (función inexistente u otro error): la carga sigue sin versión. */
const leerVersion = async (): Promise<number | null> => {
  const { data, error } = await supabase.rpc('catalogo_version')
  if (error || data == null) return null
  return Number(data)
}

const hayUsuarioAutenticado = async (): Promise<boolean> => {
  const { data } = await supabase.auth.getSession()
  return Boolean(data.session)
}

/** What the repository and the screens use, whichever loader is behind it. */
export interface CatalogoEnMemoria {
  listo(): boolean
  indice(): IndiceCatalogo | null
  /** Local rows from snapshot/delta (branches, locations, brands…); `null` on the old network path. */
  estado(): EstadoCatalogo | null
  asegurarCarga(): Promise<void>
  refrescarSiCambio(): Promise<void>
  invalidar(): void
  suscribir(oyente: () => void): () => void
  /** true when the last successful sync is older than 30 min ("catálogo desactualizado"). */
  desactualizado(): boolean
}

// Cargador anterior: se conserva una versión detrás de VITE_CATALOGO_LOCAL=0 y como respaldo
// automático si el servidor no responde con el esquema esperado.
class CatalogoLocal implements CatalogoEnMemoria {
  private indiceActual: IndiceCatalogo | null = null
  private enCurso: Promise<void> | null = null
  private versionCargada: number | null = null
  private cargadoEn = 0
  private ultimoFallo = Number.NEGATIVE_INFINITY
  private ultimoRefresco = Number.NEGATIVE_INFINITY
  /** Cambia en cada invalidar(): una carga que termina después de cerrar sesión no instala nada. */
  private generacion = 0

  listo(): boolean {
    return this.indiceActual !== null
  }

  indice(): IndiceCatalogo | null {
    return this.indiceActual
  }

  estado(): EstadoCatalogo | null {
    return null
  }

  suscribir(): () => void {
    return () => {}
  }

  desactualizado(): boolean {
    return false
  }

  /** Carga una vez; los llamadores concurrentes comparten la misma promesa. Nunca rechaza. */
  asegurarCarga(): Promise<void> {
    if (this.indiceActual) return Promise.resolve()
    if (this.enCurso) return this.enCurso
    if (Date.now() - this.ultimoFallo < REINTENTO_CARGA_MS) return Promise.resolve()
    return this.iniciarCarga()
  }

  async refrescarSiCambio(): Promise<void> {
    if (!this.indiceActual) return this.asegurarCarga()
    if (this.enCurso) return
    const ahora = Date.now()
    if (ahora - this.ultimoRefresco < VENTANA_REFRESCO_MS) return
    this.ultimoRefresco = ahora
    const generacion = this.generacion
    try {
      const { data, error } = await supabase.rpc('catalogo_version')
      if (generacion !== this.generacion || this.enCurso) return
      if (error) {
        // Sin la migración la función no existe: se refresca por edad, sin tratarlo como error.
        if ((error as { code?: string }).code === CODIGO_FUNCION_INEXISTENTE && Date.now() - this.cargadoEn > EDAD_MAXIMA_SIN_VERSION_MS) await this.iniciarCarga()
        return
      }
      if (data != null && Number(data) !== this.versionCargada) await this.iniciarCarga()
    } catch {
      // Cualquier otro error: se conserva el índice actual y se reintenta en el próximo disparo.
    }
  }

  invalidar(): void {
    this.generacion += 1
    this.indiceActual = null
    this.enCurso = null
    this.versionCargada = null
    this.cargadoEn = 0
    this.ultimoFallo = Number.NEGATIVE_INFINITY
    this.ultimoRefresco = Number.NEGATIVE_INFINITY
  }

  private iniciarCarga(): Promise<void> {
    const generacion = this.generacion
    const promesa = this.cargar(generacion).finally(() => {
      if (this.enCurso === promesa) this.enCurso = null
    })
    this.enCurso = promesa
    return promesa
  }

  private async cargar(generacion: number): Promise<void> {
    try {
      // RLS: sin sesión las lecturas volverían vacías y el índice quedaría mudo. No cuenta como fallo.
      if (!(await hayUsuarioAutenticado())) return
      // La versión se registra antes de leer: si cambia durante la carga, el próximo refresco recarga.
      // Se espera antes de arrancar las lecturas: si fuera en paralelo, un cambio guardado mientras
      // se leen los datos podría registrar la versión nueva junto con datos viejos.
      const version = await leerVersion().catch(() => null)
      const [productos, presentaciones, identificadores] = await Promise.all([
        leerTodo<ProductoRow>((desde, hasta) => supabase.from('producto').select(PRODUCT_COLUMNS).eq('activo', true).order('id', { ascending: true }).range(desde, hasta) as unknown as PromiseLike<{ data: ProductoRow[] | null; error: unknown }>),
        leerTodo<FilaPresentacionCatalogo>((desde, hasta) => supabase.from('v_presentacion_precio').select(PRESENTACION_COLUMNS).order('presentacion_id', { ascending: true }).range(desde, hasta) as unknown as PromiseLike<{ data: FilaPresentacionCatalogo[] | null; error: unknown }>),
        leerTodo<FilaIdentificador>((desde, hasta) => supabase.from('identificador').select('id,presentacion_id,tipo,valor,es_principal').eq('activo', true).order('id', { ascending: true }).range(desde, hasta) as unknown as PromiseLike<{ data: FilaIdentificador[] | null; error: unknown }>),
      ])
      if (generacion !== this.generacion) return
      // Un solo intercambio: las búsquedas en curso siguen con el índice anterior.
      this.indiceActual = construirIndice({ productos, presentaciones, identificadores })
      this.versionCargada = version
      this.cargadoEn = Date.now()
    } catch {
      // El índice anterior (o null) se conserva y todo sigue por la red; se reintenta tras un minuto.
      if (generacion === this.generacion) this.ultimoFallo = Date.now()
    }
  }
}

export const catalogoLegado = new CatalogoLocal()

// ---------------------------------------------------------------------------------------------
// Catálogo local versionado (Fase 2): IndexedDB + catalogo_snapshot / catalogo_delta.

export const CATALOGO_DESACTUALIZADO_MS = 30 * 60_000
/** Sync while the tab is visible. Focus/visibility triggers go through createRefreshGate (15 s). */
export const INTERVALO_SYNC_CATALOGO_MS = 5 * 60_000

/** PostgREST error → Error. A missing function means the server is not on this contract. */
const aError = (error: { code?: string; message?: string }, funcion: string): Error =>
  error.code === CODIGO_FUNCION_INEXISTENTE ? new ErrorEsquemaCatalogo(`sin ${funcion}`) : new Error(`${funcion}: ${error.message ?? 'error'}`)

const llamarRpc = async (funcion: string, args?: Record<string, unknown>): Promise<unknown> => {
  const { data, error } = await supabase.rpc(funcion, args)
  if (error) throw aError(error, funcion)
  return data
}

const servidorSupabase: ServidorCatalogo = {
  version: async () => {
    const data = await llamarRpc('catalogo_version')
    if (data == null) throw new Error('catalogo_version vacío')
    return Number(data)
  },
  snapshot: () => llamarRpc('catalogo_snapshot'),
  delta: (desde) => llamarRpc('catalogo_delta', { p_desde: desde }),
}

/** One database per Supabase project: moving to another server starts from zero. */
export const nombreBaseCatalogo = (url: string | undefined): string => {
  try {
    const { hostname, port } = new URL(url ?? '')
    const ref = hostname.endsWith('.supabase.co') ? hostname.split('.')[0] : `${hostname}${port ? `:${port}` : ''}`
    return `catalogo:${ref}`
  } catch {
    return 'catalogo:sin-proyecto'
  }
}

const crearSincronizador = (alEsquemaIncompatible: (error: ErrorEsquemaCatalogo) => void): SincronizadorCatalogo => {
  const nombre = nombreBaseCatalogo(import.meta.env.VITE_SUPABASE_URL as string | undefined)
  return new SincronizadorCatalogo({
    servidor: servidorSupabase,
    almacen: hayIndexedDb() ? crearAlmacenIndexedDb(nombre) : crearAlmacenMemoria(),
    canal: crearCanalBroadcast('catalogo') ?? undefined,
    alEsquemaIncompatible,
  })
}

export class CatalogoPersistente implements CatalogoEnMemoria {
  private sincronizador: SincronizadorCatalogo | null = null
  private soltarSincronizador: (() => void) | null = null
  private arranque: Promise<void> | null = null
  private usarLegado = false
  private ultimoFallo = Number.NEGATIVE_INFINITY
  private cache: { estado: EstadoCatalogo; indice: IndiceCatalogo } | null = null
  private readonly oyentes = new Set<() => void>()
  /** Changes on every invalidar(): a start that finishes after logout installs nothing. */
  private generacion = 0

  constructor(
    private readonly legado: CatalogoLocal,
    private readonly fabrica: (alEsquemaIncompatible: (error: ErrorEsquemaCatalogo) => void) => SincronizadorCatalogo = crearSincronizador,
  ) {}

  listo(): boolean {
    return this.indice() !== null
  }

  /** Built once per state, not per keystroke. */
  indice(): IndiceCatalogo | null {
    if (this.usarLegado) return this.legado.indice()
    const estado = this.sincronizador?.estado() ?? null
    if (!estado) return null
    if (this.cache?.estado !== estado) this.cache = { estado, indice: construirIndice(datosParaIndice(estado)) }
    return this.cache.indice
  }

  estado(): EstadoCatalogo | null {
    return this.usarLegado ? null : this.sincronizador?.estado() ?? null
  }

  asegurarCarga(): Promise<void> {
    if (this.usarLegado) return this.legado.asegurarCarga()
    if (this.sincronizador?.estado()) return Promise.resolve()
    if (this.arranque) return this.arranque
    if (Date.now() - this.ultimoFallo < REINTENTO_CARGA_MS) return Promise.resolve()
    const promesa = this.arrancar(this.generacion).finally(() => { if (this.arranque === promesa) this.arranque = null })
    this.arranque = promesa
    return promesa
  }

  /** Version check + delta. Callers rate-limit it (focus gate, 5-min interval). Never rejects. */
  async refrescarSiCambio(): Promise<void> {
    if (this.usarLegado) return this.legado.refrescarSiCambio()
    if (!this.sincronizador?.estado()) return this.asegurarCarga()
    await this.sincronizador.sync()
  }

  invalidar(): void {
    this.generacion += 1
    this.soltarSincronizador?.()
    this.sincronizador?.cerrar()
    this.sincronizador = null
    this.soltarSincronizador = null
    this.arranque = null
    this.cache = null
    this.usarLegado = false
    this.ultimoFallo = Number.NEGATIVE_INFINITY
    this.legado.invalidar()
    this.avisar()
  }

  suscribir(oyente: () => void): () => void {
    this.oyentes.add(oyente)
    return () => { this.oyentes.delete(oyente) }
  }

  desactualizado(): boolean {
    if (this.usarLegado || !this.sincronizador?.estado()) return false
    return Date.now() - this.sincronizador.ultimoSyncExitoso() > CATALOGO_DESACTUALIZADO_MS
  }

  private async arrancar(generacion: number): Promise<void> {
    // RLS: without a session the RPCs would answer empty. Not a failure.
    if (!(await hayUsuarioAutenticado().catch(() => false))) return
    if (generacion !== this.generacion) return
    if (!this.sincronizador) {
      const sincronizador = this.fabrica(() => { if (generacion === this.generacion) this.pasarALegado() })
      this.sincronizador = sincronizador
      this.soltarSincronizador = sincronizador.suscribir(() => this.avisar())
    }
    await this.sincronizador.iniciar()
    if (generacion !== this.generacion || this.usarLegado) return
    if (!this.sincronizador?.estado()) this.ultimoFallo = Date.now()
  }

  private pasarALegado(): void {
    this.usarLegado = true
    this.soltarSincronizador?.()
    this.sincronizador?.cerrar()
    this.sincronizador = null
    this.soltarSincronizador = null
    this.cache = null
    void this.legado.asegurarCarga().then(() => this.avisar())
    this.avisar()
  }

  private avisar(): void {
    this.oyentes.forEach((oyente) => oyente())
  }
}

export const catalogoLocal: CatalogoEnMemoria = featureFlags.catalogoLocal ? new CatalogoPersistente(catalogoLegado) : catalogoLegado

/**
 * Something changed the catalog (a write from this app, or a Realtime notice in Phase 3): sync now.
 * Never rejects.
 */
export const notifyCatalogChanged = (): Promise<void> => catalogoLocal.refrescarSiCambio()
