import { useEffect, useState } from 'react'
import { getDocumentoEmpresaSignedUrl, uploadDocumentoEmpresa, type TipoDocumentoEmpresa } from '../../infrastructure/supabase/DocumentosEmpresaStorage'

export const QR_COBRO_MAX_BYTES = 2 * 1024 * 1024
const QR_COBRO_TIPOS = ['image/png', 'image/jpeg']

// Brief S11 Bloque A: sube al bucket `documentos-empresa` (privado, escritura solo admin,
// ver política RLS) y devuelve la ruta del objeto — el llamador la guarda con
// saveEmpresaConfig en el siguiente "Guardar cambios", no acá (subir no es lo mismo que
// confirmar). La ruta no sirve para <img src>, así que la vista previa resuelve su propia
// URL firmada localmente. `qr-cobro` solo admite PNG/JPG de hasta 2 MB y se previsualiza
// grande y sobre blanco, porque el QR tiene que leerse.
export function ImageUploadField({ label, kind, hint, url, disabled, onUploaded, notify }: { label: string; kind: TipoDocumentoEmpresa; hint: string; url: string; disabled: boolean; onUploaded: (url: string) => void; notify: (message: string) => void }) {
  const [uploading, setUploading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const esQr = kind === 'qr-cobro'
  useEffect(() => { void getDocumentoEmpresaSignedUrl(url).then(setPreviewUrl) }, [url])
  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (esQr && !QR_COBRO_TIPOS.includes(file.type)) { notify('El QR debe ser una imagen PNG o JPG'); return }
    if (esQr && file.size > QR_COBRO_MAX_BYTES) { notify('El QR pesa más de 2 MB. Sube una imagen más liviana'); return }
    setUploading(true)
    try {
      const uploaded = await uploadDocumentoEmpresa(file, kind)
      onUploaded(uploaded)
      notify(`${label} actualizado — guarda los cambios para confirmar`)
    } catch {
      notify(`No se pudo subir ${label.toLowerCase()}`)
    } finally {
      setUploading(false)
    }
  }
  return <label className={`full image-upload-field${esQr ? ' image-upload-qr' : ''}`}>
    {label}
    <div className="image-upload-row">
      {previewUrl ? <img src={previewUrl} alt={label} onError={(e) => { e.currentTarget.style.display = 'none' }} /> : <span className="image-upload-empty">Sin {label.toLowerCase()}</span>}
      <input type="file" accept={esQr ? 'image/png,image/jpeg' : 'image/png,image/*'} disabled={disabled || uploading} onChange={(e) => void onFile(e.target.files?.[0])} />
    </div>
    <small>{hint}</small>
  </label>
}
