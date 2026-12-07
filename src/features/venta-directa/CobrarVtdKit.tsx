import { useState } from 'react'
import type { SaleCheckoutPayment } from '../../application/ports/repositories'
import type { VtdPorCobrar } from '../../application/shared/models'
import { LegacyBlock } from '../../components/LegacyBlock'
import { PagoMixtoFields } from '../../components/PagoMixtoFields'
import { usePagoMixto } from '../../hooks/usePagoMixto'
import type { CheckoutMethod } from '../../ui/venta/types'
import { CheckoutDialog } from '../../ui/venta/CheckoutDialog'

/**
 * Cobro de VTD con el diálogo «Cobrar» del kit. Arma los mismos pagos que
 * CobrarVtdPaymentModal: el total es fijo y solo el efectivo lleva monto recibido.
 */
export function CobrarVtdKit({ ventas, submitting, error, onClose, onConfirm }: {
  ventas: VtdPorCobrar[]
  submitting: boolean
  error: string
  onClose: () => void
  onConfirm: (payments: SaleCheckoutPayment[]) => void
}) {
  const total = ventas.reduce((sum, venta) => sum + venta.totalBs, 0)
  const totalCents = Math.round(total * 100)
  const [method, setMethod] = useState<CheckoutMethod['key']>('cash')
  const [received, setReceived] = useState(() => (totalCents / 100).toFixed(2))
  const pagoMixto = usePagoMixto(total)
  const receivedCents = Math.round(Number(received || 0) * 100)
  const valid = method === 'mixed' ? !pagoMixto.recibidoInsuficiente : method !== 'cash' || receivedCents >= totalCents
  const confirmar = () => {
    if (!valid || submitting) return
    if (method === 'mixed') return onConfirm(pagoMixto.pagos())
    onConfirm([{ method, amountCents: totalCents, ...(method === 'cash' ? { receivedCents } : {}) }])
  }

  return <CheckoutDialog open onClose={onClose} title="Cobrar VTD" subtitle={ventas.map((venta) => venta.numero).join(' · ')}
    total={totalCents} method={method} onMethod={setMethod} received={received} onReceived={setReceived}
    change={Math.max(0, receivedCents - totalCents)} mixedFields={<LegacyBlock bare><PagoMixtoFields pago={pagoMixto} /></LegacyBlock>}
    onConfirm={confirmar} confirmDisabled={!valid} busy={submitting} error={error || undefined} />
}
