import { Camera, Download, FileText, Image, Paperclip, Plus, UploadCloud, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type DragEvent } from 'react'
import { Modal } from '../../../components/Modal'
import type { OrderView } from '../../../application/shared/models'
import { ADJUNTO_ACCEPT, ADJUNTO_MAX_MB, admiteTipoDocumento, esTipoDocumentoPedido, requiereTipoDocumentoPedido, tieneProcesoCompra, tiposDocumentoPedido, type AdjuntoPendiente, type EstadoRespaldo, type PedidoAdjunto, type RequisitoRespaldo, type TipoDocumentoPedido } from '../../../domain/orders/pedidoAdjuntos'
import { pedidoAdjuntosRepository } from '../../../infrastructure/services'
import { useEsCelular } from '../../../mobile/useEsCelular'
import { CapturaAdjunto } from './CapturaAdjunto'
import { prepararAdjunto } from './prepararAdjunto'
import './pedido-adjuntos.css'

const numero = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 1 })
const tamano = (bytes: number) => bytes >= 1024 ** 2
  ? `${numero.format(bytes / 1024 ** 2)} MB`
  : `${numero.format(Math.max(1, bytes / 1024))} KB`
const cantidad = (n: number) => `${n} ${n === 1 ? 'archivo' : 'archivos'}`
const identArchivo = (archivo: File) => JSON.stringify([archivo.name, archivo.lastModified, archivo.size])
type ArchivoPendiente = AdjuntoPendiente & { clave: string; bytesOriginales: number }
type Documento = {
  id: string
  tipo?: TipoDocumentoPedido
  referencia: string
  solicitudId?: string
}
type GrupoPendiente = Documento & { archivos: ArchivoPendiente[] }
type GrupoGuardado = Documento & { archivos: PedidoAdjunto[]; agrupado: boolean }
type Canal = OrderView['channel']
const gruposDocumento = [
  { nombre: 'Origen del pedido', tipos: ['orden_compra', 'contrato'] },
  { nombre: 'Entrega', tipos: ['acta_entrega', 'constancia_recepcion'] },
  { nombre: 'Facturación', tipos: ['factura'] },
  { nombre: 'Solicitud de pago', tipos: ['solicitud_pago', 'recepcion_solicitud'] },
  { nombre: 'Pago', tipos: ['voucher_pago', 'foto_cheque', 'comprobante_sigep', 'comprobante_pago'] },
] as const
const ayudaDocumento: Partial<Record<TipoDocumentoPedido, string>> = {
  acta_entrega: 'Adjunta el acta con las firmas correspondientes.',
  constancia_recepcion: 'Puedes añadir una foto de la recepción, si está disponible.',
  factura: 'Carga manual. Más adelante se vinculará desde Facturación.',
  foto_cheque: 'Adjunta una foto legible del cheque.',
  solicitud_pago: 'Adjunta la carta con la referencia del pago.',
  recepcion_solicitud: 'Selecciona la solicitud a la que pertenece esta constancia.',
}

const nombreDocumento = (doc: Documento) => doc.referencia || (doc.tipo ? tiposDocumentoPedido[doc.tipo] : 'Respaldo')

function agruparGuardados(archivos: PedidoAdjunto[]): GrupoGuardado[] {
  const grupos = new Map<string, GrupoGuardado>()
  for (const archivo of archivos) {
    const id = archivo.documentoId || archivo.ruta
    const grupo = grupos.get(id)
    if (grupo) grupo.archivos.push(archivo)
    else grupos.set(id, {
      id, tipo: archivo.tipoDocumento ?? undefined, referencia: archivo.referencia || (archivo.documentoId ? '' : archivo.nombre),
      solicitudId: archivo.solicitudId ?? undefined, archivos: [archivo], agrupado: !!archivo.documentoId,
    })
  }
  return [...grupos.values()]
}

