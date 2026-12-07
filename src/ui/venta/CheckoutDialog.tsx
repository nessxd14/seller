import type { ReactNode } from 'react'
import { Banknote, Check, FileText, HandCoins, QrCode, Shuffle, Smartphone, type LucideIcon } from 'lucide-react'
import { Dialog } from '../primitives/Dialog'
import { Button } from '../primitives/Button'
import { Badge, Notice, TotalBand } from '../primitives/Display'
import { Control, TextInput } from '../primitives/Inputs'
import { money } from '../format'
import type { CheckoutMethod } from './types'
import s from './CheckoutDialog.module.css'

const METHODS: Array<{ key: CheckoutMethod['key']; label: string; icon: LucideIcon }> = [
  { key: 'cash', label: 'Efectivo', icon: Banknote },
  { key: 'qr', label: 'QR', icon: QrCode },
  { key: 'transfer', label: 'Transferencia', icon: Smartphone },
  { key: 'mixed', label: 'Pago mixto', icon: Shuffle },
]

export interface CheckoutDialogProps {
  open: boolean
  onClose: () => void
  /** «Cobrar venta», «Cobrar VTD», «Cobrar venta y VTD». */
  title: string
  /** «Caja 01 · Mostrador» */
  subtitle: string
  /** Total a cobrar, en centavos. */
  total: number
  totalLabel?: string
  /** Reparto cuando hay Tienda + VTD en el mismo cobro. */
  split?: { shop: number; vtd: number }
  /** Cliente con documento para la factura. */
  billing?: { name: string; document: string }
  method: CheckoutMethod['key']
  onMethod: (method: CheckoutMethod['key']) => void
  /** Texto del campo «Monto recibido (Bs)» (efectivo). */
  received: string
  onReceived: (value: string) => void
  /** Cambio a devolver, en centavos (lo calcula quien usa el diálogo). */
  change: number
  /** Pago mixto: el formulario real (PagoMixtoFields) se pasa aquí. */
  mixedFields?: ReactNode
  onConfirm: () => void
  confirmDisabled?: boolean
  busy?: boolean
  error?: string
}

/** Diálogo «Cobrar» de Venta. Solo presentación: no registra el cobro. */
export function CheckoutDialog(p: CheckoutDialogProps) {
  return (
    <Dialog open={p.open} onClose={p.onClose} title={p.title} subtitle={p.subtitle} icon={HandCoins} onSubmit={p.onConfirm} error={p.error}
      footer={<>
        <Button size="lg" onClick={p.onClose}>Cancelar</Button>
        <Button size="lg" type="submit" variant="primary" icon={Check} disabled={p.confirmDisabled || p.busy}>{p.busy ? 'Registrando…' : 'Confirmar cobro'}</Button>
      </>}>
      {p.billing && (
        <Notice icon={FileText}><strong>Datos para facturar</strong><br />{p.billing.name} · {p.billing.document}</Notice>
      )}
      <TotalBand label={p.totalLabel ?? 'Total a cobrar'} value={money(p.total)} />
      {p.split && (
        <div className={s.split}><Badge dot tone="blue">Tienda {money(p.split.shop)}</Badge><Badge dot tone="green">VTD {money(p.split.vtd)}</Badge></div>
      )}
      <div className={s.methods} role="group" aria-label="Método de pago">
        {METHODS.map(({ key, label, icon }) => (
          <Button key={key} className={s.method} icon={icon} aria-pressed={p.method === key} onClick={() => p.onMethod(key)}>{label}</Button>
        ))}
      </div>
      {p.method === 'cash' && (
        <div className={s.pair}>
          <Control label="Monto recibido (Bs)" large>
            <TextInput type="number" min="0" step=".01" inputMode="decimal" value={p.received} onChange={(e) => p.onReceived(e.target.value)} data-autofocus />
          </Control>
          <div className={s.change} aria-live="polite"><small>Cambio</small><strong className="sx-num">{money(p.change)}</strong></div>
        </div>
      )}
      {(p.method === 'qr' || p.method === 'transfer') && (
        <Notice>Se registra {p.method === 'qr' ? 'QR' : 'Transferencia'} por {money(p.total)} en tu turno.</Notice>
      )}
      {p.method === 'mixed' && p.mixedFields}
    </Dialog>
  )
}
