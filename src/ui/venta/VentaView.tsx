import { useRef, type MouseEvent, type Ref } from 'react'
import { HandCoins, Plus, Wallet } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { SplitButton } from '../primitives/SplitButton'
import { money, plural } from '../format'
import { CatalogPanel, type CatalogPanelProps } from './CatalogPanel'
import { CART_MODES, CartPanel, type CartPanelProps } from './CartPanel'
import s from './VentaView.module.css'

export { CatalogPanel, CatalogGroupHeading, CatalogRow } from './CatalogPanel'
export type { CatalogPanelProps } from './CatalogPanel'
export { CartPanel, CartLine, CART_MODES } from './CartPanel'
export type { CartPanelProps, CartLineProps } from './CartPanel'
export { ProductCard } from './ProductCard'
export type { ProductCardProps } from './ProductCard'
export { CheckoutDialog } from './CheckoutDialog'
export type { CheckoutDialogProps } from './CheckoutDialog'

export interface VentaViewProps {
  /** «Caja 01 abierta». Sin turno: pasar `cashOpen: false` y se muestra el botón para ir a Caja. */
  shiftLabel: string
  cashOpen: boolean
  onOpenCash: () => void
  onNewSale: () => void
  onRegisterPayment: () => void
  newSaleDisabled?: boolean
  catalog: CatalogPanelProps
  cart: CartPanelProps
  searchRef?: Ref<HTMLInputElement>
}

/**
 * Pantalla Venta completa (sin el marco). Va dentro de <SellerShell active="Venta">.
 */
export function VentaView({ shiftLabel, cashOpen, onOpenCash, onNewSale, onRegisterPayment, newSaleDisabled, catalog, cart, searchRef }: VentaViewProps) {
  const cartRef = useRef<HTMLElement>(null)
  const units = cart.lines.reduce((sum, line) => sum + line.quantity, 0)
  const mode = CART_MODES[cart.mode]
  const MobileIcon = mode.icon
  const showMobileBar = units > 0 || cart.mode !== 'sale'

  return (
    <>
      <div className={s.head}>
      <PageHeader title="Venta" description="Catálogo de tienda y cobro de mostrador." actions={<>
        {cashOpen
          ? <Badge tone="green" icon={Wallet}>{shiftLabel}</Badge>
          : <Button variant="soft" icon={Wallet} onClick={onOpenCash}>Abrir caja</Button>}
        <SplitButton
          main={{ icon: Plus, children: 'Nueva operación', size: 'lg', disabled: newSaleDisabled, title: 'Mayús + clic para registrar pago',
            onClick: (e: MouseEvent) => (e.shiftKey ? onRegisterPayment() : onNewSale()) }}
          wideTrigger
          menuLabel="Opciones de nueva operación"
          note="Mayús + clic en Nueva operación"
          items={[{ key: 'payment', label: 'Registrar pago', icon: HandCoins, onSelect: onRegisterPayment }]}
        />
      </>} />
      </div>

      <div className={s.layout}>
        <CatalogPanel ref={searchRef} {...catalog} />
        <CartPanel ref={cartRef} {...cart} />
      </div>

      {showMobileBar && (
        <Button className={s.mobileCart} data-mode={cart.mode} variant="primary" size="xl" spread
          onClick={() => cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          trailing={<strong className="sx-num">{cart.mode === 'transfer' ? plural(units, 'unidad') : money(cart.summary.total)}</strong>}>
          <MobileIcon aria-hidden />
          {cart.mode === 'transfer' ? 'Ver traslado' : `${cart.mode === 'vtd' ? 'Ver VTD' : 'Ver carrito'} · ${units}`}
        </Button>
      )}
    </>
  )
}
