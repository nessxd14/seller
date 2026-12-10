import { lazy, Suspense, useEffect, useState } from 'react'
import { PosProvider, usePos } from '../context/PosContext'
import { CajaAlmacenProvider } from '../context/CajaAlmacenContext'
import { CashSessionProvider, useCashSession } from '../context/CashSessionContext'
import { useTrabajoEnCurso } from '../context/trabajoEnCurso'
import { AvisoVersionNueva } from '../components/AvisoVersionNueva'
import { AvisoCatalogoDesactualizado } from '../components/AvisoCatalogoDesactualizado'
import { CartPanel } from '../components/CartPanel'
import { PosHeader } from '../components/PosHeader'
import { PagoModal } from '../components/PagoModal'
import { PosSidebar } from '../components/PosSidebar'
import { KitShell } from '../components/KitShell'
import { DesktopSale } from '../components/DesktopSale'
import { DesktopSaleKit } from '../components/DesktopSaleKit'
import { posSearchInput } from '../lib/focusPosSearch'
import { QuotationsPage } from '../features/quotations/QuotationsPage'
import { QuotationsPageKit } from '../features/quotations/QuotationsPageKit'
import { OrdersPage } from '../features/orders/OrdersPage'
import { OrdersPageKit } from '../features/orders/OrdersPageKit'
import { CustomersPage } from '../features/customers/CustomersPage'
import { CustomersPageKit } from '../features/customers/CustomersPageKit'
import { PagosPage, type ClientePagos } from '../features/pagos/PagosPage'
import { puedeVerPagos } from '../domain/pagos/historialPagos'
import { CashPage } from '../features/cash/CashPage'
import { CashPageKit } from '../features/cash/CashPageKit'
import { SuspendedSalesPage, type SuspendedSale } from '../features/suspended-sales/SuspendedSalesPage'
import { SuspendedSalesPageKit } from '../features/suspended-sales/SuspendedSalesPageKit'
import { removeSuspendedSale } from '../infrastructure/local/suspendedSales'
import { ShortcutsModal } from '../components/ShortcutsModal'
import { parseQuantityScan } from '../domain/sales/scanQuantity'
import { resolveActiveLineId } from '../domain/sales/activeLine'
import { ProductsPage } from '../features/products/ProductsPage'
import { ProductsPageKit } from '../features/products/ProductsPageKit'
import { InventoryPage } from '../features/inventory/InventoryPage'
import { InventoryPageKit } from '../features/inventory/InventoryPageKit'
import { TransfersPage, type PendingTransferRequest } from '../features/transfers/TransfersPage'
import { TransfersPageKit } from '../features/transfers/TransfersPageKit'
import { VentaDirectaPage } from '../features/venta-directa/VentaDirectaPage'
import { VentaDirectaPageKit } from '../features/venta-directa/VentaDirectaPageKit'
import { BorradoresPage } from '../features/borradores/BorradoresPage'
import { BorradoresPageKit } from '../features/borradores/BorradoresPageKit'
import { ConfigPage } from '../features/settings/ConfigPage'
import { ConfigPageKit } from '../features/settings/ConfigPageKit'
import { ReportsPage } from '../features/reports/ReportsPage'
import { ReportsPageKit } from '../features/reports/ReportsPageKit'
import { ComisionesPage } from '../features/comisiones/ComisionesPage'
import { featureFlags } from '../config/featureFlags'
import { products } from '../data/products'
import { productRepository as supabaseProductRepository } from '../infrastructure/supabase/ProductRepository.supabase'
import { loadEmpresaConfig } from '../config/empresaStore'
import { AmbiguousScanPicker } from '../components/AmbiguousScanPicker'
import { AuthDevSelector } from '../features/auth/AuthDevSelector'
import { LoginScreen } from '../features/auth/LoginScreen'
import { IntegrationState } from '../features/integration/IntegrationState'
import { hasPermission, type AuthSession } from '../application/auth/AuthSessionProvider'
import { authSessionProvider, pedidoVendedorService } from '../infrastructure/services'
import { supabaseAuthSessionProvider } from '../infrastructure/supabase/SupabaseAuthSessionProvider'
import { catalogoLocal, INTERVALO_SYNC_CATALOGO_MS } from '../infrastructure/supabase/CatalogoLocal.supabase'
import { createRefreshGate } from '../hooks/refreshGate'
import type { QuoteDraft } from '../application/shared/models'
import { pantallaClientePath, parseRoute, pisoPath } from '../router/appRoute'
import { navigate as navigateTo } from '../router/history'
import { PedidoVendedorCobro } from '../features/caja-pedidos/PedidoVendedorCobro'
import { parsearCodigoPedido } from '../domain/sales/pedidoCaja'
import { useRoute } from '../router/useRoute'
import { presentacionAlAgregar } from '../lib/presentacionAlAgregar'
import { useEsCelular } from '../mobile/useEsCelular'
import { activarModoTienda, leerModoTienda } from '../domain/piso/modoTienda'
import type { Modulo } from '../mobile/navegacionMovil'
import { PantallaClienteProvider } from '../features/pantalla/PantallaClienteContext'
import { usePantallaClienteEmisor } from '../features/pantalla/usePantallaClienteEmisor'

