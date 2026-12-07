import { useEffect, useMemo, useRef, useState } from 'react'
import { VentaView, CheckoutDialog } from '../venta/VentaView'
import type { CartLineView, CartMode, CatalogProduct, CatalogTab, CheckoutMethod, LineAction, LineOrigin, PriceChannel, StockFilter } from '../venta/types'
import { money } from '../format'
import { DEMO_PRODUCTS, DEMO_SELLERS, type DemoProduct } from './data'

type Rows = Record<string, number>
const LOCATIONS = { warehouse: 'Almacén Central', shop: 'Tienda' } as const
const norm = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/**
 * Estado de demostración de Venta. Aquí vive la «lógica de juguete» que en el Seller real
 * ya resuelven PosContext, el catálogo y CartPanel. Sirve de ejemplo de cómo armar las
 * props de <VentaView>.
 */
export function VentaDemo({ notify, onOpenCash }: { notify: (m: string) => void; onOpenCash: () => void }) {
  const searchRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<CartMode>('sale')
  const [shop, setShop] = useState<Rows>({ 'CUA-A4-100': 2, 'PAP-CAR-75': 1 })
  const [vtd, setVtd] = useState<Rows>({})
  const [transfer, setTransfer] = useState<Rows>({})
  const [origin, setOrigin] = useState<'warehouse' | 'shop'>('warehouse')
  const [channel, setChannel] = useState<PriceChannel>('retail')
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState<CatalogTab>('all')
  const [stockFilter, setStockFilter] = useState<StockFilter>('')
  const [seller, setSeller] = useState('')
  const [customer, setCustomer] = useState<string | undefined>()
  const [flashKey, setFlashKey] = useState<string>()
  const [suspended, setSuspended] = useState(0)
  const [checkout, setCheckout] = useState(false)
  const [method, setMethod] = useState<CheckoutMethod['key']>('cash')
  const [received, setReceived] = useState('')

  const byId = (id: string) => DEMO_PRODUCTS.find((p) => p.id === id) as DemoProduct
  const consultation = channel !== 'retail'

  const products: CatalogProduct[] = useMemo(() => DEMO_PRODUCTS
    .filter((p) => tab === 'all' || p.frequent)
    .filter((p) => !stockFilter || (stockFilter === 'shop' ? p.shop > 0 : stockFilter === 'warehouse' ? p.shop === 0 && p.warehouse > 0 : p.shop + p.warehouse === 0))
    .filter((p) => norm([p.name, p.sku, p.code, p.detail].join(' ')).includes(norm(search)))
    .map((p) => {
      const canAddShop = !consultation && (shop[p.id] ?? 0) < p.shop
      const canAddVtd = !consultation && (vtd[p.id] ?? 0) < p.warehouse
      return {
        id: p.id, name: p.name, detail: p.detail, sku: p.sku, imageUrl: p.imageUrl, price: p.prices[channel],
        shopStock: p.shop, warehouseStock: p.warehouse,
        inCart: mode === 'transfer' ? transfer[p.id] : shop[p.id], inVtd: vtd[p.id],
        canAddShop, canAddVtd,
        blockedLabel: consultation ? 'Consulta' : p.shop || p.warehouse ? 'Sin unidades' : 'Sin stock',
        originStockLabel: `${p[origin]} en origen`,
      }
    }), [tab, stockFilter, search, consultation, shop, vtd, transfer, mode, channel, origin])

  const saleLines = (rows: Rows, from: LineOrigin): CartLineView[] => Object.entries(rows).filter(([, q]) => q > 0).map(([id, quantity]) => {
    const p = byId(id)
    const price = p.prices[from === 'warehouse' ? 'retail' : channel]
    return {
      key: `${from}:${id}`, name: p.name, detail: `${p.detail} · ${money(price)} c/u`, quantity, amount: price * quantity, origin: from,
      max: from === 'warehouse' ? p.warehouse : p.shop, originLabel: from === 'warehouse' ? 'VTD · Almacén' : undefined,
      canMove: !consultation && (from === 'warehouse' ? p.shop : p.warehouse) >= quantity,
    }
  })
  const transferLines: CartLineView[] = Object.entries(transfer).filter(([, q]) => q > 0).map(([id, quantity]) => {
    const p = byId(id)
    return { key: `transfer:${id}`, name: p.name, detail: `${p.sku} · ${p[origin]} en origen`, quantity, amount: 0, origin: 'transfer' }
  })
  const lines = mode === 'transfer' ? transferLines : mode === 'vtd' ? saleLines(vtd, 'warehouse') : [...saleLines(shop, 'shop'), ...saleLines(vtd, 'warehouse')]
  const payable = mode === 'transfer' ? [] : lines
  const subtotal = payable.reduce((sum, l) => sum + l.amount, 0)
  const hasVtd = Object.values(vtd).some(Boolean)
  const hasShop = Object.values(shop).some(Boolean)

  const rowsFor = (o: LineOrigin) => (o === 'transfer' ? [transfer, setTransfer] : o === 'warehouse' ? [vtd, setVtd] : [shop, setShop]) as [Rows, (r: Rows) => void]
  const setQty = (o: LineOrigin, id: string, q: number) => { const [rows, set] = rowsFor(o); const next = { ...rows }; if (q <= 0) delete next[id]; else next[id] = q; set(next) }
  const flash = (key: string) => { setFlashKey(undefined); requestAnimationFrame(() => setFlashKey(key)) }

  const add = (id: string, o: LineOrigin) => {
    const p = byId(id)
    setQty(o, id, (rowsFor(o)[0][id] ?? 0) + 1)
    flash(`${o}:${id}`)
    notify(p.name + (o === 'transfer' ? ' agregado al traslado.' : o === 'warehouse' ? ' marcado para VTD.' : ' agregado.'))
  }
  const lineAction = (key: string, action: LineAction) => {
    const [o, id] = key.split(':') as [LineOrigin, string]
    const q = rowsFor(o)[0][id] ?? 0
    if (action === 'remove') { setQty(o, id, 0); notify('Línea quitada.'); return }
    if (action === 'move') {
      const to: LineOrigin = o === 'warehouse' ? 'shop' : 'warehouse'
      setQty(o, id, 0); setQty(to, id, (rowsFor(to)[0][id] ?? 0) + q); flash(`${to}:${id}`)
      notify(to === 'warehouse' ? 'Línea pasada a VTD.' : 'Línea pasada a Tienda.')
      return
    }
    notify('Aquí abre el editor de línea (precio y presentación) del Seller.')
  }

  // Atajos del mostrador: F2 busca, F8 suspende, F9 cobra.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') { e.preventDefault(); searchRef.current?.focus() }
      if (e.key === 'F9' && subtotal > 0 && !consultation) { e.preventDefault(); setCheckout(true) }
      if (e.key === 'F8' && hasShop) { e.preventDefault(); setShop({}); setVtd({}); setSuspended((n) => n + 1); notify('Venta suspendida.') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [subtotal, consultation, hasShop, notify])

  const total = subtotal
  const change = Math.max(0, Math.round(Number(received || 0) * 100) - total)

  return (
    <>
      <VentaView
        searchRef={searchRef}
        shiftLabel="Caja 01 abierta" cashOpen onOpenCash={onOpenCash}
        onNewSale={() => { setShop({}); setVtd({}); setCustomer(undefined); setChannel('retail'); notify('Nueva venta.') }}
        onRegisterPayment={() => notify('Aquí abre «Registrar pago» (PagoModal).')}
        catalog={{
          mode, products, search, onSearch: setSearch, onScan: () => notify('Escáner de código de barras.'),
          tab, onTab: setTab, stockFilter, onStockFilter: setStockFilter, priceChannel: channel, onPriceChannel: setChannel,
          notice: consultation && mode !== 'transfer' ? 'Precios de consulta. La VTD y su carrito siguen en Retail.' : undefined,
          onAdd: add, onClearFilters: () => { setSearch(''); setTab('all'); setStockFilter('') },
        }}
        cart={{
          mode, onModeChange: setMode, lines, flashKey,
          onQuantity: (key, next) => { const [o, id] = key.split(':') as [LineOrigin, string]; setQty(o, id, next) },
          onLineAction: lineAction,
          customerName: customer, onCustomer: () => { setCustomer(customer ? undefined : 'U.E. Santa Ana'); notify(customer ? 'Cliente quitado.' : 'Cliente agregado.') },
          sellers: DEMO_SELLERS, seller, onSeller: setSeller,
          onAddCustom: () => notify('Aquí abre «Ítem personalizado».'),
          summary: { subtotal, discount: 0, total, totalLabel: 'Total' },
          modeNote: mode === 'vtd' ? 'Las cantidades de este modo se agregan desde Almacén Central.' : mode === 'transfer' ? 'Selecciona los productos que quieres solicitar para el traslado.' : undefined,
          status: consultation && mode === 'sale' ? 'Precios para cotización.' : undefined,
          checkoutLabel: mode === 'vtd' ? 'Cobrar VTD' : hasVtd ? (hasShop ? 'Cobrar todo' : 'Cobrar VTD') : 'Cobrar',
          checkoutDisabled: total === 0 || consultation, onCheckout: () => setCheckout(true),
          onSuspend: () => { setShop({}); setVtd({}); setSuspended((n) => n + 1); notify('Venta suspendida.') },
          onSaveDraft: () => notify('Borrador guardado.'), onRetakeDraft: () => notify('Abre la lista de borradores.'), draftsCount: 2,
          onPreview: () => notify('Ticket previo.'), suspendedCount: suspended,
          onRestoreSuspended: () => { setShop({ 'CUA-A4-100': 2 }); setSuspended((n) => n - 1); notify('Venta restaurada.') },
          vtdTicketLabel: hasVtd ? 'Solicitar a Almacén' : undefined, onVtdTicket: () => notify('Se genera el QR de la VTD para Almacén.'),
          route: { from: LOCATIONS[origin], to: LOCATIONS[origin === 'warehouse' ? 'shop' : 'warehouse'] },
          onReverseRoute: () => setOrigin(origin === 'warehouse' ? 'shop' : 'warehouse'),
          onReviewTransfer: () => notify('Solicitud de traslado lista para revisar.'),
        }}
      />
      <CheckoutDialog
        open={checkout} onClose={() => setCheckout(false)}
        title={mode === 'vtd' ? 'Cobrar VTD' : hasVtd ? 'Cobrar venta y VTD' : 'Cobrar venta'} subtitle={`Caja 01 · ${customer ?? 'Mostrador'}`}
        total={total}
        split={hasVtd && hasShop && mode === 'sale' ? { shop: saleLines(shop, 'shop').reduce((a, l) => a + l.amount, 0), vtd: saleLines(vtd, 'warehouse').reduce((a, l) => a + l.amount, 0) } : undefined}
        billing={customer ? { name: customer, document: 'NIT 0000000002' } : undefined}
        method={method} onMethod={setMethod} received={received} onReceived={setReceived} change={change}
        mixedFields={<p>Aquí van los campos de PagoMixtoFields (efectivo + digital).</p>}
        confirmDisabled={method === 'cash' && Math.round(Number(received || 0) * 100) < total}
        onConfirm={() => { setCheckout(false); setShop({}); setVtd({}); setReceived(''); notify(`Cobro registrado · ${money(total)}`) }}
      />
    </>
  )
}
