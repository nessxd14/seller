import { Download, FileText, Image, Paperclip, UploadCloud, X } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { Modal } from '../../../components/Modal'
import type { OrderView } from '../../../application/shared/models'
import { ADJUNTO_ACCEPT, ADJUNTO_MAX_MB, validarAdjunto, type AdjuntoPendiente, type PedidoAdjunto } from '../../../domain/orders/pedidoAdjuntos'
import { pedidoAdjuntosRepository } from '../../../infrastructure/services'
import './pedido-adjuntos.css'

const numero = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 1 })
const tamano = (bytes: number | null) => bytes === null ? '' : bytes >= 1024 ** 2
  ? ` · ${numero.format(bytes / 1024 ** 2)} MB`
  : ` · ${numero.format(Math.max(1, bytes / 1024))} KB`
const cantidad = (n: number) => `${n} ${n === 1 ? 'archivo' : 'archivos'}`
const identArchivo = (archivo: File) => JSON.stringify([archivo.name, archivo.lastModified, archivo.size])

function useAdjuntos(pedidoId: string, revision: number) {
  const [reintento, setReintento] = useState(0)
  const [resultado, setResultado] = useState<{ clave: string; archivos: PedidoAdjunto[]; error?: true }>()
  const clave = `${pedidoId}:${revision}:${reintento}`
  useEffect(() => {
    let vigente = true
    void pedidoAdjuntosRepository.listar(pedidoId).then(
      (archivos) => { if (vigente) setResultado({ clave, archivos }) },
      () => { if (vigente) setResultado({ clave, archivos: [], error: true }) },
    )
    return () => { vigente = false }
  }, [pedidoId, clave])
  const actual = resultado?.clave === clave ? resultado : undefined
  return { archivos: actual?.archivos, error: actual?.error, recargar: () => setReintento((valor) => valor + 1) }
}

function ArchivoAdjunto({ nombre, tipo, bytes }: { nombre: string; tipo: string | null; bytes: number | null }) {
  const Icono = tipo?.startsWith('image/') ? Image : FileText
  const formato = tipo === 'application/pdf' ? 'PDF' : (tipo?.split('/')[1]?.toUpperCase() ?? 'Archivo')
  return <>
    <span className="ped-adjunto-icono"><Icono aria-hidden /></span>
    <span className="ped-adjunto-archivo"><strong>{nombre}</strong><small>{formato}{tamano(bytes)}</small></span>
  </>
}

function AdjuntosGuardados({ pedidoId, revision, mostrarVacio }: { pedidoId: string; revision: number; mostrarVacio?: boolean }) {
  const { archivos, error, recargar } = useAdjuntos(pedidoId, revision)
  const [descargando, setDescargando] = useState<string>()
  const [errorDescarga, setErrorDescarga] = useState('')

  const descargar = async (archivo: PedidoAdjunto) => {
    setDescargando(archivo.ruta)
    setErrorDescarga('')
    try {
      const blob = await pedidoAdjuntosRepository.descargar(archivo.ruta)
      const url = URL.createObjectURL(blob)
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = archivo.nombre
      document.body.append(enlace)
      enlace.click()
      enlace.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setErrorDescarga(`No se pudo descargar ${archivo.nombre}. Vuelve a intentarlo.`)
    } finally {
      setDescargando(undefined)
    }
  }

  if (error) return <div className="ped-adjunto-error" role="alert">No se pudieron consultar los adjuntos. <button type="button" className="secondary-button" onClick={recargar}>Reintentar</button></div>
  if (!archivos) return <p className="ped-adjunto-nota" role="status">Consultando adjuntos…</p>
  if (!archivos.length) return mostrarVacio ? <p className="ped-adjunto-nota">Este pedido aún no tiene archivos adjuntos.</p> : null
  return <>
    <p className="ped-adjunto-nota">Guardados en este pedido · {cantidad(archivos.length)}</p>
    <ul className="ped-adjunto-lista">{archivos.map((archivo) => <li key={archivo.ruta}>
      <ArchivoAdjunto {...archivo} />
      <button type="button" className="secondary-button ped-adjunto-icono-boton" aria-label={`Descargar ${archivo.nombre}`} title={`Descargar ${archivo.nombre}`} disabled={!!descargando} onClick={() => void descargar(archivo)}><Download aria-hidden /></button>
    </li>)}</ul>
    {descargando && <p className="ped-adjunto-nota" role="status">Descargando…</p>}
    {errorDescarga && <p className="ped-adjunto-error" role="alert">{errorDescarga}</p>}
  </>
}

export function PedidoAdjuntosPanel({ pedidoId, revision, onAdjuntar }: { pedidoId: string; revision: number; onAdjuntar?: () => void }) {
  return <section className="ped-adjunto-panel" aria-label="Documentos de respaldo">
    <div className="ped-adjunto-cabecera">
      <h3>Documentos de respaldo</h3>
      {onAdjuntar && <button type="button" className="primary-button ped-adjunto-primario" onClick={onAdjuntar}><Paperclip aria-hidden /> Adjuntar documentos</button>}
    </div>
    <AdjuntosGuardados pedidoId={pedidoId} revision={revision} mostrarVacio />
  </section>
}

