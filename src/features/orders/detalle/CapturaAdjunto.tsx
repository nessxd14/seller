import { Camera, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Modal } from '../../../components/Modal'

export function CapturaAdjunto({ titulo, onClose, onFotos, onCamaraNativa }: {
  titulo: string
  onClose: () => void
  onFotos: (fotos: File[]) => void
  onCamaraNativa: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const lista = useRef(new Map<File, string>())
  const activo = useRef(false)
  const id = useId()
  const [fotos, setFotos] = useState<{ archivo: File; url: string }[]>([])
  const [listaParaCapturar, setListaParaCapturar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    const elemento = video.current
    const urls = lista.current
    let vigente = true
    let stream: MediaStream | undefined
    activo.current = true
    const iniciar = async () => {
      try {
        const medio = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false })
        if (!vigente || !elemento) {
          medio.getTracks().forEach((track) => track.stop())
          return
        }
        stream = medio
        elemento.srcObject = medio
        await elemento.play()
      } catch {
        stream?.getTracks().forEach((track) => track.stop())
        if (vigente) setError(true)
      }
    }
    void iniciar()
    return () => {
      vigente = false
      activo.current = false
      stream?.getTracks().forEach((track) => track.stop())
      if (elemento) elemento.srcObject = null
      urls.forEach((url) => URL.revokeObjectURL(url))
      urls.clear()
    }
  }, [])

  const capturar = () => {
    const elemento = video.current
    if (ocupado || !elemento?.videoWidth) return
    const cuadro = document.createElement('canvas')
    cuadro.width = elemento.videoWidth
    cuadro.height = elemento.videoHeight
    const contexto = cuadro.getContext('2d')
    if (!contexto) { setError(true); return }
    setOcupado(true)
    contexto.drawImage(elemento, 0, 0)
    cuadro.toBlob((blob) => {
      if (!activo.current) return
      setOcupado(false)
      if (!blob) { setError(true); return }
      const foto = new File([blob], `Foto-${Date.now()}.jpg`, { type: 'image/jpeg' })
      const url = URL.createObjectURL(foto)
      lista.current.set(foto, url)
      setFotos((actuales) => [...actuales, { archivo: foto, url }])
    }, 'image/jpeg', 0.94)
  }

  const quitar = (foto: File) => {
    const url = lista.current.get(foto)
    if (url) URL.revokeObjectURL(url)
    lista.current.delete(foto)
    setFotos((actuales) => actuales.filter(({ archivo }) => archivo !== foto))
  }

  return <Modal title={titulo} subtitle="Fotografiar páginas" className="commercial-modal ped-adjunto-modal ped-adjunto-captura" onClose={onClose}>
    <div className="modal-body">
      <video ref={video} autoPlay playsInline muted className="ped-adjunto-video" aria-label="Vista de la cámara" hidden={error} onCanPlay={() => setListaParaCapturar(true)} />
      {error && <div role="status" className="ped-adjunto-nota">La vista de cámara no está disponible. Puedes usar la cámara del teléfono o elegir archivos.</div>}
      {!error && !listaParaCapturar && <p role="status" className="ped-adjunto-nota">Abriendo cámara…</p>}
      <p id={id} role="status">{fotos.length === 1 ? '1 página capturada' : `${fotos.length} páginas capturadas`}</p>
      {!!fotos.length && <ol className="ped-adjunto-fotos" aria-labelledby={id}>{fotos.map(({ archivo, url }, indice) => <li key={url}>
        <img src={url} alt={`Página ${indice + 1}`} />
        <button type="button" className="secondary-button" aria-label={`Quitar página ${indice + 1}`} onClick={() => quitar(archivo)}><X aria-hidden /></button>
      </li>)}</ol>}
    </div>
    <footer className="modal-actions">
      {error ? <button type="button" className="secondary-button" onClick={onCamaraNativa} disabled={!!fotos.length}><Camera aria-hidden />Abrir cámara del teléfono</button>
        : <button type="button" className="secondary-button" disabled={!listaParaCapturar || ocupado} onClick={capturar}><Camera aria-hidden />{fotos.length ? 'Tomar otra página' : 'Capturar página'}</button>}
      <button type="button" className="primary-button ped-adjunto-primario" disabled={!fotos.length || ocupado} onClick={() => onFotos(fotos.map(({ archivo }) => archivo))}>
        {fotos.length ? `Usar ${fotos.length} ${fotos.length === 1 ? 'foto' : 'fotos'}` : 'Usar fotos'}
      </button>
    </footer>
  </Modal>
}
