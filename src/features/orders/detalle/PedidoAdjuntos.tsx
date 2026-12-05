import { Camera, ChevronDown, CircleCheck, ClipboardCheck, Clock3, Download, FileText, FolderCheck, FolderOpen, Image, Inbox, Info, ListChecks, LoaderCircle, Paperclip, Plus, ReceiptText, Save, Send, TriangleAlert, Upload, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { Modal } from '../../../components/Modal'
import type { OrderView } from '../../../application/shared/models'
import { ADJUNTO_ACCEPT, ADJUNTO_MAX_MB, admiteTipoDocumento, esTipoDocumentoPedido, requiereTipoDocumentoPedido, requisitosRespaldoPedido, tieneProcesoCompra, tipoDocumentoUnificado, tiposDocumentoPedido, type AdjuntoPendiente, type PedidoAdjunto, type TipoDocumentoPedido } from '../../../domain/orders/pedidoAdjuntos'
import { pedidoAdjuntosRepository } from '../../../infrastructure/services'
import { useEsCelular } from '../../../mobile/useEsCelular'
import { CapturaAdjunto } from './CapturaAdjunto'
import { cerrarConMovimiento, retirarFilaAdjunto, trasladarFichaAdjunto } from './movimientoAdjuntos'
import { prepararAdjunto } from './prepararAdjunto'
import './pedido-adjuntos.css'

const numero = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 1 })
const tamano = (bytes: number) => bytes >= 1024 ** 2
  ? `${numero.format(bytes / 1024 ** 2)} MB`
  : `${numero.format(Math.max(1, bytes / 1024))} KB`
const cantidad = (n: number) => `${n} ${n === 1 ? 'archivo' : 'archivos'}`
const cantidadDocumentos = (n: number) => `${n} ${n === 1 ? 'documento' : 'documentos'}`
const identArchivo = (archivo: File) => JSON.stringify([archivo.name, archivo.lastModified, archivo.size])
type ArchivoPendiente = AdjuntoPendiente & { clave: string; bytesOriginales: number }
type Documento = {
  id: string
  tipo?: TipoDocumentoPedido
  referencia: string
}
type GrupoPendiente = Documento & { archivos: ArchivoPendiente[] }
type GrupoGuardado = Documento & { archivos: PedidoAdjunto[]; agrupado: boolean }
type Canal = OrderView['channel']
const canales: Record<Canal, string> = { mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }
const aspectoAzul = { tono: 'azul', Icono: FileText }
const aspectoPago = { tono: 'turquesa', Icono: ReceiptText }
const aspectosDocumento: Partial<Record<TipoDocumentoPedido, typeof aspectoAzul>> = {
  acta_entrega: { tono: 'menta', Icono: ClipboardCheck },
  solicitud_pago: { tono: 'lavanda', Icono: Send },
  factura: { tono: 'terracota', Icono: ReceiptText },
  voucher_pago: aspectoPago, foto_cheque: aspectoPago, comprobante_sigep: aspectoPago, comprobante_pago: aspectoPago,
}
const aspectoDocumento = (tipo?: TipoDocumentoPedido) => (tipo && aspectosDocumento[tipoDocumentoUnificado(tipo)]) || aspectoAzul
const gruposDocumento = [
  { nombre: 'Origen del pedido', tipos: ['orden_compra', 'contrato'] },
  { nombre: 'Entrega', tipos: ['acta_entrega'] },
  { nombre: 'Facturación', tipos: ['factura'] },
  { nombre: 'Solicitud de pago', tipos: ['solicitud_pago'] },
  { nombre: 'Pago', tipos: ['voucher_pago', 'foto_cheque', 'comprobante_sigep', 'comprobante_pago'] },
] as const
const ayudaDocumento: Partial<Record<TipoDocumentoPedido, string>> = {
  acta_entrega: 'Adjunta el acta firmada o la constancia de recepción de la entrega. Puedes incluir varios archivos.',
  factura: 'Carga manual. Más adelante se vinculará desde Facturación.',
  foto_cheque: 'Adjunta una foto legible del cheque.',
  solicitud_pago: 'Adjunta la carta y su recepción en el mismo documento.',
}

const nombreDocumento = (doc: Documento) => doc.referencia || (doc.tipo ? tiposDocumentoPedido[tipoDocumentoUnificado(doc.tipo)] : 'Respaldo')