const textoRequisito = (requisito: RequisitoRespaldo) => ({
  cargado: 'Cargado',
  falta: 'Pendiente',
  espera_pago: 'Llega con el pago',
  no_requerido: `No requerido · ${requisito.excepcionMotivo ?? ''}`,
  opcional_vacio: 'Opcional',
})[requisito.estado]

// Las reglas viven en el servidor (pedido_respaldo_estado): aquí solo se muestran.
function RequisitosRespaldo({ pedidoId, canal, revision }: { pedidoId: string; canal: Canal; revision: number }) {
  const clave = `${pedidoId}:${canal}:${revision}`
  const [resultado, setResultado] = useState<{ clave: string; estado?: EstadoRespaldo }>()
  useEffect(() => {
    let vigente = true
    void pedidoAdjuntosRepository.consultarEstadoRespaldo(pedidoId, canal).then(
      (estado) => { if (vigente) setResultado({ clave, estado }) },
      () => { if (vigente) setResultado({ clave }) },
    )
    return () => { vigente = false }
  }, [pedidoId, canal, clave])
  // Mientras se recarga tras un cambio se conserva lo último mostrado.
  const actual = resultado
  if (!actual) return <p className="ped-adjunto-nota" role="status">Consultando respaldo…</p>
  if (!actual.estado) return <p className="ped-adjunto-nota" role="alert">No se pudo consultar el estado del respaldo.</p>
  const { requisitos, resumen } = actual.estado
  return <details className="ped-adjunto-requisitos">
    <summary><strong>Respaldo para Conciliador</strong><span>{resumen.completo ? 'Completo' : 'Por completar'}{resumen.total > 0 && ` · ${resumen.cumplidos} de ${resumen.total}`}</span></summary>
    <ul>{requisitos.map((requisito) => <li key={requisito.requisito} className={requisito.estado === 'no_requerido' ? 'ped-requisito-no-requerido' : undefined}>
      <span>{requisito.etiqueta}{requisito.obligatorio && <em className="ped-requisito-obligatorio">Obligatorio</em>}</span>
      <small>{textoRequisito(requisito)}</small>
    </li>)}</ul>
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
    <span className="ped-adjunto-icono"><Icono aria-hidden /></span>
    <span className="ped-adjunto-archivo"><strong>{nombre}</strong><small>{clasificacion && `${clasificacion} · `}{formato}{bytes !== null && ` · ${tamano(bytes)}`}{bytesOriginales !== undefined && bytesOriginales !== bytes && ` · Antes ${tamano(bytesOriginales)}`}</small></span>
  </>
}

