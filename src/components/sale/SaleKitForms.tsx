import { useState, type FormEvent } from 'react'
import { Check, FilePenLine, Percent, Plus } from 'lucide-react'
import { borradorItemSin, resolverItemSin } from '../../domain/sales/sellerFiscalCatalog'
import type { SellerCustomItem } from '../SellerCustomItemDialog'
import { SellerUnitPicker } from '../SellerUnitPicker'
import { SellerItemFiscalFields } from '../SellerItemFiscalFields'
import { LegacyBlock } from '../LegacyBlock'
import s from './SaleKitForms.module.css'

const bs = (cents: number) => 'Bs ' + (cents / 100).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * Ítem personalizado dentro de la pestaña lateral del carrito. Mismas reglas que
 * SellerCustomItemDialog: descripción, cantidad entera, precio > 0, unidad y, en venta, la
 * clasificación SIN.
 */
export function CustomItemForm({ withSin, onConfirm, onClose }: { withSin: boolean; onConfirm: (item: SellerCustomItem) => void; onClose: () => void }) {
  const [description, setDescription] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [price, setPrice] = useState('')
  const [unit, setUnit] = useState('')
  const [fiscal, setFiscal] = useState(() => borradorItemSin())
  const qty = Number(quantity)
  const cents = Math.round(Number(price) * 100)
  const validQty = quantity !== '' && Number.isInteger(qty) && qty > 0
  const validPrice = Number.isSafeInteger(cents) && cents > 0 && Math.abs(Number(price) * 100 - cents) < 0.000001
  const classification = withSin ? resolverItemSin(unit, fiscal) : undefined
  const valid = Boolean(description.trim() && validQty && validPrice && (withSin ? classification : unit))

  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!valid) return
    onConfirm({ descripcion: description.trim(), cantidad: qty, precio: cents / 100, unidadMedida: unit, ...(classification ? { clasificacionSin: classification } : {}) })
    onClose()
  }

  return (
    <form className={s.form} onSubmit={save}>
      <div className={s.head}>
        <span className={s.glyph} data-tone="amber"><FilePenLine aria-hidden /></span>
        <div><b>Ítem personalizado</b><small>Venta de mostrador · sin movimiento de inventario</small></div>
      </div>
      <label className={s.field}>Descripción
        <input autoFocus value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ej. Sello automático 40 × 60" />
      </label>
      <div className={s.two}>
        <label className={s.field}>Cantidad
          <input type="number" inputMode="numeric" min={1} step={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </label>
        <label className={s.field}>Precio unitario (Bs)
          <input type="number" inputMode="decimal" min={0.01} step="0.01" placeholder="0,00" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
      </div>
      <LegacyBlock bare className={s.legacy}>
        <div className="form-grid seller-form-fields">
          <SellerUnitPicker value={unit} onChange={(next) => { if (next === unit) return; setUnit(next); setFiscal((current) => ({ ...current, codigoUnidad: undefined })) }} />
          {withSin && <SellerItemFiscalFields unidad={unit} value={fiscal} onChange={setFiscal} />}
        </div>
      </LegacyBlock>
      <div className={s.amount}><span>Importe</span><b className="sx-num">{bs(validQty && validPrice ? Math.round(qty * cents) : 0)}</b></div>
      <div className={s.actions}>
        <button type="button" className={s.ghost} onClick={onClose}>Cancelar</button>
        <button type="submit" className={s.primary} disabled={!valid}><Plus aria-hidden />Agregar al carrito</button>
      </div>
    </form>
  )
}

/** Descuento general (Bs) dentro de la pestaña lateral a la altura del total. */
export function DiscountForm({ subtotal, value, onApply, onClose }: { subtotal: number; value: number; onApply: (bs: number) => void; onClose: () => void }) {
  const [text, setText] = useState(value ? value.toFixed(2) : '')
  const amount = Math.min(subtotal, Math.max(0, Number(text) || 0))
  const apply = (event: FormEvent) => { event.preventDefault(); onApply(Math.round(amount * 100) / 100); onClose() }
  return (
    <form className={s.form} onSubmit={apply}>
      <div className={s.head}>
        <span className={s.glyph} data-tone="green"><Percent aria-hidden /></span>
        <div><b>Descuento general</b><small>Se resta del total de la venta · subtotal {bs(Math.round(subtotal * 100))}</small></div>
      </div>
      <label className={s.field}>Monto a descontar (Bs)
        <span className={s.big}><span>Bs</span><input autoFocus type="number" inputMode="decimal" min={0} max={subtotal} step="0.01" placeholder="0,00" value={text} onChange={(e) => setText(e.target.value)} /></span>
      </label>
      <div className={s.quick}>
        {[5, 10, 15].map((pct) => <button key={pct} type="button" onClick={() => setText((subtotal * pct / 100).toFixed(2))}>{pct} %</button>)}
      </div>
      <label className={s.field}><span>Código de descuento <span className={s.soon}>· próximamente</span></span>
        <input disabled placeholder="Ingresa un código" />
      </label>
      <div className={s.amount} data-tone="green"><span>Total con descuento</span><b className="sx-num">{bs(Math.round((subtotal - amount) * 100))}</b></div>
      <div className={s.actions}>
        <button type="button" className={s.ghost} onClick={() => { onApply(0); onClose() }}>Quitar</button>
        <button type="submit" className={s.primary} data-tone="green"><Check aria-hidden />Aplicar descuento</button>
      </div>
    </form>
  )
}