function agruparGuardados(archivos: PedidoAdjunto[]): GrupoGuardado[] {
  const grupos = new Map<string, GrupoGuardado>()
  const solicitudes = new Map(archivos.flatMap((archivo) =>
    archivo.tipoDocumento === 'solicitud_pago' && archivo.documentoId ? [[archivo.documentoId, archivo] as const] : [],
  ))
  for (const archivo of archivos) {
    const solicitud = archivo.tipoDocumento === 'recepcion_solicitud' && archivo.solicitudId
      ? solicitudes.get(archivo.solicitudId)
      : undefined
    const principal = solicitud ?? archivo
    const id = principal.documentoId || principal.ruta
    const grupo = grupos.get(id)
    if (grupo) grupo.archivos.push(archivo)
    else grupos.set(id, {
      id, tipo: principal.tipoDocumento ?? undefined,
      referencia: principal.referencia || (principal.documentoId ? '' : principal.nombre),
      archivos: [archivo], agrupado: !!principal.documentoId,
    })
  }
  return [...grupos.values()]
}

function RequisitosRespaldo({ canal, archivos, titulo, expandido }: { canal: Canal; archivos: PedidoAdjunto[]; titulo: string | null; expandido?: boolean }) {
  const celular = useEsCelular()
  const requisitos = requisitosRespaldoPedido(canal, archivos, titulo)
  const completo = requisitos.every(({ listo }) => listo === true)
  return <details className="ped-adjunto-requisitos" open={expandido ?? !celular}>
    <summary><strong><ListChecks aria-hidden />Respaldo para Conciliador</strong><span className="ped-adjunto-estado" data-completo={completo}>{completo ? 'Completo' : 'Por completar'}</span><ChevronDown aria-hidden /></summary>
    <ul>{requisitos.map(({ etiqueta, listo }) => {
      const Estado = listo ? CircleCheck : Clock3
      return <li key={etiqueta}><Estado aria-hidden className={listo ? 'ped-adjunto-listo' : 'ped-adjunto-espera'} /><span>{etiqueta}<small>{listo === null ? 'Sin verificar' : listo ? 'Cargado' : 'Pendiente'}</small></span></li>
    })}</ul>
  </details>
}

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

function ArchivoAdjunto({ nombre, tipo, bytes, bytesOriginales, tipoDocumento, mostrarTipo }: {
  nombre: string; tipo: string | null; bytes: number | null; bytesOriginales?: number
  tipoDocumento?: TipoDocumentoPedido | null; mostrarTipo?: boolean
}) {
  const Icono = tipo?.startsWith('image/') ? Image : FileText
  const formato = tipo === 'application/pdf' ? 'PDF' : (tipo?.split('/')[1]?.toUpperCase() ?? 'Archivo')
  const clasificacion = tipoDocumento ? tiposDocumentoPedido[tipoDocumento] : mostrarTipo ? 'Sin clasificar' : ''
  return <>
    <span className="ped-adjunto-icono" data-formato={tipo === 'application/pdf' ? 'pdf' : tipo?.startsWith('image/') ? 'imagen' : undefined}><Icono aria-hidden /></span>
    <span className="ped-adjunto-archivo"><strong>{nombre}</strong><small>{clasificacion && `${clasificacion} · `}{formato}{bytes !== null && ` · ${tamano(bytes)}`}{bytesOriginales !== undefined && bytesOriginales !== bytes && ` · Antes ${tamano(bytesOriginales)}`}</small></span>
  </>
}

