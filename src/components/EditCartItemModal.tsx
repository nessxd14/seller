import { FilePenLine, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { getPrice } from '../data/products'
import { cambioPresentacionVenta, precioSugerido, type PresentacionVenta } from '../domain/pricing/precioPresentacion'
import { borradorItemSin, resolverItemSin } from '../domain/sales/sellerFiscalCatalog'
import { usePos } from '../context/PosContext'
import type { CartItem } from '../types'
import { Modal } from './Modal'
import { NumberField } from './NumberField'
import { SellerUnitPicker } from './SellerUnitPicker'
import { SellerItemFiscalFields } from './SellerItemFiscalFields'

export function EditCartItemModal({ item, presentations, currentPresentationId, onClose, canRemove = false, withSin = false }: {
  item: CartItem
  presentations?: PresentacionVenta[]
  currentPresentationId?: number
  canRemove?: boolean
  withSin?: boolean
  onClose: () => void
}) {
  const { channel, updateItem, removeItem } = usePos()
  const [form, setForm] = useState({ cantidad: item.cantidad, descuento: item.descuento, ubicacion: item.ubicacion, observacion: item.observacion, motivoPrecio: item.motivoPrecio })
  const [name, setName] = useState(item.nombre)
  const [unit, setUnit] = useState(item.unidadMedida ?? '')
  const [fiscal, setFiscal] = useState(() => borradorItemSin(item.clasificacionSin))
  const [presentation, setPresentation] = useState<PresentacionVenta>()
  const [priceDraft, setPriceDraft] = useState<number>()
  const basePrice = getPrice(item, channel)
  const presentationChange = presentation && cambioPresentacionVenta(presentation, channel, basePrice)
  const appliedPrice = priceDraft ?? presentationChange?.precioAplicado ?? item.precioAplicado
  const initialPresentationId = currentPresentationId ?? presentations?.[0]?.id
  const classify = Boolean(withSin && item.isCustomItem)
  const classification = classify ? resolverItemSin(unit, fiscal) : undefined
  const legacyUnit = !item.clasificacionSin && unit === (item.unidadMedida ?? '') &&
    fiscal.sector === 1 && !fiscal.producto && fiscal.codigoUnidad == null
  const valid = !item.isCustomItem || Boolean(name.trim() && (!classify || classification || legacyUnit))
  const configured = presentationChange?.precioAplicado
    ?? precioSugerido({ factorUnidadBase: item.factorUnidadBase ?? 1, precios: item.presentacionId ? item.preciosPresentacion : undefined }, channel, basePrice) ?? 0
  // Elegir una presentación sustituye el precio anterior por el sugerido del canal.
  // Un ajuste manual posterior sí se conserva cuando cambia el canal comercial.
  const save = () => {
    if (!valid) return
    updateItem(item.id, { ...presentationChange, ...form, precioAplicado: appliedPrice, precioModificado: !presentationChange || appliedPrice !== configured, origenManual: true,
      ...(item.isCustomItem ? { nombre: name.trim(), unidadMedida: unit || undefined } : {}),
      ...(classify ? { clasificacionSin: classification } : {}),
    })
    onClose()
  }
  return <Modal title="Editar línea" titleIcon={FilePenLine} subtitle={item.nombre} onClose={onClose}
    className="commercial-modal seller-form-modal"><div className="modal-body form-grid">
    {item.isCustomItem && <label className="full">Descripción<input value={name} onChange={(event) => setName(event.target.value)} /></label>}
    {presentations && presentations.length > 1 && <label className="full">Presentación
      <select value={presentation?.id ?? initialPresentationId} onChange={(event) => {
        const chosen = presentations.find((option) => option.id === Number(event.target.value))
        if (!chosen) return
        setPresentation(chosen.id === initialPresentationId ? undefined : chosen)
        setPriceDraft(undefined)
      }}>
        {presentations.map((option) => <option key={option.id} value={option.id}>{option.nombre}</option>)}
      </select>
    </label>}
    <label>Cantidad<NumberField value={form.cantidad} min={1} allowDecimals={false} onCommit={(cantidad) => setForm({ ...form, cantidad })} /></label>
    {!item.isCustomItem && <label>Precio configurado<input value={`Bs ${configured.toFixed(2)}`} disabled /></label>}
    <label>Precio aplicado<NumberField value={appliedPrice} min={0} step={0.01} syncWhilePristine onCommit={(precio) => {
      if (precio !== appliedPrice) setPriceDraft(precio)
    }} /></label>
    <label>Descuento (%)<NumberField value={form.descuento} min={0} max={100} onCommit={(descuento) => setForm({ ...form, descuento })} /></label>
    {item.isCustomItem && <SellerUnitPicker value={unit} onChange={(next) => {
      if (next === unit) return
      setUnit(next)
      setFiscal((current) => ({ ...current, codigoUnidad: undefined }))
    }} optional={!item.unidadMedida && !classify} />}
    {classify && <SellerItemFiscalFields unidad={unit} value={fiscal} onChange={setFiscal} />}
    {!item.isCustomItem && <label className="full">Ubicación de origen<select value={form.ubicacion} onChange={(e) => setForm({ ...form, ubicacion: e.target.value as 'Tienda' | 'Almacén' })}><option value="Tienda">Tienda</option><option value="Almacén">Almacén</option></select></label>}
    <label className="full">Motivo del cambio de precio<select value={form.motivoPrecio} onChange={(e) => setForm({ ...form, motivoPrecio: e.target.value })}><option value="">Sin cambio de precio</option><option>Promoción autorizada</option><option>Precio acordado</option><option>Producto con detalle</option></select></label>
    <label className="full">Observación<textarea rows={3} placeholder="Añadir una nota a esta línea..." value={form.observacion} onChange={(e) => setForm({ ...form, observacion: e.target.value })} /></label>
  </div><footer className="modal-actions">
    {canRemove && <button type="button" className="danger-button" onClick={() => { removeItem(item.id); onClose() }}><Trash2 aria-hidden /> Eliminar ítem</button>}
    <button className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button" disabled={!valid} onClick={save}>Guardar cambios</button></footer></Modal>
}
