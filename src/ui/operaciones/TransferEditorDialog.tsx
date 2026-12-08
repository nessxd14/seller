import { useState } from 'react'
import { ArrowLeftRight, Check, Package, Trash2, X } from 'lucide-react'
import { Button } from '../primitives/Button'
import { Dialog } from '../primitives/Dialog'
import { EmptyState } from '../primitives/Display'
import { Control, SearchField, SelectField, TextInput, type Option } from '../primitives/Inputs'
import { FormPair } from '../shared/Forms'
import s from './Operaciones.module.css'

export interface TransferEditorLine {
  key: string
  name: string
  sku: string
  /** NaN mientras el campo está vacío. */
  quantity: number
  presentation?: string
  presentations: Option[]
}
export interface TransferEditorDialogProps {
  subtitle: string
  direction: string
  directions: Option[]
  onDirection: (value: string) => void
  reason: string
  reasons: Option[]
  onReason: (value: string) => void
  reference: string
  onReference: (value: string) => void
  note: string
  onNote: (value: string) => void
  query: string
  onQuery: (value: string) => void
  results: Array<{ key: string; name: string; sku: string }>
  onAdd: (key: string) => void
  lines: TransferEditorLine[]
  onQuantity: (key: string, quantity: number) => void
  onPresentation: (key: string, value: string) => void
  onRemove: (key: string) => void
  canSave: boolean
  saving?: boolean
  error?: string
  onClose: () => void
  onSave: () => void
}

/** Cantidad con decimales: guarda el texto tal como se escribe. */
function Quantity({ value, label, disabled, onChange }: { value: number; label: string; disabled?: boolean; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value))
  return <TextInput type="number" min={0} step="any" inputMode="decimal" aria-label={label} disabled={disabled} value={text}
    onChange={(e) => { setText(e.target.value); onChange(e.target.value === '' ? Number.NaN : Number(e.target.value)) }} />
}

/**
 * Solicitud de traslado. Controlado: la lógica vive fuera del kit. No se envía con Enter, para
 * que el lector de códigos o el teclado no creen una solicitud a medias.
 */
export function TransferEditorDialog(p: TransferEditorDialogProps) {
  return (
    <Dialog open wide onClose={p.onClose} title="Nueva solicitud de traslado" subtitle={p.subtitle} icon={ArrowLeftRight} error={p.error}
      footer={<>
        <Button size="lg" icon={X} onClick={p.onClose}>Cancelar</Button>
        <Button size="lg" variant="primary" icon={Check} disabled={!p.canSave || p.saving} onClick={p.onSave}>Crear solicitud</Button>
      </>}>
      <FormPair columns={3}>
        <Control label="Dirección" large><SelectField disabled={p.saving} options={p.directions} value={p.direction} onChange={(e) => p.onDirection(e.target.value)} /></Control>
        <Control label="Motivo" large><SelectField disabled={p.saving} options={p.reasons} value={p.reason} onChange={(e) => p.onReason(e.target.value)} /></Control>
        <Control label="Referencia (opcional)" large><TextInput value={p.reference} placeholder="Ej. TR-0005" onChange={(e) => p.onReference(e.target.value)} /></Control>
      </FormPair>
      <Control label="Nota (opcional)" large><TextInput value={p.note} placeholder="Motivo del traslado, notas para almacén..." onChange={(e) => p.onNote(e.target.value)} /></Control>
      <SearchField compact value={p.query} onChange={(e) => p.onQuery(e.target.value)} placeholder="Buscar producto por nombre, código o SKU..." aria-label="Buscar producto" />
      {p.results.length > 0 && <div className={s.draftLines}>{p.results.map((r) => (
        <Button key={r.key} spread onClick={() => p.onAdd(r.key)} trailing={<small>{r.sku}</small>}>{r.name}</Button>))}</div>}
      {p.lines.length ? <div className={s.draftLines}>{p.lines.map((l) => (
        <div key={l.key} className={s.editorLine}>
          <span><strong>{l.name}</strong><small>{l.sku}</small></span>
          <Quantity value={l.quantity} label={`Cantidad ${l.name}`} disabled={p.saving} onChange={(quantity) => p.onQuantity(l.key, quantity)} />
          {l.presentations.length > 0 ? <SelectField aria-label={`Presentación ${l.name}`} options={l.presentations} value={l.presentation} onChange={(e) => p.onPresentation(l.key, e.target.value)} /> : <span />}
          <Button size="sm" iconOnly variant="danger" icon={Trash2} aria-label={`Quitar ${l.name}`} onClick={() => p.onRemove(l.key)} />
        </div>
      ))}</div> : <EmptyState icon={Package} title="Busca y agrega productos a la solicitud" />}
    </Dialog>
  )
}