// Piso (teléfono del vendedor): carga diferida para que el escáner y su código no entren al bundle del POS de escritorio.
const PedidoPisoApp = lazy(() => import('../features/piso/PedidoPisoApp').then((m) => ({ default: m.PedidoPisoApp })))
// Pantalla del cliente (tablet con rol `pantalla`): carga diferida, su código y su CSS solo llegan a la tablet.
const PantallaClientePage = lazy(() => import('../features/pantalla/PantallaClientePage').then((m) => ({ default: m.PantallaClientePage })))
// Versión celular (< 768 px): carga diferida, así su código y su CSS nunca llegan a la computadora.
const SellerMovil = lazy(() => import('../mobile/SellerMovil').then((m) => ({ default: m.SellerMovil })))
const VentaMovil = lazy(() => import('../mobile/SellerMovil').then((m) => ({ default: m.VentaMovil })))


// TAREA 3: mapa explícito de permiso por módulo — antes cualquier módulo no listado en la
// cadena de ternarios caía en `true` implícito, dejando Productos/Inventario/Traslados/
// Reportes/Configuración abiertos a cualquier rol. Los módulos que sí quedan abiertos a
// cualquier sesión activa (Suspendidas, Clientes, Productos, Inventario, Reportes) están
// deliberadamente fuera de este mapa: son de consulta y el equipo es de 5 personas.
const PERMISOS_MODULO: Record<string, (s: AuthSession | null) => boolean> = {
  'Venta': (s) => hasPermission(s, 'retail_sale') || hasPermission(s, 'wholesale_sale'),
  'Cotizaciones': (s) => hasPermission(s, 'quotes_write') || s?.user.role === 'auditor',
  'Pedidos': (s) => hasPermission(s, 'orders_view'),
  'Caja': (s) => hasPermission(s, 'cash_own') || hasPermission(s, 'cash_supervise'),
  'Traslados': (s) => hasPermission(s, 'orders_dispatch') || hasPermission(s, 'retail_sale'),
  // Brief VTD: la venta directa es retail-only (abrir_venta la rechaza para institución/
  // corporativo/mayorista) — mismo permiso que la venta de mostrador.
  'Venta Directa': (s) => hasPermission(s, 'retail_sale'),
  'Configuración': (s) => hasPermission(s, 'admin'),
  // Solo lectura. El reponedor y el vendedor de piso viven en /piso y nunca llegan acá.
  'Pagos': (s) => !!s?.user.active && puedeVerPagos(s.user.role),
}

