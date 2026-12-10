import type { AlmacenCatalogo } from './almacen'
import { aplicarDelta, ErrorEsquemaCatalogo, estadoDesdeSnapshot, validarDelta, validarSnapshot } from './estado'
import type { EstadoCatalogo } from './tipos'

// Keeps the local catalog in step with the server:
//   server version == local  → nothing to do
//   server version  < local  → full snapshot (the database was restored from a backup)
//   server version  > local  → catalogo_delta(local), or a snapshot if the server answers reset
// One sync at a time. A failure never drops the data already loaded.

export interface ServidorCatalogo {
  version(): Promise<number>
  snapshot(): Promise<unknown>
  delta(desde: number): Promise<unknown>
}

/** Tells the other tabs of this browser that storage has a new version (BroadcastChannel). */
export interface CanalCatalogo {
  publicar(version: number): void
  alRecibir(oyente: (version: number) => void): () => void
}

export type ResultadoSync = 'sin-cambios' | 'delta' | 'snapshot' | 'fallo' | 'esquema'

export interface OpcionesSincronizador {
  servidor: ServidorCatalogo
  almacen: AlmacenCatalogo
  canal?: CanalCatalogo
  ahora?: () => number
  /** The server answered a schema this client cannot read: the caller falls back to the old path. */
  alEsquemaIncompatible?: (error: ErrorEsquemaCatalogo) => void
}

const SIN_FECHA = Number.NEGATIVE_INFINITY

export class SincronizadorCatalogo {
  private estadoActual: EstadoCatalogo | null = null
  private enCurso: Promise<ResultadoSync> | null = null
  private ultimoExito = SIN_FECHA
  private readonly oyentes = new Set<() => void>()
  private cerrado = false
  /** Turned off after a storage error: memory stays correct, storage keeps its older consistent copy. */
  private persistir = true
  private readonly soltarCanal: (() => void) | null
  private readonly ahora: () => number

  constructor(private readonly opciones: OpcionesSincronizador) {
    this.ahora = opciones.ahora ?? Date.now
    this.soltarCanal = opciones.canal?.alRecibir((version) => { void this.recargarDesdeAlmacen(version) }) ?? null
  }

  estado(): EstadoCatalogo | null {
    return this.estadoActual
  }

  /** Last time the local data was confirmed current with the server (ms epoch; -Infinity = never). */
  ultimoSyncExitoso(): number {
    return this.ultimoExito
  }

  suscribir(oyente: () => void): () => void {
    this.oyentes.add(oyente)
    return () => { this.oyentes.delete(oyente) }
  }

  /**
   * Loads storage. With local data it resolves right away and syncs in the background; with
   * nothing stored it waits for the first snapshot. Never rejects.
   */
  async iniciar(): Promise<void> {
    const local = await this.opciones.almacen.leer().catch(() => null)
    if (this.cerrado) return
    if (local && !this.estadoActual) {
      this.ultimoExito = local.updatedAt
      this.instalar(local)
      void this.sync()
      return
    }
    await this.sync()
  }

  /** Single flight: concurrent callers share the same promise. Never rejects. */
  sync(): Promise<ResultadoSync> {
    if (this.cerrado) return Promise.resolve('fallo')
    if (this.enCurso) return this.enCurso
    const promesa = this.ejecutar().finally(() => { if (this.enCurso === promesa) this.enCurso = null })
    this.enCurso = promesa
    return promesa
  }

  /** Stops listening and ignores any sync still in flight. Stored data is kept. */
  cerrar(): void {
    this.cerrado = true
    this.soltarCanal?.()
    this.oyentes.clear()
  }

  private async ejecutar(): Promise<ResultadoSync> {
    try {
      const local = this.estadoActual
      const resultado = local ? await this.actualizar(local) : await this.tomarSnapshot()
      if (!this.cerrado) {
        this.ultimoExito = this.ahora()
        this.avisar()
      }
      return resultado
    } catch (error) {
      if (this.cerrado) return 'fallo'
      this.avisar()
      if (error instanceof ErrorEsquemaCatalogo) {
        this.opciones.alEsquemaIncompatible?.(error)
        return 'esquema'
      }
      return 'fallo'
    }
  }

