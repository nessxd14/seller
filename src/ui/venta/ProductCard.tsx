import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { ArrowLeftRight, Package, Plus, ShoppingCart, Store, Warehouse } from 'lucide-react'
import { Button } from '../primitives/Button'
import { SplitButton } from '../primitives/SplitButton'
import { cx, money } from '../format'
import type { CartMode, CatalogProduct, LineOrigin } from './types'
import s from './ProductCard.module.css'

/** Mismos estados y colores que el catálogo de Almacén (ESTADOS_STOCK). */
const STOCK = {
  both: { label: 'En ambos', rgb: '22,163,74', text: '#15803d', breath: '5.5s', ping: false },
  warehouse: { label: 'Solo almacén', rgb: '37,99,235', text: '#1d4ed8', breath: '4.5s', ping: false },
  shop: { label: 'Sin reserva', rgb: '234,88,12', text: '#c2410c', breath: '3s', ping: true },
  none: { label: 'Sin existencias', rgb: '220,38,38', text: '#b91c1c', breath: '2.2s', ping: true },
  pending: { label: 'Consultando…', rgb: '100,116,139', text: '#526279', breath: '4.5s', ping: false },
} as const

export interface ProductCardProps {
  product: CatalogProduct
  mode: CartMode
  onAdd: (productId: string, origin: LineOrigin) => void
  /** Botones sobre la foto (ficha, agrandar imagen). */
  corner?: ReactNode
  /** Posición en la grilla: escalona la entrada. */
  index?: number
}

export function ProductCard({ product: p, mode, onAdd, corner, index = 0 }: ProductCardProps) {
  const place = p.stockPending ? 'pending' : p.shopStock > 0 ? (p.warehouseStock > 0 ? 'both' : 'shop') : p.warehouseStock > 0 ? 'warehouse' : 'none'
  const st = STOCK[place]
  const style = { '--rgb': st.rgb, '--state-text': st.text, '--breath': st.breath, animationDelay: `${Math.min(index * 45, 400)}ms` } as CSSProperties
  const inCartLabel = mode === 'transfer' ? 'En traslado' : 'En carrito'
  const dot = (n: number) => cx(s.dot, (p.stockPending || n <= 0) && s.hollow)

  return (
    <article className={s.card} data-stock={place} style={style}>
      <div aria-hidden className={s.glow} />
      <div className={s.photo}>
        {p.imageUrl ? <img className={cx(s.image, place === 'none' && s.faded)} src={p.imageUrl} alt="" loading="lazy" /> : <Package className={s.placeholder} aria-hidden />}
        {corner && <div className={s.corner}>{corner}</div>}
        {p.inCart ? <span className={s.inCart}><ShoppingCart aria-hidden />{inCartLabel} · {p.inCart}</span> : null}
        {p.inVtd && mode !== 'transfer' ? <span className={cx(s.inCart, s.inVtd)} aria-label={`VTD × ${p.inVtd}`}><Warehouse aria-hidden />VTD · {p.inVtd}</span> : null}
        <span className={s.state}>
          <span className={s.stateDot}>{st.ping && <span className={s.ping} />}<span /></span>{st.label}
        </span>
      </div>
      <div className={s.body}>
        <div>
          <h3>{p.name}</h3>
          <small>{[p.detail, p.sku].filter(Boolean).join(' · ')}</small>
        </div>
        <span className={s.branches}>
          <span><span className={dot(p.shopStock)} />Tienda <b className="sx-num">{p.stockPending ? '—' : p.shopStock}</b></span>
          <span><span className={dot(p.warehouseStock)} />Almacén <b className="sx-num">{p.stockPending ? '—' : p.warehouseStock}</b></span>
        </span>
        {mode === 'transfer'
          ? <small className={s.originNote}>{p.originStockLabel}</small>
          : <span className={s.priceRow}><strong className={cx(s.price, 'sx-num')}>{money(p.price)}</strong>{p.priceNote && <small>{p.priceNote}</small>}</span>}
        <AddControl product={p} mode={mode} onAdd={onAdd} />
      </div>
    </article>
  )
}

function AddControl({ product: p, mode, onAdd }: ProductCardProps) {
  if (mode === 'transfer') {
    return <Button className={cx(s.addBtn, s.transfer)} icon={ArrowLeftRight} aria-label={`Agregar ${p.name} al traslado`} onClick={() => onAdd(p.id, 'transfer')}>Agregar</Button>
  }
  if (mode === 'vtd') {
    return <Button className={cx(s.addBtn, s.vtd)} icon={Warehouse} disabled={!p.canAddVtd} aria-label={`Agregar VTD de ${p.name}`} onClick={() => onAdd(p.id, 'warehouse')}>Agregar VTD</Button>
  }
  if (!p.canAddShop && !p.canAddVtd) return <Button className={cx(s.addBtn, s.blocked)} disabled>{p.blockedLabel ?? 'Sin stock'}</Button>
  if (!p.canAddVtd) return <Button className={s.addBtn} icon={Plus} aria-label={`Agregar ${p.name}`} onClick={() => onAdd(p.id, 'shop')}>Agregar</Button>
  if (!p.canAddShop) return <Button className={cx(s.addBtn, s.vtd)} icon={Warehouse} aria-label={`Agregar VTD de ${p.name}`} onClick={() => onAdd(p.id, 'warehouse')}>Agregar VTD</Button>

  // Mayús + clic en Agregar = VTD (atajo del mostrador).
  const addMain = (event: MouseEvent) => onAdd(p.id, event.shiftKey ? 'warehouse' : 'shop')
  return (
    <SplitButton
      className={s.split}
      main={{ icon: Plus, children: 'Agregar', 'aria-label': `Agregar ${p.name}`, title: 'Mayús + clic para agregar como VTD', onClick: addMain }}
      menuLabel={`Elegir origen para ${p.name}`}
      note="Atajo VTD · Mayús + clic en Agregar"
      items={[
        { key: 'shop', label: 'Agregar desde Tienda', icon: Store, onSelect: () => onAdd(p.id, 'shop') },
        { key: 'vtd', label: 'Agregar como VTD', icon: Warehouse, variant: 'vtd', onSelect: () => onAdd(p.id, 'warehouse') },
      ]}
    />
  )
}
