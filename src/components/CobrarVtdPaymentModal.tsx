import { Banknote, QrCode, Shuffle, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Modal } from './Modal'
import { NumberField } from './NumberField'
import { PagoMixtoFields } from './PagoMixtoFields'
import { usePagoMixto } from '../hooks/usePagoMixto'
import type { SaleCheckoutPayment } from '../application/ports/repositories'
import type { VtdPorCobrar } from '../application/shared/models'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const methods = [
  { id: 'efectivo', label: 'Efectivo', icon: Banknote },
  { id: 'qr', label: 'QR', icon: QrCode },
  { id: 'transferencia', label: 'Transferencia', icon: Smartphone },
  { id: 'mixto', label: 'Pago mixto', icon: Shuffle },
]

/**
 * Brief Caja VTD tarea 3: pago del cobro de VTD — mismo diseño de métodos/pago mixto que
 * PaymentModal (brief: "PaymentModal (pago mixto permitido)"), pero sin acoplarse al
 * carrito de usePos ni a saleService.checkout — este confirma contra cobrar_vtd, un total
 * fijo (la suma de los VTD elegidos), nunca editable acá.
 */
export function CobrarVtdPaymentModal({ ventas, submitting, error, onClose, onConfirm }: { ventas: VtdPorCobrar[]; submitting: boolean; error: string; onClose: () => void; onConfirm: (payments: SaleCheckoutPayment[]) => void }) {
  const total = ventas.reduce((sum, v) => sum + v.totalBs, 0)
  const [method, setMethod] = useState('efectivo')
  const [received, setReceived] = useState(total)
  const pagoMixto = usePagoMixto(total)
  const paymentValid = method === 'mixto' ? !pagoMixto.recibidoInsuficiente : received >= total

  const posMethod = (id: string): 'cash' | 'qr' | 'transfer' => (id === 'qr' ? 'qr' : id === 'transferencia' ? 'transfer' : 'cash')

  const buildPayments = (): SaleCheckoutPayment[] => {
    if (method === 'mixto') return pagoMixto.pagos()
    return [{ method: posMethod(method), amountCents: Math.round(total * 100), ...(method === 'efectivo' ? { receivedCents: Math.round(received * 100) } : {}) }]
  }

  return (
    <Modal title="Cobrar VTD" subtitle={`${ventas.length} venta${ventas.length > 1 ? 's' : ''} directa${ventas.length > 1 ? 's' : ''} seleccionada${ventas.length > 1 ? 's' : ''}`} onClose={onClose} className="payment-account-modal" wide>
      <div className="payment-total"><span>Total a cobrar</span><strong>Bs {money(total)}</strong></div>
      <div className="modal-body">
        <label className="field-label">Método de pago</label>
        <div className="payment-methods">{methods.map(({ id, label, icon: Icon }) => <button key={id} className={method === id ? 'active' : ''} onClick={() => setMethod(id)}><Icon /><span>{label}</span></button>)}</div>
        {method === 'mixto'
          ? <PagoMixtoFields pago={pagoMixto} />
          : <div className="payment-fields"><label>Monto recibido (Bs)<NumberField min={0} step={0.01} value={received} onCommit={setReceived} /></label><div><span>{method === 'efectivo' ? 'Cambio' : 'Diferencia'}</span><strong>Bs {money(method === 'efectivo' ? Math.max(0, received - total) : Math.max(0, total - received))}</strong></div></div>}
        {error && <p className="mock-note payment-error">{error}</p>}
      </div>
      <footer className="modal-actions">
        <button className="secondary-button" onClick={onClose}>Cancelar</button>
        <button className="primary-button" disabled={!paymentValid || submitting} onClick={() => onConfirm(buildPayments())}>{submitting ? 'Procesando…' : 'Confirmar cobro'}</button>
      </footer>
    </Modal>
  )
}