function AdjuntosGuardados({ consulta, mostrarTipo, onAnexar, canal, titulo = null }: {
  consulta: ReturnType<typeof useAdjuntos>; mostrarTipo: boolean; onAnexar?: (grupo: GrupoGuardado) => void
  canal?: Canal; titulo?: string | null
}) {
  const { archivos, error, recargar } = consulta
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
  const grupos = agruparGuardados(archivos)
  const porTipo = new Map<TipoDocumentoPedido | undefined, GrupoGuardado[]>()
  for (const grupo of grupos) {
    const tipo = grupo.tipo && tipoDocumentoUnificado(grupo.tipo)
    const registros = porTipo.get(tipo)
    if (registros) registros.push(grupo)
    else porTipo.set(tipo, [grupo])
  }
  const listaArchivos = (grupo: GrupoGuardado) => <ul className="ped-adjunto-lista">{grupo.archivos.map((archivo) => <li key={archivo.ruta}>
      <ArchivoAdjunto {...archivo} mostrarTipo={mostrarTipo} />
      <button type="button" className="secondary-button ped-adjunto-icono-boton" aria-label={`Descargar ${archivo.nombre}`} title={`Descargar ${archivo.nombre}`} disabled={!!descargando} onClick={() => void descargar(archivo)}><Download aria-hidden /></button>
  </li>)}</ul>
  const card = (grupo: GrupoGuardado) => <div className="ped-adjunto-doc-cabecera">
    <details><summary><span><strong>{nombreDocumento(grupo)}</strong><small>{cantidad(grupo.archivos.length)}</small></span></summary>{listaArchivos(grupo)}</details>
    {grupo.agrupado && grupo.tipo !== 'recepcion_solicitud' && onAnexar && (!canal || !grupo.tipo || admiteTipoDocumento(canal, grupo.tipo)) && <button className="secondary-button" type="button" onClick={() => onAnexar(grupo)} aria-label={`Añadir archivos a ${nombreDocumento(grupo)}`}><Plus aria-hidden /> Añadir</button>}
  </div>
  const listaDocumentos = (registros: GrupoGuardado[]) => <ul className="ped-adjunto-documentos">{registros.map((grupo) => <li key={grupo.id}>{card(grupo)}</li>)}</ul>
  const respaldoVisible = canal && requiereTipoDocumentoPedido(canal)
  return <>
    {titulo && <p className="ped-adjunto-nota">Proceso de compra · {titulo}</p>}
    <div className={respaldoVisible ? 'ped-adjunto-biblioteca' : undefined}>
      <div>
        {respaldoVisible && <h3>Archivos del pedido</h3>}
        {!archivos.length ? <p className="ped-adjunto-nota">Este pedido aún no tiene archivos adjuntos.</p>
          : !canal ? listaDocumentos(grupos) : <div className="ped-adjunto-categorias">{Array.from(porTipo, ([tipo, registros]) => {
            const { tono, Icono } = aspectoDocumento(tipo)
            return <section className="ped-adjunto-categoria" key={tipo ?? ''} data-tono={tono}>
              <header><span className="ped-adjunto-icono"><Icono aria-hidden /></span><h4>{tipo ? tiposDocumentoPedido[tipo] : 'Sin clasificar'}</h4><span className="ped-adjunto-contador">{cantidadDocumentos(registros.length)}</span></header>
              {listaDocumentos(registros)}
            </section>
          })}</div>}
        {descargando && <p className="ped-adjunto-nota" role="status">Descargando…</p>}
        {errorDescarga && <p className="ped-adjunto-error" role="alert">{errorDescarga}</p>}
      </div>
      {respaldoVisible && <RequisitosRespaldo canal={canal} archivos={archivos} titulo={titulo} />}
    </div>
  </>
}

export function ResumenDocumentosPedido({ pedidoId, canal, revision }: { pedidoId: string; canal: Canal; revision: number }) {
  const { archivos, error, recargar } = useAdjuntos(pedidoId, revision)
  const [tituloConsultado, setTituloConsultado] = useState<{ clave: string; titulo: string | null }>()
  const [intentoTitulo, setIntentoTitulo] = useState(0)
  const clave = `${pedidoId}:${revision}:${intentoTitulo}`
  const requiereTitulo = canal === 'institucional'

  useEffect(() => {
    if (!requiereTitulo) return
    let vigente = true
    void pedidoAdjuntosRepository.consultarTituloProceso(pedidoId).then(
      (titulo) => { if (vigente) setTituloConsultado({ clave, titulo }) },
      () => { if (vigente) setTituloConsultado({ clave, titulo: null }) },
    )
    return () => { vigente = false }
  }, [pedidoId, clave, requiereTitulo])

  if (error) return <div className="ped-adjunto-error" role="alert">No se pudieron consultar los adjuntos. <button type="button" className="secondary-button" onClick={recargar}>Reintentar</button></div>
  const titulo = requiereTitulo ? tituloConsultado?.clave === clave ? tituloConsultado.titulo : undefined : null
  if (!archivos || titulo === undefined) return <p className="ped-adjunto-nota" role="status">Consultando documentos del pedido…</p>
  const requisitos = requisitosRespaldoPedido(canal, archivos, titulo)
  const faltantes = requisitos.filter(({ listo }) => listo === false).length

  let estado = 'Respaldo opcional'
  if (faltantes) estado = `${faltantes} ${faltantes === 1 ? 'requisito pendiente' : 'requisitos pendientes'}`
  else if (requisitos.length) estado = requiereTitulo && titulo === null ? 'Título sin verificar' : 'Respaldo completo'

  return <div className="pedido-resumen-documentos">
    <p className="pedido-resumen-estado" role="status">{cantidad(archivos.length)} · {estado}</p>
    {requisitos.length > 0 && <RequisitosRespaldo canal={canal} archivos={archivos} titulo={titulo} expandido />}
    {requiereTitulo && titulo === null && <div className="ped-adjunto-error" role="alert">
      No se pudo consultar el título del proceso. <button type="button" className="secondary-button" onClick={() => setIntentoTitulo((value) => value + 1)}>Reintentar título</button>
    </div>}
  </div>
}

