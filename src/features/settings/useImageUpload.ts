import { useEffect, useState } from 'react'
import { uploadDocumentoEmpresa, getDocumentoEmpresaSignedUrl } from '../../infrastructure/supabase/DocumentosEmpresaStorage'

export interface ImageUploadOptions {
  label: 'Sello' | 'Firma'
  url: string
  onUploaded: (url: string) => void
  notify: (message: string) => void
}

// Brief S11 Bloque A: sube al bucket `documentos-empresa` (privado, escritura solo admin,
// ver política RLS) y devuelve la ruta del objeto — el llamador la guarda con
// saveEmpresaConfig en el siguiente "Guardar cambios", no acá (subir no es lo mismo que
// confirmar). La ruta no sirve para <img src>, así que la vista previa resuelve su propia
// URL firmada localmente.
export function useImageUpload({ label, url, onUploaded, notify }: ImageUploadOptions) {
  const [uploading, setUploading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  useEffect(() => { void getDocumentoEmpresaSignedUrl(url).then(setPreviewUrl) }, [url])
  const onFile = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const uploaded = await uploadDocumentoEmpresa(file, label === 'Sello' ? 'sello' : 'firma')
      onUploaded(uploaded)
      notify(`${label} actualizado — guardá los cambios para confirmar`)
    } catch {
      notify(`No se pudo subir ${label.toLowerCase()}`)
    } finally {
      setUploading(false)
    }
  }
  return { uploading, previewUrl, onFile }
}
