import { useId } from 'react'
import s from './Operaciones.module.css'

export interface ImageUploadControlProps {
  label: string
  hint: string
  previewUrl?: string
  disabled?: boolean
  onFile: (file: File | undefined) => void
}

/** Imagen guardada (sello, firma) con su selector de archivo. */
export function ImageUploadControl({ label, hint, previewUrl, disabled, onFile }: ImageUploadControlProps) {
  const hintId = useId()
  return (
    <div className={s.upload}>
      <strong>{label}</strong>
      <div>
        {previewUrl ? <img src={previewUrl} alt={label} onError={(e) => { e.currentTarget.style.display = 'none' }} /> : <span>Sin {label.toLowerCase()}</span>}
        <input type="file" accept="image/png,image/*" aria-label={label} aria-describedby={hintId} disabled={disabled} onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      <small id={hintId}>{hint}</small>
    </div>
  )
}