function AdjuntosGuardados({ consulta, mostrarTipo, onAnexar, onRecepcion, canal, titulo = '', pedidoId, revision = 0 }: {
  consulta: ReturnType<typeof useAdjuntos>; mostrarTipo: boolean; onAnexar?: (grupo: GrupoGuardado) => void
  onRecepcion?: (id: string) => void; canal?: Canal; titulo?: string; pedidoId?: string; revision?: number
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
  const principales = grupos.filter((doc) => !doc.solicitudId || !grupos.some((solicitud) => solicitud.id === doc.solicitudId && solicitud.tipo === 'solicitud_pago'))
  const listaArchivos = (grupo: GrupoGuardado) => <ul className="ped-adjunto-lista">{grupo.archivos.map((archivo) => <li key={archivo.ruta}>
      <ArchivoAdjunto {...archivo} mostrarTipo={mostrarTipo} />
      <button type="button" className="secondary-button ped-adjunto-icono-boton" aria-label={`Descargar ${archivo.nombre}`} title={`Descargar ${archivo.nombre}`} disabled={!!descargando} onClick={() => void descargar(archivo)}><Download aria-hidden /></button>
  </li>)}</ul>
  const card = (grupo: GrupoGuardado) => <div className="ped-adjunto-doc-cabecera">
    <details><summary><strong>{nombreDocumento(grupo)}</strong><small>{grupo.referencia && grupo.tipo && `${tiposDocumentoPedido[grupo.tipo]} · `}{cantidad(grupo.archivos.length)}</small></summary>{listaArchivos(grupo)}</details>
    {grupo.agrupado && onAnexar && (!canal || !grupo.tipo || admiteTipoDocumento(canal, grupo.tipo)) && <button className="secondary-button" type="button" onClick={() => onAnexar(grupo)} aria-label={`Añadir archivos a ${nombreDocumento(grupo)}`}><Plus aria-hidden /> Añadir</button>}
  </div>
  return <>
    {titulo && <p className="ped-adjunto-nota">Proceso de compra · {titulo}</p>}
    {canal && pedidoId && requiereTipoDocumentoPedido(canal) && <RequisitosRespaldo pedidoId={pedidoId} canal={canal} revision={revision} />}
    {!archivos.length && <p className="ped-adjunto-nota">Este pedido aún no tiene archivos adjuntos.</p>}
    <ul className="ped-adjunto-documentos">{principales.map((grupo) => {
      const recepciones = grupos.filter((doc) => doc.solicitudId === grupo.id)
      return <li key={grupo.id}>{card(grupo)}{grupo.tipo === 'solicitud_pago' && <div className="ped-adjunto-anexo">
        <strong>Recepción de la solicitud</strong>
        {recepciones.length ? recepciones.map((doc) => <div key={doc.id}>{card(doc)}</div>)
          : onRecepcion ? <button type="button" className="secondary-button" onClick={() => onRecepcion(grupo.id)}>Adjuntar recepción</button>
          : <small>Pendiente</small>}
      </div>}</li>
    })}</ul>
    {descargando && <p className="ped-adjunto-nota" role="status">Descargando…</p>}
    {errorDescarga && <p className="ped-adjunto-error" role="alert">{errorDescarga}</p>}
  </>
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

const nuevoGrupo = (tipo?: TipoDocumentoPedido, solicitudId?: string): GrupoPendiente =>
  ({ id: crypto.randomUUID(), tipo, referencia: '', solicitudId, archivos: [] })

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
  const enCurso = useRef(false)
  const id = useId()
  const [pestana, setPestana] = useState<'adjuntar' | 'cargados'>(readOnly ? 'cargados' : 'adjuntar')
  const [progreso, setProgreso] = useState<'preparando' | 'guardando' | null>(null)
  const [arrastrando, setArrastrando] = useState(false)
  const [grupo, setGrupo] = useState(() => nuevoGrupo())
  const [cola, setCola] = useState<GrupoPendiente[]>([])
  const [fallas, setFallas] = useState<string[]>([])
  const [guardadosAhora, setGuardadosAhora] = useState(0)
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
  const solicitudes = [...new Map([...guardados, ...cola]
    .filter((doc) => doc.tipo === 'solicitud_pago').map((doc) => [doc.id, doc] as const)).values()]
  const esperaTipo = requiereTipo && !grupo.tipo
  const esperaSolicitud = grupo.tipo === 'recepcion_solicitud' && !solicitudes.some((doc) => doc.id === grupo.solicitudId)
  const esperaTitulo = grupo.tipo === 'solicitud_pago' && institucional && !titulo
  const puedeAdjuntar = !ocupado && !esperaTipo && !esperaSolicitud && !esperaTitulo
  const gruposPendientes = grupo.archivos.length ? [...cola, grupo] : cola
  const tituloRequerido = institucional && !titulo && (cambioTitulo || gruposPendientes.some((doc) => doc.tipo === 'solicitud_pago'))
  const puedeGuardar = !ocupado && !tituloRequerido && (gruposPendientes.length > 0 || cambioTitulo)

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
      setGrupo((actual) => ({ ...actual, archivos: [...actual.archivos, ...nuevos] }))
      setFallas(errores)
    } finally {
      enCurso.current = false
      setProgreso(null)
    }
  }

  const editar = (nuevo: GrupoPendiente) => {
    if (grupo.archivos.length) setCola((actual) => [...actual, grupo])
    setFallas([])
    setGrupo(nuevo)
    setPestana('adjuntar')
  }

  const guardar = async () => {
    if (readOnly || enCurso.current || !puedeGuardar) return
    enCurso.current = true
    setProgreso('guardando')
    setFallas([])
    const fallidos: GrupoPendiente[] = []
    const errores: string[] = []
    let total = 0
    let tituloCambiado = false
    const disponibles = new Set(guardados.filter((doc) => doc.tipo === 'solicitud_pago').map((doc) => doc.id))
    try {
      if (cambioTitulo) {
        const valor = await pedidoAdjuntosRepository.guardarTituloProceso(pedido.id, titulo)
        setTituloGuardado(valor)
        setTituloEditado(undefined)
        tituloCambiado = true
      }
      for (const documento of gruposPendientes) {
        if (documento.solicitudId && !disponibles.has(documento.solicitudId)) {
          fallidos.push(documento)
          errores.push('Guarda la solicitud antes de anexar su recepción.')
          continue
        }
        const archivos: ArchivoPendiente[] = []
        for (const pendiente of documento.archivos) {
          try {
            await pedidoAdjuntosRepository.subir(pedido.id, {
              ...pendiente, tipoDocumento: documento.tipo, documentoId: documento.id,
              referencia: documento.referencia.trim(), solicitudId: documento.solicitudId,
            })
            total++
            if (documento.tipo === 'solicitud_pago') disponibles.add(documento.id)
          } catch {
            archivos.push(pendiente)
            errores.push(`${pendiente.archivo.name} · No se pudo guardar. Vuelve a intentarlo.`)
          }
        }
        if (archivos.length) fallidos.push({ ...documento, archivos })
      }
      setCola(fallidos)
      setGrupo(nuevoGrupo())
      setFallas(errores)
      setGuardadosAhora(total)
      if (total || tituloCambiado) setRevision((valor) => valor + 1)
      if (total) onGuardados(total)
      if (!fallidos.length) setPestana('cargados')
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
  const opciones = gruposDocumento.map(({ nombre, tipos }) => ({ nombre, tipos: tipos.filter((tipo) => admiteTipoDocumento(pedido.channel, tipo)) }))
  const cantCola = cola.length

  return <Modal title="Documentos del pedido" subtitle={`${pedido.number} · ${pedido.customerName}`} className="commercial-modal ped-adjunto-modal" onClose={() => { if (!enCurso.current) onClose() }} escapeToClose={!ocupado && !camara}>
    {!readOnly && <div className="ped-adjunto-tabs" role="tablist" aria-label="Documentos del pedido" onKeyDown={(evento) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(evento.key)) return
      evento.preventDefault()
      const siguiente = evento.key === 'Home' ? 'adjuntar' : evento.key === 'End' ? 'cargados' : pestana === 'cargados' ? 'adjuntar' : 'cargados'
      setPestana(siguiente)
      document.getElementById(`${id}-tab-${siguiente}`)?.focus()
    }}>
      <button type="button" role="tab" id={`${id}-tab-adjuntar`} aria-controls={`${id}-adjuntar`} aria-selected={pestana === 'adjuntar'} onClick={() => setPestana('adjuntar')}><Paperclip aria-hidden />Adjuntar Documentos</button>
      <button type="button" role="tab" id={`${id}-tab-cargados`} aria-controls={`${id}-cargados`} aria-selected={pestana === 'cargados'} onClick={() => setPestana('cargados')}>Documentos cargados</button>
    </div>}
    {pestana === 'adjuntar' && !readOnly && <div className="modal-body" role="tabpanel" id={`${id}-adjuntar`} aria-labelledby={`${id}-tab-adjuntar`}>
      {tieneProceso && <div className="ped-adjunto-tipo">
        <label htmlFor={`${id}-proceso`}>Título del proceso de compra <small>{institucional ? '(obligatorio)' : '(opcional)'}</small></label>
        <input id={`${id}-proceso`} maxLength={160} disabled={ocupado || tituloGuardado === undefined} required={institucional} value={tituloEditado ?? tituloGuardado ?? ''} onChange={(evento) => setTituloEditado(evento.currentTarget.value)} />
        {tituloRequerido && <p className="ped-adjunto-error" role="alert">Ingresa el título del proceso de compra.</p>}
        {errorTitulo && <div role="alert">No se pudo consultar el proceso de compra. <button type="button" className="secondary-button" onClick={() => setIntentosTitulo((n) => n + 1)}>Reintentar</button></div>}
      </div>}
      <div className="ped-adjunto-campos">
        {requiereTipo && <div className="ped-adjunto-tipo">
          <label htmlFor={`${id}-tipo`}>Tipo de documento</label>
          <select id={`${id}-tipo`} ref={campoTipo} value={grupo.tipo ?? ''} required disabled={ocupado || !!grupo.archivos.length || guardados.some((doc) => doc.id === grupo.id)} onChange={(evento) => {
            const tipo = evento.currentTarget.value
            setGrupo((actual) => ({ ...actual, tipo: esTipoDocumentoPedido(tipo) ? tipo : undefined, solicitudId: undefined }))
            setFallas([])
          }}>
            <option value="">Seleccionar tipo de documento</option>
            {opciones.filter(({ tipos }) => tipos.length).map(({ nombre, tipos }) => <optgroup key={nombre} label={nombre}>
              {tipos.map((tipo) => <option key={tipo} value={tipo}>{tiposDocumentoPedido[tipo]}</option>)}
            </optgroup>)}
          </select>
        </div>}
        <div className="ped-adjunto-tipo">
          <label htmlFor={`${id}-referencia`}>Nombre o referencia <small>(opcional)</small></label>
          <input id={`${id}-referencia`} maxLength={100} disabled={ocupado || guardados.some((doc) => doc.id === grupo.id)} value={grupo.referencia} onChange={(evento) => {
            const referencia = evento.currentTarget.value
            setGrupo((actual) => ({ ...actual, referencia }))
          }} />
        </div>
      </div>
      {grupo.tipo === 'recepcion_solicitud' && <div className="ped-adjunto-tipo">
        <label htmlFor={`${id}-solicitud`}>Solicitud de pago asociada</label>
        <select id={`${id}-solicitud`} value={grupo.solicitudId ?? ''} disabled={ocupado || guardados.some((doc) => doc.id === grupo.id)} onChange={(evento) => {
          const solicitudId = evento.currentTarget.value || undefined
          setGrupo((actual) => ({ ...actual, solicitudId }))
        }}>
          <option value="">Seleccionar solicitud de pago</option>
          {solicitudes.map((doc) => <option key={doc.id} value={doc.id}>{nombreDocumento(doc)}</option>)}
        </select>
      </div>}
      <p className="ped-adjunto-nota">{esperaTitulo ? 'Ingresa el título del proceso de compra para adjuntar la solicitud.'
        : esperaSolicitud && !solicitudes.length ? 'Agrega primero la carta de Solicitud de pago.'
          : (grupo.tipo && ayudaDocumento[grupo.tipo]) || 'Elige las fotos o el PDF que pertenezcan al mismo documento.'}</p>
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
        {!celular && <><UploadCloud aria-hidden /><div><strong>Arrastra tus archivos aquí</strong><small>PDF, imágenes o fotos · Hasta {ADJUNTO_MAX_MB} MB por archivo guardado</small></div></>}
        {celular && <button type="button" className="secondary-button ped-adjunto-camara-abrir" disabled={!puedeAdjuntar} onClick={() => setCamara(true)}><Camera aria-hidden />Tomar foto</button>}
        <button type="button" className="secondary-button" disabled={!puedeAdjuntar} onClick={() => selector.current?.click()}>{celular ? 'Elegir archivos' : 'Seleccionar archivos'}</button>
      </div>
      {progreso === 'preparando' && <p className="ped-adjunto-nota" role="status">Preparando archivos…</p>}
      {!!fallas.length && <ul className="ped-adjunto-error" role="alert">{fallas.map((falla, indice) => <li key={indice}>{falla}</li>)}</ul>}
      {!!grupo.archivos.length && <section aria-label="Archivos de este documento">
        <h3>Archivos de este documento</h3>
        <ul className="ped-adjunto-lista">{grupo.archivos.map(({ id, archivo, tipo, bytesOriginales }) => <li key={id}>
          <ArchivoAdjunto nombre={archivo.name} tipo={tipo} bytes={archivo.size} bytesOriginales={bytesOriginales} tipoDocumento={grupo.tipo} />
          <button type="button" className="secondary-button ped-adjunto-icono-boton" aria-label={`Quitar ${archivo.name}`} disabled={ocupado} onClick={() => setGrupo((actual) => ({ ...actual, archivos: actual.archivos.filter((item) => item.id !== id) }))}><X aria-hidden /></button>
        </li>)}</ul>
      </section>}
      {!!cantCola && <section aria-label="Documentos por guardar" className="ped-adjunto-cola">
        <h3>Documentos por guardar</h3>
        <ul className="ped-adjunto-lista">{cola.map((doc, indice) => <li key={doc.archivos[0].id}>
          <span className="ped-adjunto-archivo"><strong>{nombreDocumento(doc)}</strong><small>{cantidad(doc.archivos.length)}{doc.solicitudId && ` · ${nombreDocumento(solicitudes.find((solicitud) => solicitud.id === doc.solicitudId) ?? doc)}`}</small></span>
          <button type="button" className="secondary-button" aria-label={`Quitar documento ${nombreDocumento(doc)}`} disabled={ocupado || gruposPendientes.some((otro) => otro.solicitudId === doc.id)} onClick={() => setCola((actual) => actual.filter((_, i) => i !== indice))}>Quitar</button>
        </li>)}</ul>
      </section>}
    </div>}
    {pestana === 'cargados' && <div className="modal-body" role={readOnly ? undefined : 'tabpanel'} id={`${id}-cargados`} aria-labelledby={readOnly ? undefined : `${id}-tab-cargados`}>
      {!!guardadosAhora && <p className="ped-adjunto-nota" role="status">Guardados · {cantidad(guardadosAhora)}</p>}
      <AdjuntosGuardados consulta={consulta} mostrarTipo={requiereTipo} canal={pedido.channel} titulo={tituloGuardado} pedidoId={pedido.id} revision={revision}
        onAnexar={readOnly || ocupado ? undefined : (doc) => editar({ ...doc, archivos: [] })}
        onRecepcion={readOnly || ocupado || !tieneProceso ? undefined : (solicitudId) => editar(nuevoGrupo('recepcion_solicitud', solicitudId))} />
    </div>}
    {pestana === 'adjuntar' && !readOnly && <footer className="modal-actions ped-adjunto-pie">
      <button type="button" className="secondary-button" disabled={ocupado || !grupo.archivos.length || esperaSolicitud} onClick={() => { editar(nuevoGrupo()); requestAnimationFrame(() => campoTipo.current?.focus()) }}><Plus aria-hidden />Añadir otro documento</button>
      <button type="button" className="primary-button ped-adjunto-primario" disabled={!puedeGuardar} onClick={() => void guardar()}>{progreso === 'guardando' ? 'Guardando…' : 'Guardar todo'}</button>
    </footer>}
    {camara && <CapturaAdjunto titulo={nombreDocumento(grupo)} onClose={() => setCamara(false)}
      onFotos={(fotos) => { setCamara(false); void agregar(fotos) }}
      onCamaraNativa={() => { setCamara(false); camaraNativa.current?.click() }} />}
  </Modal>
}