export function PedidoAdjuntosDialog({ pedido, readOnly, onClose, onGuardados }: {
  pedido: Pick<OrderView, 'id' | 'number' | 'customerName'>
  readOnly: boolean
  onClose: () => void
  onGuardados: (cantidad: number) => void
}) {
  const selector = useRef<HTMLInputElement>(null)
  const enviando = useRef(false)
  const [ocupado, setOcupado] = useState(false)
  const [arrastrando, setArrastrando] = useState(false)
  const [pendientes, setPendientes] = useState<AdjuntoPendiente[]>([])
  const [fallas, setFallas] = useState<string[]>([])
  const [revision, setRevision] = useState(0)

  const agregar = (archivos: Iterable<File>) => {
    if (readOnly || enviando.current) return
    const existentes = new Set(pendientes.map(({ archivo }) => identArchivo(archivo)))
    const nuevos: AdjuntoPendiente[] = []
    const errores: string[] = []
    for (const archivo of archivos) {
      const validacion = validarAdjunto(archivo)
      if ('error' in validacion) {
        errores.push(`${archivo.name} · ${validacion.error}`)
        continue
      }
      const clave = identArchivo(archivo)
      if (existentes.has(clave)) continue
      existentes.add(clave)
      nuevos.push({ id: crypto.randomUUID(), archivo, tipo: validacion.tipo })
    }
    setPendientes((actuales) => [...actuales, ...nuevos])
    setFallas(errores)
  }

  const soltar = (evento: DragEvent<HTMLDivElement>) => {
    evento.preventDefault()
    setArrastrando(false)
    agregar(evento.dataTransfer.files)
  }

  const guardar = async () => {
    if (readOnly || enviando.current || !pendientes.length) return
    enviando.current = true
    setOcupado(true)
    setFallas([])
    const fallidos: AdjuntoPendiente[] = []
    for (const pendiente of pendientes) {
      try {
        await pedidoAdjuntosRepository.subir(pedido.id, pendiente)
      } catch {
        fallidos.push(pendiente)
      }
    }
    const guardados = pendientes.length - fallidos.length
    setPendientes(fallidos)
    enviando.current = false
    setOcupado(false)
    if (guardados) onGuardados(guardados)
    if (fallidos.length) {
      setFallas(fallidos.map(({ archivo }) => `${archivo.name} · No se pudo guardar. Vuelve a intentarlo.`))
      setRevision((valor) => valor + 1)
    } else {
      onClose()
    }
  }

  const cerrar = () => { if (!enviando.current) onClose() }

  return <Modal title={readOnly ? 'Documentos de respaldo' : 'Adjuntar documentos'} subtitle={`Pedido ${pedido.number} · ${pedido.customerName}`} className="commercial-modal ped-adjunto-modal" onClose={cerrar} escapeToClose={!ocupado}>
    <div className="modal-body">
      {!readOnly && <>
        <input hidden type="file" ref={selector} accept={ADJUNTO_ACCEPT} multiple aria-label="Archivos de respaldo" onChange={(evento) => {
          agregar(evento.currentTarget.files ?? [])
          evento.currentTarget.value = ''
        }} />
        <div className={`ped-adjunto-zona${arrastrando ? ' activa' : ''}`} onDragOver={(evento) => {
          evento.preventDefault()
          evento.dataTransfer.dropEffect = ocupado ? 'none' : 'copy'
          if (!ocupado) setArrastrando(true)
        }} onDragLeave={(evento) => {
          if (!(evento.relatedTarget instanceof Node) || !evento.currentTarget.contains(evento.relatedTarget)) setArrastrando(false)
        }} onDrop={soltar}>
          <UploadCloud aria-hidden />
          <div><strong>Arrastra tus archivos aquí</strong><small>PDF, imágenes o fotos · Hasta {ADJUNTO_MAX_MB} MB por archivo</small></div>
          <button type="button" className="secondary-button" disabled={ocupado} onClick={() => selector.current?.click()}>Seleccionar archivos</button>
        </div>
      </>}
      {fallas.length > 0 && <ul className="ped-adjunto-error" role="alert">{fallas.map((falla, indice) => <li key={indice}>{falla}</li>)}</ul>}
      {pendientes.length > 0 && <section className="ped-adjunto-pendientes" aria-label="Archivos por guardar">
        <h3>Por guardar · {cantidad(pendientes.length)}</h3>
        <ul className="ped-adjunto-lista">{pendientes.map(({ id, archivo, tipo }) => <li key={id}>
          <ArchivoAdjunto nombre={archivo.name} tipo={tipo} bytes={archivo.size} />
          <button type="button" className="secondary-button ped-adjunto-icono-boton" aria-label={`Quitar ${archivo.name}`} title={`Quitar ${archivo.name}`} disabled={ocupado} onClick={() => setPendientes((actuales) => actuales.filter((item) => item.id !== id))}><X aria-hidden /></button>
        </li>)}</ul>
      </section>}
      <AdjuntosGuardados pedidoId={pedido.id} revision={revision} mostrarVacio={readOnly} />
    </div>
    <footer className="modal-actions">
      <button type="button" className="secondary-button" onClick={cerrar} disabled={ocupado}>{readOnly ? 'Cerrar' : 'Cancelar'}</button>
      {!readOnly && <button type="button" className="primary-button ped-adjunto-primario" disabled={ocupado || !pendientes.length} onClick={() => void guardar()}>{ocupado ? 'Guardando…' : 'Guardar adjuntos'}</button>}
    </footer>
  </Modal>
}
