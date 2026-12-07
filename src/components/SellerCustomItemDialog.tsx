import { Check, FilePenLine } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { formatMoney, money } from '../domain/common/money'
import { borradorItemSin, resolverItemSin, type ClasificacionItemSin } from '../domain/sales/sellerFiscalCatalog'
import { Modal } from './Modal'
import { SellerUnitPicker } from './SellerUnitPicker'
import { SellerItemFiscalFields } from './SellerItemFiscalFields'

export interface SellerCustomItem {
  descripcion: string
  cantidad: number
  precio: number
  unidadMedida: string
  clasificacionSin?: ClasificacionItemSin
  nota?: string
}

export function SellerCustomItemDialog({ title, subtitle, action, onConfirm, onClose, initial, allowZeroPrice = false, allowDecimals = false, withNote = false, allowAnother = false, withSin = false }: {
  title: string
  subtitle: string
  action: string
  onConfirm: (item: SellerCustomItem) => void
  onClose: () => void
  initial?: SellerCustomItem
  allowZeroPrice?: boolean
  allowDecimals?: boolean
  withNote?: boolean
  allowAnother?: boolean
  withSin?: boolean
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [description, setDescription] = useState(initial?.descripcion ?? '')
  const [quantity, setQuantity] = useState(String(initial?.cantidad ?? 1))
  const [price, setPrice] = useState(initial ? String(initial.precio) : '')
  const [unit, setUnit] = useState(initial?.unidadMedida ?? '')
  const [fiscal, setFiscal] = useState(() => borradorItemSin(initial?.clasificacionSin))
  const [note, setNote] = useState(initial?.nota ?? '')
  const [another, setAnother] = useState(false)
  const [count, setCount] = useState(0)
  const qty = Number(quantity)
  const cents = Math.round(Number(price) * 100)
  const optionalUnit = Boolean(initial && !initial.unidadMedida)
  const validQty = quantity !== '' && Number.isFinite(qty) && qty > 0 &&
    (allowDecimals || Number.isInteger(qty))
  const validPrice = Number.isSafeInteger(cents) && (allowZeroPrice ? cents >= 0 : cents > 0) &&
    Math.abs(Number(price) * 100 - cents) < 0.000001
  const classification = withSin ? resolverItemSin(unit, fiscal) : undefined
  const valid = description.trim() && validQty && validPrice && (withSin ? classification : unit || optionalUnit)

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!valid) return
    onConfirm({ descripcion: description.trim(), cantidad: qty, precio: cents / 100, unidadMedida: unit, nota: withNote ? note : undefined,
      ...(classification ? { clasificacionSin: classification } : {}),
    })
    if (!another) { onClose(); return }
    setCount((current) => current + 1)
    setDescription('')
    setQuantity('1')
    setPrice('')
    setUnit('')
    setFiscal(borradorItemSin())
    setNote('')
    input.current?.focus()
  }

  return <Modal title={title} titleIcon={FilePenLine} subtitle={subtitle} onClose={onClose} className="commercial-modal seller-form-modal seller-item-modal">
    <form id={id} className="modal-body seller-item-body" onSubmit={save}>
      <div className="form-grid seller-form-fields">
        <label className="full">Descripción<input ref={input} autoFocus required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ej. Sello automático 40 × 60" /></label>
        <label>Cantidad<input required type="number" inputMode={allowDecimals ? 'decimal' : 'numeric'} min={allowDecimals ? 0 : 1}
          step={allowDecimals ? 'any' : 1} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
        <label>Precio unitario (Bs)<input required={!allowZeroPrice} type="number" inputMode="decimal" min={allowZeroPrice ? 0 : 0.01}
          step="0.01" placeholder="0,00" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <SellerUnitPicker value={unit} onChange={(next) => {
          if (next === unit) return
          setUnit(next)
          setFiscal((current) => ({ ...current, codigoUnidad: undefined }))
        }} optional={optionalUnit && !withSin} />
        {withSin && <SellerItemFiscalFields unidad={unit} value={fiscal} onChange={setFiscal} />}
        {withNote && <label className="full">Nota <span className="optional-label">Opcional</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej. Comprar a proveedor X" /></label>}
      </div>
      <div className="seller-form-total"><span>Subtotal del ítem</span><strong>{formatMoney(money(validQty && validPrice ? Math.round(qty * cents) : 0))}</strong></div>
      {count > 0 && <p className="seller-form-hint" role="status">{count} {count === 1 ? 'ítem agregado' : 'ítems agregados'}</p>}
    </form>
    <footer className="modal-actions">
      {allowAnother && <label className="seller-form-repeat"><input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} /> Agregar otro ítem</label>}
      <button type="button" className="secondary-button" onClick={onClose}>Cancelar</button>
      <button type="submit" form={id} className="primary-button" disabled={!valid}><Check aria-hidden /> {action}</button>
    </footer>
  </Modal>
}
