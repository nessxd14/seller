import { Check, FilePenLine, Store, Trash2, Warehouse } from 'lucide-react'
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
import { ventaLineTotalCents } from '../domain/sales/ventaPricing'
import d from './sale/KitDialogs.module.css'

const MOTIVOS = ['Promoción autorizada', 'Precio acordado', 'Producto con detalle']
const bs = (value: number) => 'Bs ' + value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function EditCartItemModal({ item, presentations, currentPresentationId, onClose, canRemove = false, withSin = false, stock, vtd = false }: {
  item: CartItem
  /** Unidades disponibles en cada origen (tarjetas «Sale de»). */
  stock?: { tienda: number; almacen: number }
  /** La línea de Almacén es una VTD (venta retail con VTD por línea). */
  vtd?: boolean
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
  const lineCents = ventaLineTotalCents({ ...item, ...form, precioAplicado: appliedPrice })
  const changed = Math.round(appliedPrice * 100) !== Math.round(configured * 100)
  const presentationPrice = (option: PresentacionVenta) => cambioPresentacionVenta(option, channel, basePrice)?.precioAplicado
  const selectedPresentationId = presentation?.id ?? initialPresentationId
  const choosePresentation = (option: PresentacionVenta) => { setPresentation(option.id === initialPresentationId ? undefined : option); setPriceDraft(undefined) }
  const imageUrl = item.imagenMiniaturaUrl ?? item.imagenUrl
  return <Modal title={item.nombre} onClose={onClose} className={d.modal}
    headerContent={<div className={d.row}>
      <span className={d.thumb}>{imageUrl ? <img src={imageUrl} alt="" /> : <FilePenLine aria-hidden />}</span>
      <div><div className={d.eyebrow}>EDITAR LÍNEA</div><h2>{item.nombre}</h2></div>
    </div>}>
    <div className={d.body}>
      {item.isCustomItem && <label className={d.field}>Descripción<input value={name} onChange={(event) => setName(event.target.value)} /></label>}
      {presentations && presentations.length > 1 && <div>
        <div className={d.label}>Presentación</div>
        <div role="radiogroup" aria-label="Presentación" className={d.tiles} style={{ gridTemplateColumns: `repeat(${Math.min(presentations.length, 3)}, minmax(0, 1fr))` }}>
          {presentations.map((option) => {
            const price = presentationPrice(option)
            return <button key={option.id} type="button" role="radio" aria-checked={option.id === selectedPresentationId} className={d.tile} onClick={() => choosePresentation(option)}>
              <b>{option.nombre}</b>{price != null && <small className="sx-num">{bs(price)}</small>}
            </button>
          })}
        </div>
      </div>}
      <div className={d.three}>
        <div className={d.field}>Cantidad
          <div className={d.stepper}>
            <button type="button" aria-label="Quitar uno" onClick={() => setForm({ ...form, cantidad: Math.max(1, form.cantidad - 1) })}>−</button>
            <NumberField value={form.cantidad} min={1} allowDecimals={false} ariaLabel="Cantidad" onCommit={(cantidad) => setForm({ ...form, cantidad })} />
            <button type="button" aria-label="Agregar uno" onClick={() => setForm({ ...form, cantidad: form.cantidad + 1 })}>+</button>
          </div>
        </div>
        <label className={d.field}>Precio aplicado (Bs)<NumberField value={appliedPrice} min={0} step={0.01} syncWhilePristine onCommit={(precio) => {
          if (precio !== appliedPrice) setPriceDraft(precio)
        }} /></label>
        <label className={d.field}>Descuento (%)<NumberField value={form.descuento} min={0} max={100} onCommit={(descuento) => setForm({ ...form, descuento })} /></label>
      </div>
      {!item.isCustomItem && <div className={d.row} style={{ marginTop: -8, fontSize: 12 }}>
        <span className={d.muted}>Precio configurado <b style={{ color: '#142033' }}>{bs(configured)}</b></span>
        {changed && <span className={d.pill}>Precio modificado</span>}
        <span className={d.grow} />
        {changed && <button type="button" className={d.link} onClick={() => setPriceDraft(configured)}>Restablecer</button>}
      </div>}
      {changed && <div>
        <div className={d.label}>Motivo del cambio de precio</div>
        <div className={d.chips}>
          {MOTIVOS.map((motivo) => <button key={motivo} type="button" aria-pressed={form.motivoPrecio === motivo} className={`${d.chip} ${d.chipAmber}`}
            onClick={() => setForm({ ...form, motivoPrecio: form.motivoPrecio === motivo ? '' : motivo })}>{motivo}</button>)}
        </div>
      </div>}
      {item.isCustomItem && <div className="app-shell pos-root seller-shell module-mode" data-seller-legacy=""><div className="feature-page"><div className="form-grid seller-form-fields">
        <SellerUnitPicker value={unit} onChange={(next) => {
          if (next === unit) return
          setUnit(next)
          setFiscal((current) => ({ ...current, codigoUnidad: undefined }))
        }} optional={!item.unidadMedida && !classify} />
        {classify && <SellerItemFiscalFields unidad={unit} value={fiscal} onChange={setFiscal} />}
      </div></div></div>}
      {!item.isCustomItem && <div>
        <div className={d.label}>Sale de</div>
        <div role="radiogroup" aria-label="Ubicación de origen" className={d.tiles} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          {(['Tienda', 'Almacén'] as const).map((ubicacion) => {
            const Icon = ubicacion === 'Tienda' ? Store : Warehouse
            const disponible = stock ? (ubicacion === 'Tienda' ? stock.tienda : stock.almacen) : undefined
            return <button key={ubicacion} type="button" role="radio" aria-checked={form.ubicacion === ubicacion}
              className={`${d.tile} ${d.tileLeft} ${ubicacion === 'Almacén' ? d.tileGreen : ''}`} style={{ flexDirection: 'row', justifyContent: 'flex-start', gap: 10, padding: '0 14px' }}
              onClick={() => setForm({ ...form, ubicacion })}>
              <Icon aria-hidden /><span><b style={{ display: 'block', fontSize: 13 }}>{ubicacion === 'Almacén' ? (vtd ? 'Almacén · VTD' : 'Almacén') : 'Tienda'}</b>
                {disponible != null && <small>{disponible} disponibles</small>}</span>
            </button>
          })}
        </div>
      </div>}
      <label className={d.field}><span>Observación <span className={d.opt}>opcional · sale en el ticket</span></span><textarea rows={2} placeholder="Añadir una nota a esta línea…" value={form.observacion} onChange={(e) => setForm({ ...form, observacion: e.target.value })} /></label>
      <div className={d.navy}><span>{form.cantidad} × {bs(appliedPrice)}{form.descuento ? ` − ${form.descuento} %` : ''}</span><strong className="sx-num">{bs(lineCents / 100)}</strong></div>
    </div>
    <footer className={d.foot}>
      {canRemove && <button type="button" className={d.danger} aria-label="Eliminar ítem" title="Eliminar ítem" onClick={() => { removeItem(item.id); onClose() }}><Trash2 aria-hidden /></button>}
      <button type="button" className={d.btn} onClick={onClose}>Cancelar</button>
      <button type="button" className={d.primary} disabled={!valid} onClick={save}><Check aria-hidden />Guardar cambios</button>
    </footer>
  </Modal>
}
