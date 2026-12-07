import { useRef, type ReactNode } from 'react'
import { ChevronDown, HandCoins, Plus, ScanBarcode, Search, ShoppingCart, WalletCards } from 'lucide-react'
import { ProductCatalog } from './ProductCatalog'
import { SalesChannelTabs } from './SalesChannelTabs'

export function DesktopSale({ search, setSearch, category, setCategory, cashOpen, onOpenCash, onNew, newBlocked, onRegistrarPago, cart }: {
  search: string
  setSearch: (search: string) => void
  category: string
  setCategory: (category: string) => void
  cashOpen: boolean
  onOpenCash: () => void
  onNew: () => void
  newBlocked: boolean
  onRegistrarPago: () => void
  cart: ReactNode
}) {
  const searchRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDetailsElement>(null)
  const menuButton = useRef<HTMLElement>(null)
  return <main className="seller-sale">
    <header className="seller-sale-hero">
      <div><h1>Venta</h1><p>Catálogo de tienda y cobro de mostrador.</p></div>
      <div className="seller-sale-actions">
        <button type="button" className="seller-tablet-cart-link" aria-label="Ver carrito" title="Ver carrito"
          onClick={() => document.getElementById('seller-sale-cart')?.focus()}>
          <ShoppingCart size={18} aria-hidden />
        </button>
        <button type="button" className="seller-cash-state" data-open={cashOpen} onClick={onOpenCash}>
          <WalletCards size={14} aria-hidden />{cashOpen ? 'Caja abierta' : 'Caja cerrada'}
        </button>
        <div className="seller-sale-operation" role="group" aria-label="Acciones de operación">
          <button type="button" className="seller-start-sale" disabled={newBlocked}
            title="Mayús + clic para registrar pago"
            onClick={(event) => { if (event.shiftKey) onRegistrarPago(); else onNew() }}
          ><Plus size={16} aria-hidden /> Nueva operación</button>
          <details ref={menuRef} className="seller-action-disclosure" onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
          }} onKeyDown={(event) => {
            if (event.key === 'Escape' && event.currentTarget.open) {
              event.preventDefault()
              event.currentTarget.open = false
              menuButton.current?.focus()
            }
          }}>
            <summary ref={menuButton} aria-label="Más acciones de operación"><ChevronDown size={16} aria-hidden /></summary>
            <div className="seller-action-options">
              <button type="button" onClick={() => {
                if (menuRef.current) menuRef.current.open = false
                menuButton.current?.focus()
                onRegistrarPago()
              }}><HandCoins size={16} aria-hidden /> Registrar pago</button>
            </div>
          </details>
        </div>
      </div>
    </header>
    <div className="seller-sale-grid">
      <section className="catalog" aria-label="Catálogo de venta">
        <ProductCatalog search={search} category={category} setCategory={setCategory} desktopHeader={(cantidad) => <>
          <header className="seller-catalog-head">
            <h2>Catálogo</h2>
            <div><span aria-live="polite">{cantidad} {cantidad === 1 ? 'producto' : 'productos'}</span><SalesChannelTabs compact /></div>
          </header>
          <div className="seller-catalog-search">
            <label className="global-search"><Search size={17} aria-hidden />
              <input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') { event.preventDefault(); setSearch(''); event.currentTarget.blur() }
                }} placeholder="Buscar producto, SKU o código" aria-label="Buscar productos" />
              <kbd>F2</kbd>
            </label>
            <button type="button" className="seller-scan" onClick={() => searchRef.current?.focus()} aria-label="Escanear código de barras">
              <ScanBarcode size={17} aria-hidden /><span>Código de barras</span>
            </button>
          </div>
        </>} />
      </section>
      {cart}
    </div>
  </main>
}