function PosContent() {
  const { warehouseLocked } = usePos()
  const { pedidoEnCarrito, setPedidoEnCarrito, operationId, vtdsEnCarrito, newOperation, cart, loadSuspendedSale, addProduct, mode, updateQuantity, removeItem, selectedLineId, setSelectedLineId, undoLastAdd, lastRemoved, undoLastRemove, lastAddAt } = usePos()
  // Brief S3 Parte A: /pedidos/:id, /cotizaciones/:id, /ventas/:id deben sobrevivir un
  // refresco — si el load arranca directo en una de esas URLs, hay que montar el módulo
  // que sabe abrir ese detalle (OrdersPage/QuotationsPage/ReportsPage), no el catálogo
  // de Venta por default.
  const [activeModule, setActiveModule] = useState(() => {
    const route = parseRoute(window.location.pathname)
    return route.kind === 'pedido' || route.kind === 'pedidoEditar' ? 'Pedidos' : route.kind === 'cotizacion' ? 'Cotizaciones' : route.kind === 'venta' ? 'Reportes' : 'Venta'
  })
  const route = useRoute()
  const { sessionId } = useCashSession()
  const [session, setSession] = useState<AuthSession | null>(null)
  const [sessionLoaded, setSessionLoaded] = useState(!featureFlags.supabase)
  const [conflictDemo, setConflictDemo] = useState(false)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('Todos')
  const [toast, setToast] = useState('')
  const [pendingDraft, setPendingDraft] = useState<QuoteDraft | null>(null)
  const [pendingTransfer, setPendingTransfer] = useState<PendingTransferRequest | null>(null)
  const [pagoModalOpen, setPagoModalOpen] = useState(false)
  // Cliente cuyo historial de pagos se abre al entrar en Pagos (desde la ficha del cliente).
  const [pagosCliente, setPagosCliente] = useState<ClientePagos | null>(null)
  const [ambiguousIds, setAmbiguousIds] = useState<number[] | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const celular = useEsCelular()
  // Un vendedor o reponedor no usa el POS de escritorio: cualquier ruta que no sea un detalle (/pedidos/:id, …) lo lleva a /piso.
  // El reponedor solo ve el piso: cualquier otra ruta (también un detalle por URL) lo devuelve a /piso.
  const esVendedor = session?.user.role === 'vendedor' || session?.user.role === 'reponedor'
  const esReponedor = session?.user.role === 'reponedor'
  // La tablet del cliente (rol `pantalla`) solo ve /pantalla-cliente: ninguna otra ruta, menú ni módulo.
  const esPantalla = session?.user.role === 'pantalla'
  // Publica el carrito en la pantalla del cliente (no-op sin rol de caja, sin sesión abierta o fuera de modo venta).
  usePantallaClienteEmisor(session?.user.role)
  // «Modo tienda»: en el celular, quien lo dejó activo vuelve directo al piso (mismo destino que el vendedor).
  const modoTienda = leerModoTienda(session?.user.id) && hasPermission(session, 'floor_order')
  const entraAlPiso = esVendedor || (celular && modoTienda)
  useEffect(() => {
    if (entraAlPiso && route.kind === 'none') navigateTo(pisoPath, { replace: true })
    else if (esReponedor && route.kind !== 'piso') navigateTo(pisoPath, { replace: true })
    else if (esPantalla && route.kind !== 'pantalla') navigateTo(pantallaClientePath, { replace: true })
    else if (!esPantalla && session && route.kind === 'pantalla') navigateTo('/', { replace: true })
  }, [entraAlPiso, esReponedor, esPantalla, session, route.kind])
  // Pedidos de vendedor (caja): el flujo vive acá; el carrito solo recibe el contador y un callback.
  const puedeCobrarPedidos = featureFlags.supabase && (hasPermission(session, 'cash_own') || hasPermission(session, 'cash_supervise'))
  const [pedidosVendedor, setPedidosVendedor] = useState<{ pedidoId?: string } | null>(null)
  // Aviso de versión nueva: no se ofrece recargar con carrito, pago o cobro de pedido abiertos.
  useTrabajoEnCurso(Boolean(cart?.length || vtdsEnCarrito?.length || pedidoEnCarrito), 'carrito')
  useTrabajoEnCurso(pagoModalOpen || pedidosVendedor !== null, 'cobro')
  const [enEspera, setEnEspera] = useState(0)
  const [refrescoCola, setRefrescoCola] = useState(0)
  useEffect(() => {
    if (!puedeCobrarPedidos || !sessionId || activeModule !== 'Venta') return
    let cancelado = false
    const consultar = () => {
      if (document.visibilityState !== 'visible') return
      pedidoVendedorService.cola().then((cola) => { if (!cancelado) setEnEspera(cola.filter((p) => p.estado === 'ENVIADO').length) }).catch(() => undefined)
    }
    consultar()
    const id = window.setInterval(consultar, 30_000)
    window.addEventListener('focus', consultar)
    document.addEventListener('visibilitychange', consultar)
    return () => { cancelado = true; window.clearInterval(id); window.removeEventListener('focus', consultar); document.removeEventListener('visibilitychange', consultar) }
  }, [puedeCobrarPedidos, sessionId, activeModule, refrescoCola])
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 2800) }
  const handleNew = () => { if (warehouseLocked) { notify('Completa o resuelve el rechazo de esta operación. Puedes seguir agregando VTA y cobrar el conjunto.'); return }; if (localStorage.getItem(`roari-saldo-cobro:${operationId}`)) { notify('Comprueba el cobro anterior desde Cobrar o desde Caja antes de iniciar otra operación'); return }; if (pedidoEnCarrito) { setPedidosVendedor({}); notify('Devuelve o anula el pedido desde su revisión antes de iniciar otra operación'); return }; if ((cart.length || vtdsEnCarrito.length) && !window.confirm('¿Crear una nueva operación y limpiar el carrito actual?')) return; newOperation(); setSearch(''); setCategory('Todos'); notify('Nueva operación lista') }
  useEffect(() => {
    // TAREA 9 (Tanda 3): '/' solo secuestra el foco cuando NO se está escribiendo en un
    // campo — antes solo excluía <input>, así que tipear "24/06" en el <textarea> de
    // observación de una línea mandaba el foco al buscador. contentEditable cubre
    // cualquier futuro campo enriquecido con el mismo problema.
    const isEditableTarget = (target: EventTarget | null) =>
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)
    const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)?.click()
    const searchInput = posSearchInput
    const onKeyDown = (event: KeyboardEvent) => {
      // F2/F8/F9/etc. no deben dispararse con un modal abierto (Cobrar, Anticipo, etc. ya
      // atienden su propio teclado) — .modal-backdrop es el portal común a todos ellos.
      // La excepción es F1/'?' (abre el panel de atajos): preventDefault siempre, pero la
      // acción de abrir el panel solo corre si no hay OTRO modal ya abierto.
      const modalOpen = Boolean(document.querySelector('.modal-backdrop, dialog[open]'))

      // --- Ayuda ---------------------------------------------------------------
      // F1: Chrome abre su propia ayuda si no se hace preventDefault. '?' es el
      // atajo alcanzable sin tecla de función, solo fuera de campos editables.
      if (event.key === 'F1') { event.preventDefault(); if (!modalOpen) setShortcutsOpen(true) }
      else if (event.key === '?' && !modalOpen && !isEditableTarget(event.target)) { event.preventDefault(); setShortcutsOpen(true) }

      // --- Búsqueda --------------------------------------------------------------
      if (event.key === 'F2' && !modalOpen) { event.preventDefault(); searchInput()?.focus() }
      else if (event.key === '/' && !modalOpen && !isEditableTarget(event.target)) { event.preventDefault(); searchInput()?.focus() }

      // --- Operación ---------------------------------------------------------------
      // Ctrl+N: Chrome lo reserva para "nueva ventana" y nunca lo entrega a la página —
      // se mantiene el handler igual, pero Alt+N es el atajo documentado.
      if (event.ctrlKey && event.key.toLowerCase() === 'n') { event.preventDefault(); handleNew() }
      if (event.altKey && event.key.toLowerCase() === 'n' && !modalOpen) { event.preventDefault(); handleNew() }
      // Ctrl+Shift+Backspace cancela la venta actual (mismo flujo que Nueva operación).
      // Nunca Ctrl+Backspace solo — ese borra una palabra dentro de un campo de texto.
      if (event.ctrlKey && event.shiftKey && event.key === 'Backspace' && !modalOpen) { event.preventDefault(); handleNew() }
      if (event.key === 'F8' && !modalOpen) { event.preventDefault(); click('[data-pos-action="suspend"]') }
      // F9 o Ctrl+Enter abren el paso de cierre del modo activo — Ctrl+Enter funciona
      // incluso con foco en el buscador, así que va aparte del Enter simple de abajo.
      if ((event.key === 'F9' || (event.ctrlKey && event.key === 'Enter')) && !modalOpen) {
        event.preventDefault()
        if (mode === 'traslado') click('[data-pos-action="solicitar-traslado"]')
        else if (mode === 'ventaDirecta') click('[data-pos-action="abrir-venta-directa"]')
        else click('[data-pos-action="pay"]')
      }
      // F6 abre el selector de cliente. Ambiente sandbox: no fue posible confirmar en vivo
      // si Chrome-on-Windows entrega F6 a la página (Chrome lo reserva en algunos builds
      // para ciclar el foco entre barra de direcciones/página) — Alt+C queda cableado en
      // paralelo como respaldo siempre activo, sin depender de detectarlo en runtime.
      if ((event.key === 'F6' || (event.altKey && event.key.toLowerCase() === 'c')) && !modalOpen) {
        event.preventDefault()
        click('.customer-select')
      }
      // F7 enfoca el descuento general. Mismo respaldo que F6: Alt+U cableado en paralelo.
      // Si el resumen está colapsado, la fila del descuento se expande antes de enfocar.
      if ((event.key === 'F7' || (event.altKey && event.key.toLowerCase() === 'u')) && !modalOpen) {
        event.preventDefault()
        const toggle = document.querySelector<HTMLButtonElement>('.cart-chrome-toggle')
        if (toggle?.getAttribute('aria-pressed') === 'true') toggle.click()
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[aria-label="Descuento general"]')?.focus())
      }
      // F10 agrega un ítem personalizado (solo modo Venta). Mismo respaldo: Alt+I.
      if ((event.key === 'F10' || (event.altKey && event.key.toLowerCase() === 'i')) && !modalOpen && mode === 'venta') {
        event.preventDefault()
        click('[data-pos-action="custom-item"]')
      }
      // Alt+K agrega una VTD por cobrar (solo modo Venta). No Alt+D: Chrome lo usa para la barra de direcciones.
      if (event.altKey && event.key.toLowerCase() === 'k' && !modalOpen && mode === 'venta') {
        event.preventDefault()
        click('[data-pos-action="agregar-vtd"]')
      }

      // --- Modos ---------------------------------------------------------------
      if (event.altKey && event.key.toLowerCase() === 'v' && !modalOpen) { event.preventDefault(); click('[data-pos-action="mode-venta"]') }
      if (event.altKey && event.key.toLowerCase() === 't' && !modalOpen) { event.preventDefault(); click('[data-pos-action="mode-traslado"]') }
      if (event.altKey && event.key.toLowerCase() === 'r' && !modalOpen && featureFlags.ventaDirectaAlmacen) { event.preventDefault(); click('[data-pos-action="mode-venta-directa"]') }

      // --- Carrito ---------------------------------------------------------------
      // Activos fuera de campos editables, o con foco en el buscador si está vacío —
      // así siguen andando justo después de escanear sin romper la escritura normal
      // (los SKU llevan '-', y +/- también son parte de texto libre en otros campos).
      const inEmptySearch = event.target === searchInput() && search.trim() === ''
      const cartShortcutsActive = !modalOpen && (!isEditableTarget(event.target) || inEmptySearch)
      if (cartShortcutsActive && cart.length && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault()
        const ids = cart.map((item) => item.id)
        const current = selectedLineId != null ? ids.indexOf(selectedLineId) : -1
        const next = event.key === 'ArrowUp' ? Math.max(0, (current < 0 ? ids.length : current) - 1) : Math.min(ids.length - 1, current + 1)
        setSelectedLineId(ids[next])
        requestAnimationFrame(() => document.querySelector('.seller-sale .seller-sale-line.cart-item-selected')?.scrollIntoView({ block: 'nearest' }))
      }
      // Línea objetivo de +/-, F4, *, F3: la seleccionada o, si no hay, la última (se
      // resalta antes de actuar). Supr nunca cae a la última: no se borra lo que no se ve.
      const cartIds = cart.map((item) => item.id)
      const runOnActiveLine = (action: string) => {
        const targetId = resolveActiveLineId(cartIds, selectedLineId, { fallbackToLast: true })
        if (targetId == null) return
        if (targetId === selectedLineId) { click(`.cart-item-selected [data-line-action="${action}"]`); return }
        setSelectedLineId(targetId)
        requestAnimationFrame(() => click(`.cart-item-selected [data-line-action="${action}"]`))
      }
      if (cartShortcutsActive && cart.length && (event.key === '+' || event.key === '-')) {
        event.preventDefault()
        const targetId = resolveActiveLineId(cartIds, selectedLineId, { fallbackToLast: true })
        const item = cart.find((line) => line.id === targetId)
        if (item && targetId != null) {
          if (targetId !== selectedLineId) setSelectedLineId(targetId)
          updateQuantity(targetId, item.cantidad + (event.key === '+' ? 1 : -1))
        }
      }
      // F4 / Alt+P: precio en línea (sin precios en traslado). '*' / Alt+Q: cantidad.
      // F3 / Alt+L: editor completo de la línea. Las teclas Alt van en paralelo por el mismo
      // motivo que F6/F7/F10; F3 es "buscar siguiente" en Chrome (preventDefault lo anula).
      if (cartShortcutsActive && cart.length && (event.key === 'F4' || (event.altKey && event.key.toLowerCase() === 'p')) && mode !== 'traslado') {
        event.preventDefault()
        runOnActiveLine('price')
      }
      if (cartShortcutsActive && cart.length && (event.key === '*' || (event.altKey && event.key.toLowerCase() === 'q'))) {
        event.preventDefault()
        runOnActiveLine('qty')
      }
      if (cartShortcutsActive && cart.length && (event.key === 'F3' || (event.altKey && event.key.toLowerCase() === 'l')) && mode !== 'traslado') {
        event.preventDefault()
        runOnActiveLine('edit')
      }
      if (cartShortcutsActive && selectedLineId != null && event.key === 'Delete') {
        event.preventDefault()
        const ids = cart.map((item) => item.id)
        const removedIndex = ids.indexOf(selectedLineId)
        removeItem(selectedLineId)
        const remaining = ids.filter((id) => id !== selectedLineId)
        setSelectedLineId(remaining[removedIndex] ?? remaining[removedIndex - 1] ?? null)
      }
      if (cartShortcutsActive && event.ctrlKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        // Deshace lo último que pasó: quitar una línea o agregar un producto.
        const nombre = lastRemoved && (lastAddAt == null || lastRemoved.at >= lastAddAt) ? undoLastRemove() : undoLastAdd()
        if (nombre) notify(`Deshecho: ${nombre}`)
      }

      if (event.key === 'Enter' && !event.ctrlKey && event.target === searchInput()) {
        const raw = search.trim()
        // El QR del teléfono del vendedor trae "PDV-<id>": el lector lo teclea en el buscador y abre ese pedido en caja.
        const pedidoVendedorId = puedeCobrarPedidos ? parsearCodigoPedido(raw) : null
        if (pedidoVendedorId) {
          event.preventDefault()
          setSearch('')
          if (!sessionId) notify('Abrí tu turno para cobrar')
          else setPedidosVendedor({ pedidoId: pedidoVendedorId })
          return
        }
        const parsed = parseQuantityScan(raw)
        if (!parsed) { event.preventDefault(); notify('Cantidad inválida'); return }
        const { quantity, code } = parsed
        const normalized = code.toLowerCase()
        if (featureFlags.supabase) {
          event.preventDefault()
          void (async () => {
            const resolved = await supabaseProductRepository.resolveScannedCode(code).catch(() => ({ kind: 'not_found' as const }))
            if (resolved.kind === 'found') {
              const permiso = mode === 'traslado' ? { ok: true as const } : await presentacionAlAgregar(resolved.product.id, 'tienda', resolved.presentation)
              if (!permiso.ok) { setSearch(''); notify(permiso.mensaje); return }
              addProduct(resolved.product, quantity)
              setSearch('')
              notify(quantity > 1 ? `${quantity} × ${resolved.product.nombre} agregado` : `${resolved.product.nombre} agregado`)
            } else if (resolved.kind === 'ambiguous') {
              setAmbiguousIds(resolved.productIds)
              setSearch('')
            } else {
              notify('Código no reconocido')
            }
          })()
        } else {
          const exact = products.find((product) => [product.codigoBarra, product.sku, product.codigoFabrica, product.nombre].some((value) => value.toLowerCase() === normalized))
          if (exact) { event.preventDefault(); addProduct(exact, quantity); setSearch(''); notify(quantity > 1 ? `${quantity} × ${exact.nombre} agregado` : `${exact.nombre} agregado`) }
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
  useEffect(() => { const show = () => setConflictDemo(true); window.addEventListener('roari:conflict-demo', show); return () => window.removeEventListener('roari:conflict-demo', show) }, [])
  // Loaded once at app start so real config_empresa data has had a chance to arrive
  // before a user opens a print preview or the login screen; empresaStore keeps
  // rendering the hardcoded fallback until this resolves (or forever, on failure).
  // Mutates a plain module-level object, not React state, so this is not subject to
  // the react-hooks/set-state-in-effect rule.
  useEffect(() => { void loadEmpresaConfig() }, [])
  // Supabase mode: real session via authSessionProvider (AuthDevSelector only wires the
  // mock provider). Mock mode is untouched — AuthDevSelector keeps driving `session` below.
  useEffect(() => {
    if (!featureFlags.supabase) return
    let cancelled = false
    void authSessionProvider.getSession().then((value) => { if (!cancelled) { setSession(value); setSessionLoaded(true) } })
    const unsubscribe = authSessionProvider.subscribe((value) => setSession(value))
    return () => { cancelled = true; unsubscribe() }
  }, [])
  // Catálogo (solo Supabase): se carga al haber sesión y se suelta al salir. La tablet del cliente
  // no lo necesita: no se descarga.
  // Catálogo local (Fase 2): sync al arrancar, al volver a la ventana (máx. una vez cada 15 s) y cada
  // 5 min con la pestaña visible. Con VITE_CATALOGO_LOCAL=0 se conserva el disparo anterior
  // (volver a la ventana y cada operación nueva).
  const haySesion = session !== null && !esPantalla
  useEffect(() => {
    if (!featureFlags.supabase) return
    if (!haySesion) { catalogoLocal.invalidar(); return }
    void catalogoLocal.asegurarCarga()
    const gate = featureFlags.catalogoLocal ? createRefreshGate() : (fn: () => void) => fn()
    const refrescar = () => gate(() => { void catalogoLocal.refrescarSiCambio() })
    const alVolver = () => { if (document.visibilityState === 'visible') refrescar() }
    const intervalo = featureFlags.catalogoLocal
      ? window.setInterval(() => { if (document.visibilityState === 'visible') void catalogoLocal.refrescarSiCambio() }, INTERVALO_SYNC_CATALOGO_MS)
      : undefined
    window.addEventListener('focus', refrescar)
    document.addEventListener('visibilitychange', alVolver)
    return () => { window.clearInterval(intervalo); window.removeEventListener('focus', refrescar); document.removeEventListener('visibilitychange', alVolver) }
  }, [haySesion])
  useEffect(() => {
    if (featureFlags.supabase && !featureFlags.catalogoLocal && haySesion) void catalogoLocal.refrescarSiCambio()
  }, [operationId, haySesion])
  // Módulo encendido en esta fase (mismo criterio de siempre; extraído para que el celular arme su menú).
  const moduloHabilitado = (name: string) => name === 'Venta' || name === 'Suspendidas' || name === 'Borradores' || (name === 'Cotizaciones' && featureFlags.quotations) || (name === 'Pedidos' && featureFlags.orders) || (name === 'Venta Directa' && featureFlags.ventaDirectaAlmacen) || name === 'Clientes' || name === 'Pagos' || (name === 'Caja' && featureFlags.cash) || name === 'Productos' || name === 'Inventario' || name === 'Traslados' || name === 'Reportes' || (name === 'Comisiones' && featureFlags.comisiones) || name === 'Configuración'
  const navigate = (name: string) => {
    setPagosCliente(null)
    const enabled = moduloHabilitado(name)
    const permission = (PERMISOS_MODULO[name] ?? (() => true))(session)
    if (enabled && permission) setActiveModule(name)
    else if(enabled) notify('Tu rol no permite abrir este módulo')
    else notify(`${name} estará disponible en una siguiente fase`)
  }
  const restoreSale = (sale: SuspendedSale) => {
    if (warehouseLocked) { notify('Resuelve primero tu operación con Almacén.'); return }
    loadSuspendedSale({
      channel: sale.channel as 'retail' | 'mayoreo' | 'institucional',
      cart: sale.cart,
      discount: sale.discount,
      customer: sale.customerId || sale.customerName ? { id: sale.customerId, name: sale.customerName ?? 'Cliente de mostrador', documento: sale.customerDocument } : null,
    })
    removeSuspendedSale(sale.id)
    setActiveModule('Venta')
  }
  const readOnly=session?.user.role==='auditor'||session?.user.role==='operario'
  const cajaConKit = featureFlags.uiKit && !celular
  const Pedidos = featureFlags.uiKit && !celular ? OrdersPageKit : OrdersPage
  const VentaDirecta = featureFlags.uiKit && !celular ? VentaDirectaPageKit : VentaDirectaPage
  const Cotizaciones = featureFlags.uiKit && !celular ? QuotationsPageKit : QuotationsPage
  const Suspendidas = featureFlags.uiKit && !celular ? SuspendedSalesPageKit : SuspendedSalesPage
  const Borradores = featureFlags.uiKit && !celular ? BorradoresPageKit : BorradoresPage
  const Clientes = featureFlags.uiKit && !celular ? CustomersPageKit : CustomersPage
  const Productos = featureFlags.uiKit && !celular ? ProductsPageKit : ProductsPage
  const Inventario = featureFlags.uiKit && !celular ? InventoryPageKit : InventoryPage
  const Traslados = featureFlags.uiKit && !celular ? TransfersPageKit : TransfersPage
  const Reportes = featureFlags.uiKit && !celular ? ReportsPageKit : ReportsPage
  const Configuracion = featureFlags.uiKit && !celular ? ConfigPageKit : ConfigPage
  const page = activeModule === 'Cotizaciones' ? <Cotizaciones notify={notify} readOnly={readOnly} onOrderCreated={() => setActiveModule('Pedidos')} initialDraft={pendingDraft} onInitialDraftConsumed={() => setPendingDraft(null)} /> : activeModule === 'Pedidos' ? <Pedidos notify={notify} readOnly={readOnly} canDispatch={hasPermission(session,'orders_dispatch')} /> : activeModule === 'Venta Directa' ? <VentaDirecta notify={notify} /> : activeModule === 'Borradores' ? <Borradores notify={notify} onRetomado={() => setActiveModule('Venta')} /> : activeModule === 'Clientes' ? <Clientes notify={notify} onVerHistorialPagos={puedeVerPagos(session?.user.role) ? (c) => { setPagosCliente({ id: Number(c.id), nombre: c.name }); setActiveModule('Pagos') } : undefined} /> : activeModule === 'Pagos' ? <PagosPage clienteInicial={pagosCliente} /> : activeModule === 'Caja' ? (cajaConKit ? <CashPageKit notify={notify} canCloseCash={!featureFlags.supabase || hasPermission(session, 'admin')} onGoVenta={() => navigate('Venta')} onGoVentaDirecta={() => navigate('Venta Directa')} /> : <CashPage notify={notify} canCloseCash={!featureFlags.supabase || hasPermission(session, 'admin')} />) : activeModule === 'Suspendidas' ? <Suspendidas onIrVenta={() => navigate('Venta')} hasCurrentCart={Boolean(cart.length)} onRestore={restoreSale} notify={notify} /> : activeModule === 'Productos' ? <Productos notify={notify} /> : activeModule === 'Inventario' ? <Inventario onIrTraslados={() => navigate('Traslados')} /> : activeModule === 'Traslados' ? <Traslados session={session} notify={notify} initialRequest={pendingTransfer} onInitialRequestConsumed={() => setPendingTransfer(null)} onRegistrarDevolucion={() => setActiveModule('Venta')} /> : activeModule === 'Reportes' ? <Reportes notify={notify} /> : activeModule === 'Comisiones' ? <ComisionesPage notify={notify} vendedorEmail={session?.user.email ?? ''} esGerente={!featureFlags.supabase || hasPermission(session, 'commissions_manage')} /> : activeModule === 'Configuración' ? <Configuracion notify={notify} canEdit={!featureFlags.supabase || hasPermission(session, 'admin')} /> : null
  const blockKind = !session || session.user.hasProfile === false
    ? 'unauthorized'
    : !session.user.active
      ? 'inactive_user'
      : new Date(session.expiresAt).getTime() <= 0
        ? 'session_expired'
        : null
  const blocked=Boolean(blockKind)||conflictDemo
  // El módulo activo (incluido 'Venta', el de arranque) debe estar permitido para el rol: antes solo se verificaba en navigate().
  const moduloPermitido = !session || (PERMISOS_MODULO[activeModule] ?? (() => true))(session)
  if(conflictDemo)return <div className="integration-demo-page"><IntegrationState kind="conflict" onReload={()=>setConflictDemo(false)} onKeepCopy={()=>{setConflictDemo(false);notify('Copia local conservada')}} onCancel={()=>setConflictDemo(false)}/></div>
  if (featureFlags.supabase && !sessionLoaded) return null
  if (featureFlags.supabase && !session) return <LoginScreen />
  if (esPantalla && session?.user.active) {
    if (route.kind !== 'pantalla') return null
    const cerrarSesion = () => { void (featureFlags.supabase ? supabaseAuthSessionProvider.signOut() : authSessionProvider.setMockUser(null)) }
    return <><Suspense fallback={null}><PantallaClientePage onCerrarSesion={cerrarSesion} /></Suspense>{!featureFlags.supabase && <AuthDevSelector onChange={setSession} />}</>
  }
  // Cualquier otro rol que abra /pantalla-cliente vuelve a la raíz (lo resuelve el efecto de arriba).
  if (route.kind === 'pantalla' && session) return null
  if (route.kind === 'piso') {
    if (!hasPermission(session, 'floor_order')) return <div className="piso-bloqueado" role="alert"><p>Tu rol no permite abrir esta pantalla</p></div>
    return <Suspense fallback={null}><PedidoPisoApp session={session as AuthSession} modoTienda={esVendedor || modoTienda} /></Suspense>
  }
  // Un vendedor o reponedor que aún no fue redirigido (primer render) no debe ver ni un instante el POS completo (aquí route.kind ya no es 'piso').
  if ((entraAlPiso && route.kind === 'none') || esReponedor) return null
  if (celular) {
    const puedeAbrir = (m: Modulo) => moduloHabilitado(m) && (PERMISOS_MODULO[m] ?? (() => true))(session)
    const contenido = blockKind ? <IntegrationState kind={blockKind} /> : !moduloPermitido ? <div className="module-blocked" role="alert"><h2>Tu rol no permite abrir este módulo</h2></div> : page
    const venta = blockKind ? contenido : !moduloPermitido ? contenido : <VentaMovil search={search} setSearch={setSearch} category={category} setCategory={setCategory} notify={notify}
      onNueva={handleNew} nuevaBloqueada={warehouseLocked} pedidosEnEspera={enEspera} onAbrirPedidos={puedeCobrarPedidos ? () => { if (!sessionId) notify('Abrí tu turno para cobrar'); else setPedidosVendedor({}) } : undefined}
      onPedidoVendedor={puedeCobrarPedidos ? (pedidoId) => { if (!sessionId) notify('Abrí tu turno para cobrar'); else setPedidosVendedor({ pedidoId }) } : undefined}
      carrito={(alCrearTraslado) => <CartPanel notify={notify} onOpenDraftOrder={(draft) => { setPendingDraft(draft); setActiveModule('Cotizaciones') }} onGoToCash={() => setActiveModule('Caja')} sellerName={session?.user.name} onRequestTransfer={(request) => { setPendingTransfer(request); setActiveModule('Traslados') }} pedidosVendedorEnEspera={enEspera} onOpenPedidosVendedor={puedeCobrarPedidos ? () => setPedidosVendedor({}) : undefined} onTrasladoCreado={alCrearTraslado} />} />
    const extras = <>{!featureFlags.supabase && <AuthDevSelector onChange={setSession} />}{toast && <div className="toast">✓ <span>{toast}</span></div>}{pagoModalOpen && <PagoModal onClose={() => setPagoModalOpen(false)} notify={notify} />}{pedidosVendedor && sessionId && <PedidoVendedorCobro initialCart={pedidoEnCarrito} onCartChange={setPedidoEnCarrito} sessionId={sessionId} initialPedidoId={pedidosVendedor.pedidoId} notify={notify} onChanged={() => setRefrescoCola((n) => n + 1)} onClose={() => setPedidosVendedor(null)} />}{ambiguousIds && <AmbiguousScanPicker productIds={ambiguousIds} onPick={(product) => { setAmbiguousIds(null); void presentacionAlAgregar(product.id, 'tienda').then((permiso) => { if (!permiso.ok) { notify(permiso.mensaje); return } addProduct(product); notify(`${product.nombre} agregado`) }) }} onClose={() => setAmbiguousIds(null)} />}</>
    return <Suspense fallback={null}><SellerMovil session={session} activo={activeModule} onNavegar={navigate} puedeAbrir={puedeAbrir} rutaDetalle={route.kind !== 'none'} contenido={contenido} venta={venta} extras={extras}
      notify={notify}
      onRegistrarPago={() => setPagoModalOpen(true)}
      onModoTienda={hasPermission(session, 'floor_order') && session ? () => { activarModoTienda(session.user.id); navigateTo(pisoPath) } : undefined}
      onCerrarSesion={featureFlags.supabase ? () => void supabaseAuthSessionProvider.signOut() : undefined} /></Suspense>
  }
  const esVenta = activeModule === 'Venta' && !blocked && moduloPermitido
  const contenido = blockKind ? <IntegrationState kind={blockKind} /> : !moduloPermitido
        ? <main className="catalog"><div className="module-blocked" role="alert"><h2>Tu rol no permite abrir este módulo</h2></div></main>
        : esVenta && featureFlags.uiKit ? <DesktopSaleKit
          search={search} setSearch={setSearch} category={category} setCategory={setCategory}
          cashOpen={Boolean(sessionId)} onOpenCash={() => navigate('Caja')}
          onNew={handleNew} newBlocked={warehouseLocked} onRegistrarPago={() => setPagoModalOpen(true)}
          notify={notify} sellerName={session?.user.name}
          onOpenDraftOrder={(draft) => { setPendingDraft(draft); setActiveModule('Cotizaciones') }}
          onGoToCash={() => setActiveModule('Caja')}
          onRequestTransfer={(request) => { setPendingTransfer(request); setActiveModule('Traslados') }}
          pedidosVendedorEnEspera={enEspera} onOpenPedidosVendedor={puedeCobrarPedidos ? () => setPedidosVendedor({}) : undefined}
        /> : esVenta ? <DesktopSale
          search={search} setSearch={setSearch} category={category} setCategory={setCategory}
          cashOpen={Boolean(sessionId)} onOpenCash={() => navigate('Caja')}
          onNew={handleNew} newBlocked={warehouseLocked} onRegistrarPago={() => setPagoModalOpen(true)}
          cart={<CartPanel desktopLayout notify={notify} sellerName={session?.user.name}
            onOpenDraftOrder={(draft) => { setPendingDraft(draft); setActiveModule('Cotizaciones') }}
            onGoToCash={() => setActiveModule('Caja')}
            onRequestTransfer={(request) => { setPendingTransfer(request); setActiveModule('Traslados') }}
            pedidosVendedorEnEspera={enEspera} onOpenPedidosVendedor={puedeCobrarPedidos ? () => setPedidosVendedor({}) : undefined} />}
        /> : page
  const extras = <>
    {!featureFlags.supabase && <AuthDevSelector onChange={setSession} />}
    {toast && <div className="toast">✓ <span>{toast}</span></div>}{pagoModalOpen && <PagoModal onClose={() => setPagoModalOpen(false)} notify={notify} />}{pedidosVendedor && sessionId && <PedidoVendedorCobro initialCart={pedidoEnCarrito} onCartChange={setPedidoEnCarrito} sessionId={sessionId} initialPedidoId={pedidosVendedor.pedidoId} notify={notify} onChanged={() => setRefrescoCola((n) => n + 1)} onClose={() => setPedidosVendedor(null)} />}{ambiguousIds && <AmbiguousScanPicker productIds={ambiguousIds} onPick={(product) => { setAmbiguousIds(null); void presentacionAlAgregar(product.id, 'tienda').then((permiso) => { if (!permiso.ok) { notify(permiso.mensaje); return } addProduct(product); notify(`${product.nombre} agregado`) }) }} onClose={() => setAmbiguousIds(null)} />}{shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}</>
  const onRegistrarPago = esVenta ? undefined : () => setPagoModalOpen(true)
  const onSignOut = featureFlags.supabase ? () => void supabaseAuthSessionProvider.signOut() : undefined
  if (featureFlags.uiKit) {
    return <KitShell active={activeModule} onNavigate={navigate} isEnabled={(m) => moduloHabilitado(m) && (PERMISOS_MODULO[m] ?? (() => true))(session)}
      user={session?.user} onOpenShortcuts={() => setShortcutsOpen(true)} onRegistrarPago={onRegistrarPago} onSignOut={onSignOut}
      notify={notify} esVenta={esVenta} modo={mode} pantallaKit={esVenta || (cajaConKit && (activeModule === 'Caja' || activeModule === 'Pedidos' || activeModule === 'Venta Directa' || activeModule === 'Cotizaciones' || activeModule === 'Suspendidas' || activeModule === 'Borradores' || activeModule === 'Clientes' || activeModule === 'Productos' || activeModule === 'Inventario' || activeModule === 'Traslados' || activeModule === 'Reportes' || activeModule === 'Configuración') && !blockKind && moduloPermitido)} extras={extras}>{contenido}</KitShell>
  }
  return <div className={`app-shell pos-root seller-shell${esVenta ? '' : ' module-mode'}`} data-modo={mode}>
    <PosSidebar active={activeModule} onNavigate={navigate} />
    <div className="workspace">
      <PosHeader active={activeModule} user={session?.user} onOpenSettings={() => navigate('Configuración')}
        onOpenShortcuts={() => setShortcutsOpen(true)} notify={notify}
        onRegistrarPago={onRegistrarPago}
        onSignOut={onSignOut} />
      {contenido}
    </div>
    {extras}</div>
}

// Kit de interfaz (src/ui): vista previa navegable en /maqueta y /maqueta/caja, sin sesión ni datos.
// Solo en desarrollo, modo mock o con VITE_MAQUETA=1 (para un preview de Vercel).
const MaquetaApp = lazy(() => import('../ui/demo/MaquetaApp'))
const maquetaHabilitada = import.meta.env.DEV || import.meta.env.VITE_POS_MODE === 'mock' || import.meta.env.VITE_MAQUETA === '1'

export function PosPage() {
  if (maquetaHabilitada && /^\/maqueta(\/|$)/.test(window.location.pathname)) return <Suspense fallback={null}><MaquetaApp /></Suspense>
  // La tablet del cliente no muestra el aviso de versión: nadie la opera.
  const conAvisoVersion = !window.location.pathname.startsWith(pantallaClientePath)
  return <><PosProvider><CashSessionProvider><PantallaClienteProvider><CajaAlmacenProvider><PosContent /></CajaAlmacenProvider></PantallaClienteProvider></CashSessionProvider></PosProvider>{conAvisoVersion && <AvisoVersionNueva />}{conAvisoVersion && featureFlags.supabase && featureFlags.catalogoLocal && <AvisoCatalogoDesactualizado />}</> }
