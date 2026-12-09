import { useRef, type MouseEvent, type ReactNode, type Ref } from 'react'
import { HandCoins, Plus, ScanBarcode, Search, Wallet } from 'lucide-react'
import { Button } from '../primitives/Button'
import { SplitButton } from '../primitives/SplitButton'
import { money, plural } from '../format'
import { CatalogPanel, type CatalogPanelProps } from './CatalogPanel'
import { CART_MODES, CartPanel, type CartPanelProps } from './CartPanel'
import s from './VentaView.module.css'

export { CatalogPanel, CatalogGroupHeading, CatalogRow } from './CatalogPanel'
export type { CatalogPanelProps } from './CatalogPanel'
export { CartPanel, CartLine, CART_MODES, CheckoutButton, cartFooterClass } from './CartPanel'
export type { CartPanelProps, CartLineProps } from './CartPanel'
export { ProductCard } from './ProductCard'
export type { ProductCardProps } from './ProductCard'
export { CheckoutDialog } from './CheckoutDialog'
export type { CheckoutDialogProps } from './CheckoutDialog'
export { SideTab, SidePopover } from './SideTab'
export type { SideTabProps, SidePopoverProps } from './SideTab'

export interface VentaViewProps {
  /** «Caja 01 abierta · 08:02». Sin turno: pasar `cashOpen: false` y se muestra el botón para ir a Caja. */
  shiftLabel: string
  cashOpen: boolean
  onOpenCash: () => void
  onNewSale: () => void
  onRegisterPayment: () => void
  newSaleDisabled?: boolean
  catalog: CatalogPanelProps
  cart: CartPanelProps
  searchRef?: Ref<HTMLInputElement>
  /** Va en la barra superior, antes del estado de caja (campana de arqueos). */
  headerExtra?: ReactNode
}

/**
 * Pantalla Venta completa: barra superior (búsqueda, caja, nueva operación), catálogo y carrito.
 * Ocupa todo el alto de la ventana; el catálogo y las líneas del carrito tienen su propio scroll.
 * Va dentro de <SellerShell active="Venta" flush hideTop>.
 */
export function VentaView({ shiftLabel, cashOpen, onOpenCash, onNewSale, onRegisterPayment, newSaleDisabled, catalog, cart, searchRef, headerExtra }: VentaViewProps) {
  const cartRef = useRef<HTMLElement>(null)
  const units = cart.lines.reduce((sum, line) => sum + line.quantity, 0)
  const mode = CART_MODES[cart.mode]
  const MobileIcon = mode.icon
  const showMobileBar = units > 0 || cart.mode !== 'sale'
  const { search, onSearch, onScan, searchProps } = catalog

  return (
    <main className={s.screen}>
      <header className={s.top}>
        <h1 className={s.title}>Venta</h1>
        <label className={s.search}>
          <Search aria-hidden />
          <input ref={searchRef} type="search" value={search} onChange={(e) => onSearch(e.target.value)}
            placeholder="Buscar producto, SKU o código…" aria-label="Buscar producto, SKU o código" {...searchProps} />
          <kbd>F2</kbd>
          <button type="button" className={s.scan} aria-label="Buscar por código de barras" title="Código de barras" onClick={onScan}><ScanBarcode aria-hidden /></button>
        </label>
        <span className={s.grow} />
        {headerExtra}
        {cashOpen
          ? <span className={s.cash}><span className={s.cashDot} aria-hidden />{shiftLabel}</span>
          : <Button variant="soft" icon={Wallet} onClick={onOpenCash}>Abrir caja</Button>}
        <SplitButton
          className={s.newOp}
          main={{ icon: Plus, children: 'Nueva operación', disabled: newSaleDisabled, title: 'Mayús + clic para registrar pago',
            onClick: (e: MouseEvent) => (e.shiftKey ? onRegisterPayment() : onNewSale()) }}
          menuLabel="Opciones de nueva operación"
          note="Atajo · Mayús + clic en Nueva operación"
          items={[{ key: 'payment', label: 'Registrar pago', icon: HandCoins, onSelect: onRegisterPayment }]}
        />
      </header>

      <div className={s.layout}>
        <CatalogPanel {...catalog} />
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
    </main>
  )
}
