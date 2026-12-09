import { Banknote, Check, CreditCard, HandCoins, Printer, QrCode, Shuffle, Smartphone, Wallet } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePos } from '../context/PosContext'
import { useCajaAlmacen } from '../context/CajaAlmacenContext'
import { Modal } from './Modal'
import d from './sale/KitDialogs.module.css'
import { featureFlags } from '../config/featureFlags'
import { useCashSession } from '../context/CashSessionContext'
import { saleService } from '../infrastructure/services'
import type { SaleCheckoutPayment } from '../application/ports/repositories'
import { useSaldoCliente } from '../hooks/useSaldoCliente'
import { checkoutFingerprint } from '../domain/sales/checkoutFingerprint'
import { avisarSaldoActualizado } from '../infrastructure/supabase/SaldoCliente.supabase'
import { netUnitPriceCents } from '../domain/sales/ventaPricing'
import { NumberField } from './NumberField'
import { PagoMixtoFields } from './PagoMixtoFields'
import { usePagoMixto } from '../hooks/usePagoMixto'
import { VentaTicket } from './VentaTicket'
import { checkoutCaja } from '../infrastructure/supabase/CajaCheckout.supabase'
import type { CajaReceipt } from '../application/shared/cajaCheckout'
import { totalCents as pedidoTotalCents, bloqueos } from '../domain/sales/pedidoCaja'
import { CajaTicket } from './CajaTicket'
import { auditEnd } from '../lib/auditoriaDvr'
import { paymentRejected } from '../domain/hermes/paymentAttempt'
import { useQrHold } from '../hooks/useQrHold'
import { usePantallaCliente } from '../features/pantalla/PantallaClienteContext'
import type { PantallaCobro } from '../domain/pantalla/pantallaCliente'

const allMethods = [
  { id: 'efectivo', label: 'Efectivo', icon: Banknote },
  { id: 'qr', label: 'QR', icon: QrCode },
  { id: 'transferencia', label: 'Transferencia', icon: Smartphone },
  { id: 'credito', label: 'Crédito', icon: CreditCard },
  { id: 'mixto', label: 'Pago mixto', icon: Shuffle },
]
const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const posMethod = (id: string): 'cash' | 'qr' | 'transfer' => (id === 'qr' ? 'qr' : id === 'transferencia' ? 'transfer' : 'cash')

interface PendingBalancePayment { context: string; cashSessionId: string; balanceCents: number; payments: SaleCheckoutPayment[] }
function readPendingBalance(key: string): PendingBalancePayment | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as PendingBalancePayment | null
    return value && typeof value.context === 'string' && typeof value.cashSessionId === 'string' && Number.isSafeInteger(value.balanceCents) && value.balanceCents >= 0 && Array.isArray(value.payments)
      && value.payments.every(p => ['cash','qr','transfer'].includes(p.method) && Number.isSafeInteger(p.amountCents) && p.amountCents > 0) ? value : null
  } catch { return null }
}

// Bs cobrados por método, para el /end de la auditoría de DVR (contexto de CATION VLM:
// por ejemplo, una venta solo QR no debería mostrar billetes en la gaveta).
const metodosBs = (payments: { method: 'cash' | 'qr' | 'transfer'; amountCents: number }[]): Partial<Record<'cash' | 'qr' | 'transfer', number>> =>
  payments.reduce<Partial<Record<'cash' | 'qr' | 'transfer', number>>>((acc, p) => ({ ...acc, [p.method]: ((acc[p.method] ?? 0) * 100 + p.amountCents) / 100 }), {})