  private async actualizar(local: EstadoCatalogo): Promise<ResultadoSync> {
    const version = Number(await this.opciones.servidor.version())
    if (!Number.isSafeInteger(version)) throw new Error(`catalogo_version devolvió ${String(version)}`)
    if (version === local.version) return 'sin-cambios'
    if (version < local.version) return this.tomarSnapshot()
    const delta = validarDelta(await this.opciones.servidor.delta(local.version))
    if (delta.reset || delta.version < local.version) return this.tomarSnapshot()
    if (this.cerrado) return 'delta'
    const { estado, cambios } = aplicarDelta(local, delta, this.ahora())
    const escrito = await this.guardar(() => this.opciones.almacen.guardarCambios(cambios, estado))
    if (escrito === false) {
      // Another tab stored a newer version first: take it from storage instead.
      await this.recargarDesdeAlmacen(delta.version)
      return 'delta'
    }
    this.instalarSiMasNuevo(estado, escrito)
    return 'delta'
  }

  private async tomarSnapshot(): Promise<ResultadoSync> {
    const snapshot = validarSnapshot(await this.opciones.servidor.snapshot())
    if (this.cerrado) return 'snapshot'
    const estado = estadoDesdeSnapshot(snapshot, this.ahora())
    const escrito = await this.guardar(async () => { await this.opciones.almacen.guardarCompleto(estado); return true })
    // A snapshot always replaces: it also covers a server that went back to an older version.
    if (!this.cerrado) {
      this.instalar(estado)
      if (escrito) this.opciones.canal?.publicar(estado.version)
    }
    return 'snapshot'
  }

  /** `true` written, `false` storage was newer, `null` storage failed (persistence turned off). */
  private async guardar(escribir: () => Promise<boolean>): Promise<boolean | null> {
    if (!this.persistir) return null
    try {
      return await escribir()
    } catch {
      this.persistir = false
      return null
    }
  }

  private instalarSiMasNuevo(estado: EstadoCatalogo, escrito: boolean | null): void {
    if (this.cerrado) return
    if (this.estadoActual && this.estadoActual.version > estado.version) return
    this.instalar(estado)
    if (escrito) this.opciones.canal?.publicar(estado.version)
  }

  private async recargarDesdeAlmacen(version: number): Promise<void> {
    if (this.cerrado || !this.persistir) return
    if (this.estadoActual && this.estadoActual.version >= version) return
    const guardado = await this.opciones.almacen.leer().catch(() => null)
    if (this.cerrado || !guardado) return
    if (this.estadoActual && this.estadoActual.version >= guardado.version) return
    this.ultimoExito = Math.max(this.ultimoExito, guardado.updatedAt)
    this.instalar(guardado)
  }

  private instalar(estado: EstadoCatalogo): void {
    this.estadoActual = estado
    this.avisar()
  }

  private avisar(): void {
    this.oyentes.forEach((oyente) => oyente())
  }
}

/** BroadcastChannel between tabs of the same browser; `null` where the API does not exist. */
export const crearCanalBroadcast = (nombre: string): CanalCatalogo | null => {
  if (typeof BroadcastChannel === 'undefined') return null
  const canal = new BroadcastChannel(nombre)
  return {
    publicar: (version) => canal.postMessage({ version }),
    alRecibir: (oyente) => {
      const alMensaje = (evento: MessageEvent) => {
        const version = Number((evento.data as { version?: unknown } | null)?.version)
        if (Number.isSafeInteger(version)) oyente(version)
      }
      canal.addEventListener('message', alMensaje)
      return () => { canal.removeEventListener('message', alMensaje); canal.close() }
    },
  }
}