export function PedidoAdjuntosPanel({ pedidoId, revision, mostrarTipo, onAdjuntar }: { pedidoId: string; revision: number; mostrarTipo: boolean; onAdjuntar?: () => void }) {
  const consulta = useAdjuntos(pedidoId, revision)
  return <section className="ped-adjunto-panel" aria-label="Documentos de respaldo">
    <div className="ped-adjunto-cabecera">
      <h3>Documentos de respaldo</h3>
      {onAdjuntar && <button type="button" className="primary-button ped-adjunto-primario" onClick={onAdjuntar}><Paperclip aria-hidden /> Adjuntar documentos</button>}
    </div>
    <AdjuntosGuardados consulta={consulta} mostrarTipo={mostrarTipo} />
  </section>
}

const nuevoGrupo = (): GrupoPendiente => ({ id: crypto.randomUUID(), referencia: '', archivos: [] })

export function PedidoAdjuntosDialog({ pedido, readOnly, onClose, onGuardados }: {
  pedido: Pick<OrderView, 'id' | 'number' | 'customerName' | 'channel'>
  readOnly: boolean
  onClose: () => void
  onGuardados: (cantidad: number) => void
}) {
  const celular = useEsCelular()
  const selector = useRef<HTMLInputElement>(null)
  const camaraNativa = useRef<HTMLInputElement>(null)
  const campoTipo = useRef<HTMLSelectElement>(null)
  const tabCargados = useRef<HTMLButtonElement>(null)
  const pestanas = useRef<HTMLDivElement>(null)
  const indicador = useRef<HTMLSpanElement>(null)
  const cabeceraIcono = useRef<HTMLSpanElement>(null)
  const capa = useRef<HTMLDivElement>(null)
  const origenCarga = useRef<HTMLSpanElement>(null)
  const traslado = useRef<{ origen: DOMRect; ids: string[] }>(null)
  const cerrando = useRef(false)
  const enCurso = useRef(false)
  const id = useId()
  const [pestana, setPestana] = useState<'adjuntar' | 'cargados'>(readOnly ? 'cargados' : 'adjuntar')
  const [progreso, setProgreso] = useState<'preparando' | 'guardando' | null>(null)
  const [procesados, setProcesados] = useState(0)
  const [arrastrando, setArrastrando] = useState(false)
  const [grupo, setGrupo] = useState(() => nuevoGrupo())
  const [cola, setCola] = useState<GrupoPendiente[]>([])
  const [fallas, setFallas] = useState<string[]>([])
  const [ultimoGuardado, setUltimoGuardado] = useState<{ archivos: number; parcial: boolean }>()
  const [revision, setRevision] = useState(0)
  const [camara, setCamara] = useState(false)
  const [tituloGuardado, setTituloGuardado] = useState<string>()
  const [tituloEditado, setTituloEditado] = useState<string>()
  const [errorTitulo, setErrorTitulo] = useState(false)
  const [intentosTitulo, setIntentosTitulo] = useState(0)
  const consulta = useAdjuntos(pedido.id, revision)
  const ocupado = progreso !== null
  const requiereTipo = requiereTipoDocumentoPedido(pedido.channel)
  const tieneProceso = tieneProcesoCompra(pedido.channel)
  const institucional = pedido.channel === 'institucional'
  const titulo = (tituloEditado ?? tituloGuardado ?? '').trim()
  const cambioTitulo = tituloGuardado !== undefined && titulo !== tituloGuardado
  const guardados = agruparGuardados(consulta.archivos ?? [])
  const tipoVisible = grupo.tipo && tipoDocumentoUnificado(grupo.tipo)
  const ampliando = guardados.some((doc) => doc.id === grupo.id)
  const esperaTipo = requiereTipo && !grupo.tipo
  const esperaTitulo = grupo.tipo === 'solicitud_pago' && institucional && !titulo
  const puedeAdjuntar = !ocupado && !esperaTipo && !esperaTitulo
  const gruposPendientes = grupo.archivos.length ? [...cola, grupo] : cola
  const tituloRequerido = institucional && !titulo && (cambioTitulo || gruposPendientes.some((doc) => doc.tipo === 'solicitud_pago'))
  const puedeGuardar = !ocupado && !tituloRequerido && (gruposPendientes.length > 0 || cambioTitulo)

  useLayoutEffect(() => {
    const barra = pestanas.current
    const linea = indicador.current
    const actual = barra?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!barra || !linea || !actual) return
    const ajustar = () => {
      linea.style.width = `${Math.max(0, actual.offsetWidth - 12)}px`
      linea.style.transform = `translateX(${actual.offsetLeft + 6}px)`
    }
    ajustar()
    if (typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(ajustar)
    barra.querySelectorAll('button').forEach((boton) => observador.observe(boton))
    return () => observador.disconnect()
  }, [pestana, readOnly])

  useLayoutEffect(() => {
    const movimiento = traslado.current
    traslado.current = null
    const ventana = capa.current?.parentElement
    if (!movimiento || !ventana || !capa.current) return
    movimiento.ids.slice(0, 2).forEach((idArchivo, indice) => {
      const destino = ventana.querySelector<HTMLElement>(`[data-ficha="${idArchivo}"] > .ped-adjunto-icono`)
      if (destino && capa.current) trasladarFichaAdjunto(movimiento.origen, destino, capa.current, indice * 65)
    })
  }, [grupo.archivos, cola])

  useEffect(() => {
    if (!tieneProceso) return
    let vigente = true
    void pedidoAdjuntosRepository.consultarTituloProceso(pedido.id).then(
      (valor) => { if (vigente) { setTituloGuardado(valor); setErrorTitulo(false) } },
      () => { if (vigente) setErrorTitulo(true) },
    )
    return () => { vigente = false }
  }, [pedido.id, tieneProceso, intentosTitulo])

  const agregar = async (archivos: File[]) => {
    if (readOnly || enCurso.current || !archivos.length) return
    if (esperaTipo) {
      setFallas(['Selecciona el tipo de documento antes de agregar archivos.'])
      campoTipo.current?.focus()
      return
    }
    if (!puedeAdjuntar) return
    enCurso.current = true
    setProgreso('preparando')
    setFallas([])
    const existentes = new Set(grupo.archivos.map(({ clave }) => clave))
    const nuevos: ArchivoPendiente[] = []
    const errores: string[] = []
    try {
      for (const archivo of archivos) {
        const clave = identArchivo(archivo)
        if (existentes.has(clave)) continue
        const resultado = await prepararAdjunto(archivo)
        if ('error' in resultado) {
          errores.push(`${archivo.name} · ${resultado.error}`)
          continue
        }
        existentes.add(clave)
        nuevos.push({ ...resultado, id: crypto.randomUUID(), clave, bytesOriginales: archivo.size })
      }
      if (nuevos.length && origenCarga.current) {
        traslado.current = { origen: origenCarga.current.getBoundingClientRect(), ids: nuevos.map(({ id }) => id) }
      }
      setGrupo((actual) => ({ ...actual, archivos: [...actual.archivos, ...nuevos] }))
      setFallas(errores)
    } finally {
      enCurso.current = false
      setProgreso(null)
    }
  }

  const editar = (nuevo: GrupoPendiente, mover = false) => {
    const primero = grupo.archivos[0]
    if (primero) {
      const ficha = mover && capa.current?.parentElement?.querySelector(`[data-ficha="${primero.id}"] > .ped-adjunto-icono`)
      if (ficha) traslado.current = { origen: ficha.getBoundingClientRect(), ids: [primero.id] }
      setCola((actual) => [...actual, grupo])
    }
    setFallas([])
    setGrupo(nuevo)
    setPestana('adjuntar')
  }

  const guardar = async () => {
    if (readOnly || enCurso.current || !puedeGuardar) return
    enCurso.current = true
    setProgreso('guardando')
    setProcesados(0)
    setFallas([])
    setUltimoGuardado(undefined)
    const fallidos: GrupoPendiente[] = []
    const errores: string[] = []
    let total = 0
    try {
      if (cambioTitulo) {
        const valor = await pedidoAdjuntosRepository.guardarTituloProceso(pedido.id, titulo)
        setTituloGuardado(valor)
        setTituloEditado(undefined)
      }
      for (const documento of gruposPendientes) {
        const archivos: ArchivoPendiente[] = []
        for (const pendiente of documento.archivos) {
          try {
            await pedidoAdjuntosRepository.subir(pedido.id, {
              ...pendiente, tipoDocumento: documento.tipo, documentoId: documento.id,
              referencia: documento.referencia.trim(),
            })
            total++
          } catch {
            archivos.push(pendiente)
            errores.push(`${pendiente.archivo.name} · No se pudo guardar. Vuelve a intentarlo.`)
          } finally {
            setProcesados((n) => n + 1)
          }
        }
        if (archivos.length) fallidos.push({ ...documento, archivos })
      }
      setCola(fallidos)
      setGrupo(nuevoGrupo())
      setFallas(errores)
      if (total) {
        setUltimoGuardado({ archivos: total, parcial: fallidos.length > 0 })
        setRevision((valor) => valor + 1)
        onGuardados(total)
      }
      if (!fallidos.length) {
        setPestana('cargados')
        requestAnimationFrame(() => tabCargados.current?.focus({ preventScroll: true }))
      }
    } catch {
      setFallas(['No se pudo guardar el título del proceso de compra. Vuelve a intentarlo.'])
    } finally {
      enCurso.current = false
      setProgreso(null)
    }
  }

  const soltar = (evento: DragEvent<HTMLDivElement>) => {
    evento.preventDefault()
    setArrastrando(false)
    void agregar(Array.from(evento.dataTransfer.files))
  }
  const cerrar = () => {
    if (enCurso.current || cerrando.current) return
    cerrando.current = true
    cerrarConMovimiento(cabeceraIcono.current?.closest<HTMLElement>('.ped-adjunto-bandeja') ?? null, onClose)
  }
  const quitar = (evento: MouseEvent<HTMLButtonElement>, idArchivo: string, enCola = false) => {
    retirarFilaAdjunto(evento.currentTarget.closest('li'), capa.current)
    if (enCola) setCola((actual) => actual.filter((doc) => doc.archivos[0].id !== idArchivo))
    else setGrupo((actual) => ({ ...actual, archivos: actual.archivos.filter((item) => item.id !== idArchivo) }))
  }
  const opciones = gruposDocumento.map(({ nombre, tipos }) => ({ nombre, tipos: tipos.filter((tipo) => admiteTipoDocumento(pedido.channel, tipo)) }))
  const archivosPendientes = gruposPendientes.reduce((total, doc) => total + doc.archivos.length, 0)
  const estado = progreso === 'preparando' ? 'Preparando archivos…'
    : progreso === 'guardando' ? archivosPendientes ? `Guardando ${cantidad(archivosPendientes)}…` : 'Guardando el título…'
    : archivosPendientes ? `${cantidad(archivosPendientes)} por guardar` : cambioTitulo ? 'Título por guardar' : 'Selecciona los archivos del pedido'
  const IconoEstado = ocupado ? LoaderCircle : archivosPendientes ? Inbox : Info

  return <Modal title="Documentos del pedido" subtitle={<>
    <span ref={cabeceraIcono} className="ped-adjunto-cabecera-icono"><FolderOpen aria-hidden /></span>
    <span>{pedido.number} · {pedido.customerName}</span>
    <span className="ped-adjunto-canal">{canales[pedido.channel]}</span>
  </>} className="commercial-modal ped-adjunto-modal ped-adjunto-bandeja" onClose={cerrar} escapeToClose={!ocupado && !camara}>
    {!readOnly && <div ref={pestanas} className="ped-adjunto-tabs" role="tablist" aria-label="Documentos del pedido" onKeyDown={(evento) => {
      if (ocupado || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(evento.key)) return
      evento.preventDefault()
      const siguiente = evento.key === 'Home' ? 'adjuntar' : evento.key === 'End' ? 'cargados' : pestana === 'cargados' ? 'adjuntar' : 'cargados'
      setPestana(siguiente)
      document.getElementById(`${id}-tab-${siguiente}`)?.focus()
    }}>
      <button type="button" role="tab" id={`${id}-tab-adjuntar`} aria-controls={`${id}-adjuntar`} aria-selected={pestana === 'adjuntar'} disabled={ocupado} onClick={() => setPestana('adjuntar')}><Paperclip aria-hidden /><span>Adjuntar Documentos</span></button>
      <button type="button" role="tab" ref={tabCargados} id={`${id}-tab-cargados`} aria-controls={`${id}-cargados`} aria-selected={pestana === 'cargados'} disabled={ocupado} onClick={() => setPestana('cargados')}><FolderCheck aria-hidden /><span>Documentos cargados</span>{consulta.archivos && <span className="ped-adjunto-contador" aria-hidden>{guardados.length}</span>}</button>
      <span ref={indicador} className="ped-adjunto-indicador" aria-hidden />
    </div>}
    {pestana === 'adjuntar' && !readOnly && <div className="modal-body ped-adjunto-estacion" role="tabpanel" id={`${id}-adjuntar`} aria-labelledby={`${id}-tab-adjuntar`}>
      <div className="ped-adjunto-formulario">
        {tieneProceso && <div className="ped-adjunto-tipo">
          <label htmlFor={`${id}-proceso`}>Título del proceso de compra <small>{institucional ? '(obligatorio)' : '(opcional)'}</small></label>
          <input id={`${id}-proceso`} maxLength={160} disabled={ocupado || tituloGuardado === undefined} required={institucional} value={tituloEditado ?? tituloGuardado ?? ''} onChange={(evento) => setTituloEditado(evento.currentTarget.value)} />
          {tituloRequerido && <p className="ped-adjunto-error" role="alert">Ingresa el título del proceso de compra.</p>}
          {errorTitulo && <div role="alert">No se pudo consultar el proceso de compra. <button type="button" className="secondary-button" onClick={() => setIntentosTitulo((n) => n + 1)}>Reintentar</button></div>}
        </div>}
        <div className="ped-adjunto-campos">
          {requiereTipo && <div className="ped-adjunto-tipo">
            <label htmlFor={`${id}-tipo`}>Tipo de documento</label>
            <select id={`${id}-tipo`} ref={campoTipo} value={tipoVisible ?? ''} required disabled={ocupado || !!grupo.archivos.length || ampliando} onChange={(evento) => {
              const tipo = evento.currentTarget.value
              setGrupo((actual) => ({ ...actual, tipo: esTipoDocumentoPedido(tipo) ? tipo : undefined }))
              setFallas([])
            }}>
              <option value="" disabled>Seleccionar tipo de documento</option>
              {opciones.filter(({ tipos }) => tipos.length).map(({ nombre, tipos }) => <optgroup key={nombre} label={nombre}>
                {tipos.map((tipo) => <option key={tipo} value={tipo}>{tiposDocumentoPedido[tipo]}</option>)}
              </optgroup>)}
            </select>
          </div>}
          <div className="ped-adjunto-tipo">
            <label htmlFor={`${id}-referencia`}>Nombre o referencia <small>(opcional)</small></label>
            <input id={`${id}-referencia`} maxLength={100} disabled={ocupado || ampliando} value={grupo.referencia} onChange={(evento) => {
              const referencia = evento.currentTarget.value
              setGrupo((actual) => ({ ...actual, referencia }))
            }} />
          </div>
        </div>
        <p key={tipoVisible} className="ped-adjunto-nota ped-adjunto-ayuda-tipo">{esperaTitulo ? 'Ingresa el título del proceso de compra para adjuntar la solicitud.'
          : (tipoVisible && ayudaDocumento[tipoVisible]) || 'Elige las fotos o el PDF que pertenezcan al mismo documento.'}</p>
        <input hidden type="file" ref={selector} accept={ADJUNTO_ACCEPT} multiple aria-label="Archivos de respaldo" onChange={(evento) => {
          void agregar(Array.from(evento.currentTarget.files ?? []))
          evento.currentTarget.value = ''
        }} />
        {celular && <input hidden type="file" ref={camaraNativa} accept="image/*" capture="environment" aria-label="Cámara del teléfono" onChange={(evento) => {
          void agregar(Array.from(evento.currentTarget.files ?? []))
          evento.currentTarget.value = ''
        }} />}
        <div className={`ped-adjunto-zona${arrastrando ? ' activa' : ''}${celular ? ' ped-adjunto-zona-movil' : ''}`} onDragOver={(evento) => {
          evento.preventDefault()
          evento.dataTransfer.dropEffect = puedeAdjuntar ? 'copy' : 'none'
          if (puedeAdjuntar) setArrastrando(true)
        }} onDragLeave={(evento) => {
          if (!(evento.relatedTarget instanceof Node) || !evento.currentTarget.contains(evento.relatedTarget)) setArrastrando(false)
        }} onDrop={soltar}>
          <div className="ped-adjunto-zona-intro">
            <div className="ped-adjunto-zona-grafico" aria-hidden><span><Image /></span><span><FileText /></span><span ref={origenCarga}><Upload /></span></div>
            <div><strong>{celular ? 'Adjunta fotos o PDF' : arrastrando ? 'Suelta tus archivos aquí' : 'Arrastra tus archivos aquí'}</strong>
              <small>{celular ? `Hasta ${ADJUNTO_MAX_MB} MB por archivo guardado` : `PDF, imágenes o fotos · Hasta ${ADJUNTO_MAX_MB} MB por archivo guardado`}</small></div>
          </div>
          {celular && <button type="button" className="secondary-button ped-adjunto-camara-abrir" disabled={!puedeAdjuntar} onClick={() => setCamara(true)}><Camera aria-hidden />Tomar foto</button>}
          <button type="button" className="secondary-button ped-adjunto-elegir" disabled={!puedeAdjuntar} onClick={() => selector.current?.click()}><FolderOpen aria-hidden />{celular ? 'Elegir archivos' : 'Seleccionar archivos'}</button>
        </div>
        {!!fallas.length && <div className="ped-adjunto-fallas" role="alert"><TriangleAlert aria-hidden /><ul className="ped-adjunto-error">{fallas.map((falla, indice) => <li key={indice}>{falla}</li>)}</ul></div>}
      </div>
      <section className="ped-adjunto-bandeja-cola" aria-labelledby={`${id}-por-guardar`}>
        <div className="ped-adjunto-cola-cabecera">
          <span className="ped-adjunto-icono"><Inbox aria-hidden /></span>
          <h3 id={`${id}-por-guardar`}>Por guardar</h3>
          <span className="ped-adjunto-contador">{cantidadDocumentos(gruposPendientes.length)}</span>
        </div>
        {!archivosPendientes && <div className="ped-adjunto-cola-vacia"><FileText aria-hidden /><strong>La bandeja está vacía</strong><p>Los archivos que agregues aparecerán aquí.</p></div>}
        {!!grupo.archivos.length && <section className="ped-adjunto-cola" aria-label="Archivos de este documento">
          <div className="ped-adjunto-cola-subtitulo"><h4>Documento en edición</h4><small>{cantidad(grupo.archivos.length)}</small></div>
          <ul className="ped-adjunto-lista">{grupo.archivos.map(({ id, archivo, tipo, bytesOriginales }) => <li key={id} data-ficha={id}>
            <ArchivoAdjunto nombre={archivo.name} tipo={tipo} bytes={archivo.size} bytesOriginales={bytesOriginales} tipoDocumento={tipoVisible} />
            <button type="button" className="secondary-button ped-adjunto-icono-boton" aria-label={`Quitar ${archivo.name}`} title="Quitar archivo" disabled={ocupado} onClick={(evento) => quitar(evento, id)}><X aria-hidden /></button>
          </li>)}</ul>
        </section>}
        {!!cola.length && <section aria-label="Documentos por guardar" className="ped-adjunto-cola">
          <div className="ped-adjunto-cola-subtitulo"><h4>En cola</h4><small>{cantidadDocumentos(cola.length)}</small></div>
          <ul className="ped-adjunto-lista">{cola.map((doc) => {
            const { Icono, tono } = aspectoDocumento(doc.tipo)
            const idArchivo = doc.archivos[0].id
            return <li key={idArchivo} data-ficha={idArchivo} data-tono={tono}>
              <span className="ped-adjunto-icono"><Icono aria-hidden /></span>
              <span className="ped-adjunto-archivo"><strong>{nombreDocumento(doc)}</strong><small>{cantidad(doc.archivos.length)}</small></span>
              <button type="button" className="secondary-button ped-adjunto-icono-boton" aria-label={`Quitar documento ${nombreDocumento(doc)}`} title="Quitar documento" disabled={ocupado} onClick={(evento) => quitar(evento, idArchivo, true)}><X aria-hidden /></button>
            </li>
          })}</ul>
        </section>}
      </section>
    </div>}
    {pestana === 'cargados' && <div className="modal-body ped-adjunto-cargados" role={readOnly ? undefined : 'tabpanel'} id={`${id}-cargados`} aria-labelledby={readOnly ? undefined : `${id}-tab-cargados`}>
      {ultimoGuardado && <div className="ped-adjunto-aviso" data-parcial={ultimoGuardado.parcial} role="status">
        <span>{ultimoGuardado.parcial ? <TriangleAlert aria-hidden /> : <CircleCheck aria-hidden />}</span>
        <div><strong>{ultimoGuardado.parcial ? 'Carga parcial' : 'Carga guardada'}</strong>
          <p>{ultimoGuardado.archivos === 1 ? 'Se guardó 1 archivo.' : `Se guardaron ${cantidad(ultimoGuardado.archivos)}.`}{ultimoGuardado.parcial && ' Los archivos pendientes siguen en la bandeja.'}</p></div>
      </div>}
      <AdjuntosGuardados consulta={consulta} mostrarTipo={requiereTipo} canal={pedido.channel} titulo={tituloGuardado}
        onAnexar={readOnly || ocupado ? undefined : (doc) => editar({ ...doc, archivos: [] })} />
    </div>}
    {pestana === 'adjuntar' && !readOnly && <footer className="modal-actions ped-adjunto-pie" data-ocupado={ocupado}>
      {progreso === 'guardando' && <progress className="ped-adjunto-avance" aria-label="Archivos procesados" max={archivosPendientes || 1} value={archivosPendientes ? procesados : undefined} />}
      <div className="ped-adjunto-pie-estado" role="status"><IconoEstado aria-hidden />{estado}</div>
      {!celular && <button type="button" className="secondary-button" disabled={ocupado} onClick={cerrar}>Cerrar</button>}
      <button type="button" className="secondary-button ped-adjunto-otro" disabled={ocupado || !grupo.archivos.length} onClick={() => { editar(nuevoGrupo(), true); requestAnimationFrame(() => campoTipo.current?.focus({ preventScroll: true })) }}><Plus aria-hidden />Añadir otro documento</button>
      <button type="button" className="primary-button ped-adjunto-primario" disabled={!puedeGuardar} onClick={() => void guardar()}>{progreso === 'guardando' ? <><LoaderCircle aria-hidden />Guardando…</> : <><Save aria-hidden />Guardar todo</>}</button>
    </footer>}
    <div ref={capa} className="ped-adjunto-capa" aria-hidden inert />
    {camara && <CapturaAdjunto titulo={nombreDocumento(grupo)} onClose={() => setCamara(false)}
      onFotos={(fotos) => { setCamara(false); void agregar(fotos) }}
      onCamaraNativa={() => { setCamara(false); camaraNativa.current?.click() }} />}
  </Modal>
}