export function PaymentModal({ onClose, onCheckoutSuccess }: { onClose: () => void; onCheckoutSuccess?: () => void }) {
  const almacen = useCajaAlmacen()
  const { warehouseLocked } = usePos()
  const { cart, discount, total: normalTotal, pedidoEnCarrito, vtdsEnCarrito = [], vendedorId, newOperation, customer, operationId, notifyVentaCompletada } = usePos()
  const pedidoCents = pedidoEnCarrito ? pedidoTotalCents(pedidoEnCarrito.lineas.filter(l => l.verificada)) : 0
  const newSaleCents = Math.round(normalTotal * 100) + pedidoCents
  const total = (newSaleCents + vtdsEnCarrito.reduce((sum,v) => sum+Math.round(v.totalBs*100),0))/100
  const unified = warehouseLocked || !!pedidoEnCarrito || vtdsEnCarrito.length > 0 || !!vendedorId
  const submittingRef = useRef(false)
  const [receipt, setReceipt] = useState<CajaReceipt | null>(null)
  const { sessionId } = useCashSession()
  const pendingKey = `roari-saldo-cobro:${operationId}`
  const [pendingBalance, setPendingBalance] = useState(() => readPendingBalance(pendingKey))
  const checkoutSessionId = pendingBalance?.cashSessionId ?? sessionId
  const paymentContext = JSON.stringify([pedidoEnCarrito, vtdsEnCarrito.map(v => v.ventaId), (pedidoEnCarrito ? null : vendedorId) ?? null, checkoutFingerprint({ lines: cart.map(item => ({ productId: String(item.id), quantity: item.cantidad, unitPriceCents: netUnitPriceCents(item), sourceLocation: item.ubicacion, presentacionId: item.presentacionId, description: item.nombre, isCustomItem: item.isCustomItem, unitOfMeasure: item.unidadMedida })), payments: [], cashSessionId: checkoutSessionId ?? '', customerId: customer?.id, discountCents: Math.round(discount * 100) })])
  const pendingChanged = !!pendingBalance && pendingBalance.context !== paymentContext
  // Crédito has no metodo_pago equivalent in the real backend; only shown in mock mode.
  const methods = allMethods.filter((m) => m.id !== 'credito' || (featureFlags.credit && !featureFlags.supabase))
  const [method, setMethod] = useState('efectivo')
  // 1–5 eligen el método (como en el rediseño), salvo mientras se escribe un monto.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      const index = Number(event.key) - 1
      if (Number.isInteger(index) && methods[index]) { event.preventDefault(); setMethod(methods[index].id) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [methods])
  const { saldo, loading: saldoLoading, error: saldoError, refresh: refreshSaldo } = useSaldoCliente(customer?.id)
  const [useBalance, setUseBalance] = useState(true)
  const [balanceInput, setBalanceInput] = useState<number | null>(null)
  const maximumBalanceCents = Math.min(Math.round((saldo?.disponible ?? 0) * 100), newSaleCents)
  const balanceCents = pendingBalance?.balanceCents ?? (useBalance ? Math.max(0, Math.min(maximumBalanceCents, Math.round((balanceInput ?? maximumBalanceCents / 100) * 100))) : 0)
  const amountDue = (Math.round(total * 100) - balanceCents) / 100
  const [receivedInput, setReceived] = useState<number | null>(null)
  const received = receivedInput ?? amountDue
  const pagoMixto = usePagoMixto(amountDue)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<{ saleId: string; numero?: string; totalCents: number; isRetry: boolean; balanceAppliedCents: number; balanceRemainingCents?: number } | null>(null)
  const [cambioBs, setCambioBs] = useState<number | null>(null)
  const [ticketOpen, setTicketOpen] = useState(false)

  // Pantalla del cliente: se publican los mismos valores que el modal ya calcula, sin repetir la matemática.
  const { setCobro: setCobroPantalla, anunciarGracias } = usePantallaCliente()
  const cobroPantalla = useMemo<PantallaCobro | null>(() => {
    if (pendingBalance || amountDue === 0) return null
    if (method === 'mixto') return { metodo: 'mixto', efectivo: pagoMixto.efectivo, digital: pagoMixto.digital }
    if (method === 'efectivo') return { metodo: 'efectivo', recibido: received, cambio: Math.max(0, Math.round((received - amountDue) * 100) / 100) }
    if (method === 'qr' || method === 'transferencia') return { metodo: method }
    return null
  }, [pendingBalance, amountDue, method, pagoMixto.efectivo, pagoMixto.digital, received])
  const cobroCerrado = done || result != null
  useEffect(() => {
    if (!cobroCerrado) setCobroPantalla(cobroPantalla, amountDue)
  }, [cobroCerrado, cobroPantalla, amountDue, setCobroPantalla])
  // Cancelar o cerrar el modal devuelve la pantalla a la venta.
  useEffect(() => () => setCobroPantalla(null), [setCobroPantalla])

  const paymentValid = pendingBalance ? !pendingChanged : amountDue === 0 || (method === 'mixto' ? !pagoMixto.recibidoInsuficiente : method === 'efectivo' ? received >= amountDue : Math.abs(received - amountDue) < 0.005)

  // Brief Caja-2 B1: mientras el banco está en línea, una venta retail con QR queda
  // "Esperando confirmación del QR…" en vez de ir directo a la pantalla confirmada
  // (la máquina de estados vive en useQrHold, compartida con el cobro de pedidos de vendedor).
  const { phase: holdPhase, elapsedS: holdElapsedS, qrAmountCents: holdQrAmountCents, bankOfflineNotice, iniciar: iniciarRetencion, seguirEsperando } = useQrHold({ saleId: result?.saleId ?? null, saleIds: receipt?.saleIds, onVerified: () => setDone(true) })

  const buildPayments = (): SaleCheckoutPayment[] => {
    if (pendingBalance) return pendingBalance.payments
    if (amountDue === 0) return []
    if (method === 'mixto') return pagoMixto.pagos()
    // Brief Caja-1 A2: "recibido" solo tiene sentido en efectivo — para QR/transferencia/
    // crédito el campo de arriba muestra "Diferencia", no "Cambio", y no se manda.
    return [{ method: posMethod(method), amountCents: Math.round(amountDue * 100), ...(method === 'efectivo' ? { receivedCents: Math.round(received * 100) } : {}) }]
  }

  const confirmSupabase = async () => {
    if (submittingRef.current || !paymentValid || pendingChanged || (pedidoEnCarrito && bloqueos(pedidoEnCarrito.lineas).length)) return
    if (!checkoutSessionId) { setError('No hay una sesión de caja abierta. Abrí la caja para poder cobrar.'); return }
    submittingRef.current = true
    setSubmitting(true)
    setError('')
    try {
      await almacen.flush()
      const payments = buildPayments()
      {
        const attempt = { context: paymentContext, cashSessionId: checkoutSessionId, balanceCents, payments }
        localStorage.setItem(pendingKey, JSON.stringify(attempt))
        setPendingBalance(attempt)
      }
      const input = {
        lines: cart.map((item) => item.isCustomItem ? {
          // Ítem personalizado: sin producto, presentación ni origen — el id negativo del
          // carrito nunca debe llegar al RPC.
          productId: '',
          isCustomItem: true,
          description: item.nombre,
          unitOfMeasure: item.unidadMedida,
          quantity: item.cantidad,
          unitPriceCents: netUnitPriceCents(item),
          listPriceCents: Math.round(item.precioAplicado * 100),
        } : ({
          productId: String(item.id),
          quantity: item.cantidad,
          unitPriceCents: netUnitPriceCents(item),
          // precio de lista SIN descuento — habilita venta_linea.precio_modificado
          // (columna GENERATED: precio_unitario <> precio_lista).
          listPriceCents: Math.round(item.precioAplicado * 100),
          sourceLocation: item.ubicacion,
          presentacionId: item.presentacionId,
        })),
        payments,
        cashSessionId: checkoutSessionId,
        discountCents: Math.round(discount * 100),
        // TAREA 4: NIT/cliente is always optional — customer may be null ("Cliente de
        // mostrador") or missing an id if selection somehow failed; either way checkout
        // must never be blocked on it.
        customerId: customer?.id,
        balanceCents,
        // Estable por pestaña/operación (sobrevive a un F5); combinado con la huella del
        // contenido del cobro del lado del servicio, es lo que permite que un reintento
        // tras una respuesta perdida reuse la misma clave de idempotencia, y que un
        // carrito editado tras un fallo genere una venta nueva en vez de perderse.
        operationId,
      }
      const unifiedReceipt = unified ? await checkoutCaja({ ...input, pedido: pedidoEnCarrito, vtds: vtdsEnCarrito, vendedorId: pedidoEnCarrito ? undefined : vendedorId }, `checkout:${operationId}`) : null
      const checkout = unifiedReceipt ? { saleId: unifiedReceipt.saleIds[0], numero: unifiedReceipt.numero, totalCents: unifiedReceipt.totalCents, isRetry: unifiedReceipt.isRetry, balanceAppliedCents: unifiedReceipt.balanceCents } : await saleService.checkout(input)
      setReceipt(unifiedReceipt)
      await almacen.refresh().catch(() => {})
      if (pedidoEnCarrito) auditEnd({ transactionId: `pdv-${pedidoEnCarrito.pedido.pedidoId}`, reason: 'completada', numero: checkout.numero, totalBs: pedidoCents/100, metodos: metodosBs(payments) })
      localStorage.removeItem(pendingKey)
      anunciarGracias({ ticket: checkout.numero, total: checkout.totalCents / 100, cobro: cobroPantalla ?? undefined })
      setResult({ saleId: checkout.saleId, numero: checkout.numero, totalCents: checkout.totalCents, isRetry: checkout.isRetry === true, balanceAppliedCents: 'balanceAppliedCents' in checkout ? Number(checkout.balanceAppliedCents ?? 0) : 0, balanceRemainingCents: 'balanceRemainingCents' in checkout ? Number(checkout.balanceRemainingCents) : undefined })
      const cashPayment = payments.find(p => p.method === 'cash')
      setCambioBs(cashPayment?.receivedCents != null ? Math.max(0, cashPayment.receivedCents - cashPayment.amountCents) / 100 : null)
      // Brief Caja-2 B3: /end 'completada' apenas registrar_venta confirma, antes de
      // decidir si esta venta queda retenida (B1) o va directo a la pantalla confirmada
      // — la auditoría de DVR ya no tiene nada que ver con eso.
      notifyVentaCompletada({ numero: checkout.numero, totalBs: checkout.totalCents / 100, metodos: metodosBs(payments) })
      // TAREA 4 (Tanda 3): el caché de stock de origen del carrito (CartPanel's originStock)
      // no se invalidaba nunca — vendías 5 de 5 unidades, volvías a agregar el producto y
      // seguía diciendo que había 5. Se invalida entero acá, apenas la venta se confirma.
      onCheckoutSuccess?.()
      avisarSaldoActualizado()

      // Brief Caja-2 B1 (decisión 24): scope retail-only (este modal solo se usa en el
      // Cobrar de Venta, nunca en Mayoreo ni VTD) — con un pago QR y el banco en línea,
      // se retiene el ticket hasta VERIFICADO en vez de ir directo a la pantalla
      // confirmada. Sin QR en el pago, o banco offline/caído, nunca se retiene: un
      // scraper caído no puede frenar al cajero.
      const qrAmountCents = payments.filter((p) => p.method === 'qr').reduce((sum, p) => sum + p.amountCents, 0)
      if (qrAmountCents > 0 && await iniciarRetencion(qrAmountCents)) return
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la venta')
      // Un rechazo SQL explícito revierte la transacción. Una respuesta de red perdida
      // puede corresponder a una venta confirmada: conservar su reparto al reintentar.
      if (paymentRejected(err)) {
        localStorage.removeItem(pendingKey); setPendingBalance(null)
      }
      void refreshSaldo()
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const confirm = () => { if (featureFlags.supabase) void confirmSupabase(); else { anunciarGracias({ total, cobro: cobroPantalla ?? undefined }); setDone(true) } }

  // Brief hotkeys — Tarea 5: Enter confirma el cobro, pero solo pasando por el mismo
  // botón que un clic usaría — así el botón deshabilitado (caja cerrada, pago inválido,
  // envío en curso) sigue bloqueando el atajo exactamente igual que bloquea el clic.
  // Enter dentro de un <textarea> conserva su comportamiento nativo (no hay ninguno en
  // este modal hoy, pero la guarda es la misma que el resto del POS usa).
  useEffect(() => {
    if (done) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.target instanceof HTMLTextAreaElement) return
      const button = document.querySelector<HTMLButtonElement>('[data-pos-action="confirm-payment"]')
      if (!button || button.disabled) return
      event.preventDefault()
      button.click()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [done])

  // Brief Caja-2 B1: "Esperando confirmación del QR…" — el ticket queda retenido hasta
  // VERIFICADO (o hasta que el cajero, pasados 90 s, elija seguir esperando o dejar la
  // venta retenida). Nunca bloquea si el banco está offline — eso se resuelve arriba,
  // en confirmSupabase, antes de llegar acá.
  if (holdPhase === 'esperando' || holdPhase === 'vencida') {
    const dejarRetenida = () => { newOperation(); onClose() }
    return <Modal title="Esperando confirmación del QR…" subtitle={result?.numero ? `Ticket ${result.numero}` : undefined} onClose={dejarRetenida}>
      <div className="success-state qr-hold-state">
        <p>Monto QR: Bs {money(holdQrAmountCents / 100)}</p>
        <p className="qr-hold-elapsed">{holdElapsedS}s</p>
        {holdPhase === 'vencida' && <>
          <p className="mock-note">No se recibió confirmación del banco todavía.</p>
          <p className="qr-hold-warning">No entregues la mercadería hasta que el gerente confirme el pago.</p>
        </>}
      </div>
      <footer className="modal-actions">
        {holdPhase === 'vencida'
          ? <><button className="secondary-button" onClick={seguirEsperando}>Seguir esperando</button><button className="primary-button full-button" onClick={dejarRetenida}>Dejar retenida</button></>
          : <button className="secondary-button full-button" onClick={dejarRetenida}>Dejar retenida</button>}
      </footer>
    </Modal>
  }

  if (done) return <Modal title="¡Cobro confirmado!" subtitle={featureFlags.supabase ? (result ? `Venta #${result.saleId}` : undefined) : "Operación completada localmente"} onClose={() => { newOperation(); onClose() }}><div className="success-state"><span>✓</span>
    {/* Brief Caja-1 B1: el número de ticket real (VTA-2026-NNNNN), asignado por
        _registrar_venta_nucleo — no confundir con operationNumber (contador por
        pestaña en sessionStorage, nunca un número de documento). */}
    {featureFlags.supabase && result?.numero && <p className="ticket-numero-hero">Ticket N° <strong>{result.numero}</strong></p>}
    <h3>Bs {money(featureFlags.supabase && result ? result.totalCents / 100 : total)}</h3>
    {cambioBs != null && cambioBs > 0 && <p>Cambio: Bs {money(cambioBs)}</p>}
    {/* Brief Caja-2 B1: banco offline no frena al cajero — imprime igual, con el
        (pendiente) de siempre en el ticket, y el gerente lo verifica después. */}
    {bankOfflineNotice && <p className="qr-offline-notice">Banco sin conexión: el QR queda pendiente y lo verifica el gerente.</p>}
    <p>{
    // Si el cajero reintentó tras una respuesta perdida, registrar_venta detectó la
    // misma clave de idempotencia y no creó una segunda venta — hay que decirlo
    // explícitamente o el cajero va a creer que cobró dos veces.
    featureFlags.supabase
      ? (result?.isRetry ? `Esta venta ya estaba registrada (#${result.saleId}). No se cobró dos veces.` : 'Venta registrada en el backend.')
      : 'Esta es una simulación. No se registró ningún pago real.'
  }</p>{result && result.balanceAppliedCents > 0 && <div className="credit-payment-summary"><strong>Saldo a favor aplicado: Bs {money(result.balanceAppliedCents / 100)}</strong><span>Dinero nuevo: Bs {money((result.totalCents - result.balanceAppliedCents) / 100)}</span>{result.balanceRemainingCents != null && <span>Saldo a favor restante: Bs {money(result.balanceRemainingCents / 100)}</span>}</div>}</div><footer className="modal-actions">{featureFlags.supabase && result && <button className="secondary-button" onClick={() => setTicketOpen(true)}><Printer /> Imprimir ticket</button>}<button className="primary-button full-button" onClick={() => { newOperation(); onClose() }}>{warehouseLocked ? 'Volver a la operación pendiente' : 'Finalizar y nueva operación'}</button></footer>{ticketOpen && result && (receipt ? <CajaTicket receipt={receipt} onClose={() => setTicketOpen(false)} /> : <VentaTicket id={result.saleId} onClose={() => setTicketOpen(false)} />)}</Modal>

  const unidades = cart.reduce((n, item) => n + item.cantidad, 0)
  const vtdBs = vtdsEnCarrito.reduce((sum, v) => sum + v.totalBs, 0)
  const exacto = Math.round(amountDue * 100) / 100
  const billetes = [...new Set([10, 20, 50, 100, 200].map((b) => Math.ceil(exacto / b) * b).filter((v) => v > exacto))].slice(0, 3)
  const recibido = Math.round(received * 100) / 100
  return <Modal title={unified ? 'Cobrar todo' : 'Cobrar'} titleIcon={HandCoins} subtitle={`${customer?.name ?? 'Mostrador'} · ${unidades} ${unidades === 1 ? 'unidad' : 'unidades'}${unified ? ' · un solo ticket' : ''}`} onClose={() => { if (!submittingRef.current) onClose() }} escapeToClose={!submitting} className={`${d.modal} ${d.pay}`}>
    <div className={d.body}>
      {vtdsEnCarrito.length > 0 && <div className={d.steps}>
        <div className={`${d.step} ${d.stepGreen}`}><span className={d.stepNum}>1</span><div style={{ minWidth: 0 }}><b>Pedido a almacén</b>{vtdsEnCarrito.map(v => <div key={v.ventaId}>{v.numero} · <strong className="sx-num">Bs {money(v.totalBs)}</strong></div>)}</div></div>
        <div className={d.step}><span className={d.stepNum}>2</span><div style={{ minWidth: 0 }}><b>Se cobra todo junto</b><div>Tienda Bs {money(normalTotal)} + VTD Bs {money(vtdBs)}</div>{pedidoEnCarrito && <div>{pedidoEnCarrito.pedido.codigo} Bs {money(pedidoCents/100)}</div>}<strong>Un solo ticket</strong></div></div>
      </div>}
      {!vtdsEnCarrito.length && pedidoEnCarrito && <div className={`${d.note} ${d.noteBlue}`}>Mostrador Bs {money(normalTotal)} · {pedidoEnCarrito.pedido.codigo} Bs {money(pedidoCents/100)} · un solo ticket</div>}
      <div className={d.navy}><span>Total a cobrar</span><strong className="sx-num">Bs {money(total)}</strong></div>
      {!pendingBalance && saldoLoading && <p role="status">Consultando saldo del cliente…</p>}
      {!pendingBalance && saldoError && <p className="mock-note" role="status">No se pudo verificar el saldo a favor. Puedes cobrar la venta completa o volver a consultar. <button type="button" disabled={submitting} onClick={() => void refreshSaldo()}>Consultar saldo</button></p>}
      {pendingBalance && <section className="credit-payment-summary"><strong>Cobro pendiente de comprobar</strong><span>Saldo aplicado en el intento: Bs {money(pendingBalance.balanceCents / 100)}</span><p>El reintento conserva el importe y los métodos originales, aunque el saldo disponible haya cambiado.</p>{pendingBalance.payments.map((p, i) => <span key={i}>{p.method === 'cash' ? 'Efectivo' : p.method === 'qr' ? 'QR' : 'Transferencia'}: Bs {money(p.amountCents / 100)}</span>)}</section>}
      {pendingChanged && <p className="payment-error" role="alert">El carrito cambió y tiene un cobro sin comprobar. Revisa el ticket en Caja antes de iniciar otra operación.</p>}
      {!pendingBalance && maximumBalanceCents > 0 && <section className="credit-payment-option" aria-label="Usar saldo a favor">
        <label className="credit-use-toggle"><input type="checkbox" checked={useBalance} disabled={submitting} onChange={e => setUseBalance(e.target.checked)} /><Wallet /><span><strong>Usar saldo a favor confirmado</strong><small>Disponible: Bs {money(saldo?.disponible ?? 0)}</small></span></label>
        {useBalance && <label>Saldo que se aplicará (Bs)<NumberField min={0} max={maximumBalanceCents / 100} step={0.01} value={balanceCents / 100} disabled={submitting} onCommit={setBalanceInput} /></label>}
        <p>Este importe ya pertenece al cliente. No es un nuevo ingreso de caja.</p>
      </section>}
      {amountDue !== total && <div className={d.row} style={{ justifyContent: 'space-between', fontSize: 13 }}><span className={d.muted}>Dinero nuevo por cobrar</span><b className="sx-num">Bs {money(amountDue)}</b></div>}
      {amountDue > 0 && !pendingBalance ? <fieldset className="payment-entry-fields" disabled={submitting}>
        <legend>Método de pago de la diferencia</legend>
        <div role="radiogroup" aria-label="Método de pago" className={d.tiles} style={{ gridTemplateColumns: `repeat(${methods.length}, minmax(0, 1fr))` }}>{methods.map(({ id, label, icon: Icon }, i) => <button type="button" role="radio" key={id} aria-checked={method === id} className={d.tile} style={{ minHeight: 78 }} onClick={() => setMethod(id)}><Icon aria-hidden /><span>{label}</span><kbd>{i + 1}</kbd></button>)}</div>
        {method === 'mixto' ? <PagoMixtoFields pago={pagoMixto} /> : <>
          <div className={d.two} style={{ marginTop: 12 }}>
            <label className={d.field}>Recibido<span className={d.big}><span>Bs</span><NumberField min={0} step={0.01} value={received} ariaLabel="Monto recibido (Bs)" onCommit={setReceived} /></span></label>
            <div className={d.field}>{method === 'efectivo' ? (recibido < exacto ? 'Falta' : 'Cambio') : 'Diferencia'}
              <span className={`${d.change} ${method === 'efectivo' && recibido < exacto ? d.changeShort : ''} sx-num`}>Bs {money(method === 'efectivo' ? Math.abs(received - amountDue) : Math.max(0, amountDue - received))}</span></div>
          </div>
          {method === 'efectivo' && <div className={d.chips} style={{ marginTop: 10 }}>
            {[['Exacto', exacto] as const, ...billetes.map((b) => [`Bs ${b}`, b] as const)].map(([l, v]) => <button key={l} type="button" aria-pressed={recibido === v} className={d.chip} onClick={() => setReceived(v)}>{l}</button>)}
          </div>}
        </>}
      </fieldset> : amountDue === 0 ? <p className="saldo-cubierto-msg" role="status">La compra se cubre por completo con saldo a favor. No recibas dinero adicional.</p> : null}
      {!featureFlags.supabase && <p className="mock-note">Modo demostración: el pago no tendrá efecto contable ni movimiento de caja.</p>}
      {featureFlags.supabase && !sessionId && <p className="mock-note">Caja cerrada — abrí la caja para poder registrar la venta.</p>}
      {error && <p className="mock-note payment-error" role="alert">{error}</p>}
    </div>
    <footer className={d.foot}><button type="button" className={d.btn} disabled={submitting} onClick={onClose}>Volver</button><button type="button" data-pos-action="confirm-payment" className={d.primary} aria-label={submitting ? 'Procesando…' : pendingBalance ? 'Comprobar cobro anterior' : amountDue === 0 ? 'Confirmar con saldo a favor' : 'Confirmar cobro'} disabled={!paymentValid || submitting || (!pendingBalance && saldoLoading) || !!(pedidoEnCarrito && bloqueos(pedidoEnCarrito.lineas).length) || (featureFlags.supabase && !checkoutSessionId)} onClick={confirm}><Check aria-hidden />{submitting ? 'Procesando…' : pendingBalance ? 'Comprobar cobro anterior' : amountDue === 0 ? 'Confirmar con saldo a favor' : `Confirmar cobro · Bs ${money(total)}`}<kbd>Enter</kbd></button></footer>
  </Modal>
}
