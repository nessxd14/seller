import type { MouseEvent, ReactNode } from 'react'
import { ArrowLeftRight, Package, Plus, Store, Warehouse } from 'lucide-react'
import { Badge } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { SplitButton } from '../primitives/SplitButton'
import { money } from '../format'
import type { CartMode, CatalogProduct, LineOrigin } from './types'
import s from './ProductCard.module.css'

const STOCK_NAME = { both: 'En ambos', shop: 'Solo tienda', warehouse: 'Solo almacén', none: 'Sin existencias' } as const

export interface ProductCardProps {
  product: CatalogProduct
  mode: CartMode
  onAdd: (productId: string, origin: LineOrigin) => void
  /** Botones sobre la foto (ficha, agrandar imagen). */
  corner?: ReactNode
}

export function ProductCard({ product: p, mode, onAdd, corner }: ProductCardProps) {
  const place = p.shopStock > 0 ? (p.warehouseStock > 0 ? 'both' : 'shop') : p.warehouseStock > 0 ? 'warehouse' : 'none'
  const inCartLabel = mode === 'transfer' ? 'En traslado' : 'En carrito'

  return (
    <article className={s.card} data-stock={p.stockPending ? undefined : place}>
      <div className={s.photo}>
        {p.imageUrl ? <img className={s.image} src={p.imageUrl} alt="" loading="lazy" /> : <Package className={s.placeholder} aria-hidden />}
        {!p.stockPending && <Badge className={s.stockBadge}>{STOCK_NAME[place]}</Badge>}
        {corner && <div className={s.corner}>{corner}</div>}
        {p.inCart ? <Badge tone="white" className={s.cartBadge}>{inCartLabel} × {p.inCart}</Badge> : null}
        {p.inVtd && mode !== 'transfer' ? <Badge className={s.vtdBadge} icon={Warehouse} aria-label={`VTD × ${p.inVtd}`}>× {p.inVtd}</Badge> : null}
      </div>
      <div className={s.body}>
        <div><h3>{p.name}</h3><small>{[p.detail, p.sku].filter(Boolean).join(' · ')}</small></div>
        <div className={s.stock}>
          <Badge dot compact tone={p.shopStock ? 'green' : 'neutral'}>Tienda {p.stockPending ? '—' : p.shopStock}</Badge>
          <Badge dot compact tone={p.warehouseStock ? 'blue' : 'neutral'}>Almacén {p.stockPending ? '—' : p.warehouseStock}</Badge>
        </div>
        <div className={s.end}>
          {mode === 'transfer'
            ? <small>{p.originStockLabel}</small>
            : <span><strong className={`${s.price} sx-num`}>{money(p.price)}</strong>{p.priceNote && <small>{p.priceNote}</small>}</span>}
          <AddControl product={p} mode={mode} onAdd={onAdd} />
        </div>
      </div>
    </article>
  )
}

function AddControl({ product: p, mode, onAdd }: ProductCardProps) {
  if (mode === 'transfer') {
    return <Button size="sm" variant="transfer" icon={ArrowLeftRight} aria-label={`Agregar ${p.name} al traslado`} onClick={() => onAdd(p.id, 'transfer')}>Agregar</Button>
  }
  if (mode === 'vtd') {
    return <Button size="sm" variant="vtd" icon={Warehouse} disabled={!p.canAddVtd} aria-label={`Agregar VTD de ${p.name}`} onClick={() => onAdd(p.id, 'warehouse')}>Agregar VTD</Button>
  }
  if (!p.canAddShop && !p.canAddVtd) return <Button size="sm" icon={Plus} disabled>{p.blockedLabel ?? 'Sin stock'}</Button>
  if (!p.canAddVtd) return <Button size="sm" className={s.add} icon={Plus} aria-label={`Agregar ${p.name}`} onClick={() => onAdd(p.id, 'shop')}>Agregar</Button>
  if (!p.canAddShop) return <Button size="sm" variant="vtd" icon={Warehouse} aria-label={`Agregar VTD de ${p.name}`} onClick={() => onAdd(p.id, 'warehouse')}>Agregar VTD</Button>

  // Mayús + clic en Agregar = VTD (atajo del mostrador).
  const addMain = (event: MouseEvent) => onAdd(p.id, event.shiftKey ? 'warehouse' : 'shop')
  return (
    <SplitButton
      main={{ size: 'sm', icon: Plus, className: s.add, children: 'Agregar', 'aria-label': `Agregar ${p.name}`, title: 'Mayús + clic para agregar como VTD', onClick: addMain }}
      triggerVariant="soft"
      menuLabel={`Elegir origen para ${p.name}`}
      note="Atajo VTD · Mayús + clic en Agregar"
      items={[
        { key: 'shop', label: 'Agregar desde Tienda', icon: Store, onSelect: () => onAdd(p.id, 'shop') },
        { key: 'vtd', label: 'Agregar como VTD', icon: Warehouse, variant: 'vtd', onSelect: () => onAdd(p.id, 'warehouse') },
      ]}
    />
  )
}
