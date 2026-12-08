import type { ReactNode } from 'react'
import { Check, FileText, Phone, Users, Wallet, X } from 'lucide-react'
import { Button } from '../primitives/Button'
import { Dialog } from '../primitives/Dialog'
import { Control, SelectField, TextInput, type Option } from '../primitives/Inputs'
import { FormPair, FormSection } from '../shared/Forms'
import type { CustomerEditorValue, CustomerType } from './types'

export interface CustomerEditorDialogProps {
  isNew: boolean
  value: CustomerEditorValue
  onChange: (patch: Partial<CustomerEditorValue>) => void
  typeOptions: Option[]
  channelOptions: Option[]
  requireDocument?: boolean
  showCreditLimit?: boolean
  showCeiling?: boolean
  saving?: boolean
  error?: string
  /** Avisos antes del pie: clientes parecidos, enlace al duplicado… */
  children?: ReactNode
  onClose: () => void
  onSave: () => void
}

const toCents = (text: string) => Math.round(Number(text) * 100)

/** Alta y edición de un cliente con todos sus datos. Controlado: la lógica vive fuera del kit. */
export function CustomerEditorDialog(p: CustomerEditorDialogProps) {
  const v = p.value
  return (
    <Dialog open wide onClose={p.onClose} title={p.isNew ? 'Nuevo cliente' : 'Editar cliente'} subtitle="Datos para ventas, cotizaciones y pedidos" icon={Users}
      onSubmit={p.onSave} error={p.error}
      footer={<>
        <Button size="lg" icon={X} disabled={p.saving} onClick={p.onClose}>Cancelar</Button>
        <Button size="lg" type="submit" variant="primary" icon={Check} disabled={!v.name.trim() || p.saving}>{p.saving ? 'Guardando…' : 'Guardar cliente'}</Button>
      </>}>
      <FormSection title="Identificación" icon={FileText}>
        <FormPair>
          <Control label="Nombre del cliente *" large><TextInput data-autofocus autoComplete="name" placeholder="Nombre completo o institución" value={v.name} onChange={(e) => p.onChange({ name: e.target.value })} /></Control>
          <Control label="Tipo" large><SelectField options={p.typeOptions} value={v.type} onChange={(e) => p.onChange({ type: e.target.value as CustomerType })} /></Control>
          <Control label="Razón social" large><TextInput value={v.businessName} onChange={(e) => p.onChange({ businessName: e.target.value })} /></Control>
          <Control label={p.requireDocument ? 'NIT *' : 'Documento / NIT'} large><TextInput value={v.document} onChange={(e) => p.onChange({ document: e.target.value })} /></Control>
        </FormPair>
      </FormSection>
      <FormSection title="Contacto y ubicación" icon={Phone}>
        <FormPair columns={3}>
          <Control label="Teléfono" large><TextInput type="tel" autoComplete="tel" value={v.phone} onChange={(e) => p.onChange({ phone: e.target.value })} /></Control>
          <Control label="Correo" large><TextInput type="email" value={v.email} onChange={(e) => p.onChange({ email: e.target.value })} /></Control>
          <Control label="Ciudad" large><TextInput value={v.city} onChange={(e) => p.onChange({ city: e.target.value })} /></Control>
        </FormPair>
        <Control label="Dirección" large><TextInput value={v.address} onChange={(e) => p.onChange({ address: e.target.value })} /></Control>
      </FormSection>
      <FormSection title="Condiciones comerciales" icon={Wallet}>
        <FormPair>
          <Control label="Canal habitual" large><SelectField options={p.channelOptions} value={v.usualChannel} onChange={(e) => p.onChange({ usualChannel: e.target.value })} /></Control>
          <Control label="Condiciones de pago" large><TextInput value={v.paymentTerms} onChange={(e) => p.onChange({ paymentTerms: e.target.value })} /></Control>
          {p.showCreditLimit && <Control label="Límite de crédito (Bs)" large><TextInput type="number" min={0} step="0.01" value={(v.creditLimitCents ?? 0) / 100} onChange={(e) => p.onChange({ creditLimitCents: Math.max(0, toCents(e.target.value)) })} /></Control>}
          {p.showCeiling && <Control label="Tope autorizado (Bs)" hint="Opcional. Vacío = sin tope." large><TextInput type="number" min={0} step="0.01" placeholder="Sin tope" value={v.ceilingCents === undefined ? '' : v.ceilingCents / 100} onChange={(e) => p.onChange({ ceilingCents: e.target.value === '' ? undefined : toCents(e.target.value) })} /></Control>}
        </FormPair>
      </FormSection>
      {p.children}
    </Dialog>
  )
}
