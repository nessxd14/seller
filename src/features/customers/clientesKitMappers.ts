import type { CustomerRecord } from '../../application/shared/models'
import { formatMoney, money } from '../../domain/common/money'
import type { CustomerEditorValue, CustomerRecord as KitCustomer } from '../../ui/comercial/types'
import { customerTypeLabel, estadoCuenta, usualChannelLabel, type ConsultaSaldos } from './customerEstado'

const bs = (cents: number) => formatMoney(money(cents))

/** Cliente del dominio → registro del kit, con el mismo estado de cuenta que la pantalla anterior. */
export function toClienteRecord(customer: CustomerRecord, saldos: ConsultaSaldos, conHermes: boolean): KitCustomer {
  const saldo = saldos?.mapa?.get(Number(customer.id))
  const base = conHermes ? saldo?.saldoConfirmado : customer.pendingBalanceCents
  const saldoCents = base == null ? undefined : conHermes ? Math.round(base * 100) : base
  const { etiqueta, tono } = estadoCuenta(customer, saldos, conHermes)
  const documentLabel = customer.type === 'institutional' ? 'NIT' : 'Documento / NIT'
  const notes: string[] = []
  if (saldo?.limiteCredito != null) notes.push(`Límite de crédito de ${bs(Math.round(saldo.limiteCredito * 100))}.`)
  if (!conHermes && customer.creditLimitCents != null) notes.push(`Límite de crédito de ${bs(customer.creditLimitCents)}.`)
  return {
    id: customer.id,
    name: customer.name,
    type: customer.type,
    typeLabel: customerTypeLabel[customer.type],
    document: customer.document ? (customer.type === 'institutional' ? `NIT ${customer.document}` : customer.document) : 'Sin documento',
    condition: /cr[eé]dito/i.test(customer.paymentTerms) ? 'Crédito' : 'Contado',
    summary: [customerTypeLabel[customer.type], customer.paymentTerms, customer.origin === 'shopify' ? 'Shopify' : 'Manual'].filter(Boolean).join(' · '),
    facts: [
      ...(customer.businessName ? [['Razón social', customer.businessName] as [string, string]] : []),
      [documentLabel, customer.document || '—'],
      ['Canal habitual', usualChannelLabel[customer.usualChannel] ?? customer.usualChannel],
      ['Teléfono', customer.phone || '—'],
      ['Correo', customer.email || '—'],
      ['Ciudad', customer.city || '—'],
      ...(customer.address ? [['Dirección', customer.address] as [string, string]] : []),
      ...(customer.topeAutorizado != null ? [['Tope autorizado', bs(Math.round(customer.topeAutorizado * 100))] as [string, string]] : []),
    ],
    balanceDue: Math.max(0, saldoCents ?? 0),
    credit: Math.max(0, -(saldoCents ?? 0)),
    openOrders: 0,
    status: { label: etiqueta, tone: tono },
    accountMessage: !conHermes ? undefined
      : customer.type === 'retail' ? 'Seguimiento en Seller.'
        : saldoCents === undefined ? `${!saldos ? 'Consultando…' : !saldos.mapa ? 'No disponible' : 'Sin cuenta en Hermes'}.` : undefined,
    balanceLabels: ['Saldo pendiente confirmado', 'Saldo a favor confirmado'],
    accountNotes: notes,
  }
}

export const toEditorValue = (customer: CustomerRecord): CustomerEditorValue => ({
  type: customer.type,
  name: customer.name,
  businessName: customer.businessName ?? '',
  document: customer.document,
  phone: customer.phone,
  email: customer.email,
  city: customer.city ?? '',
  address: customer.address,
  usualChannel: customer.usualChannel,
  paymentTerms: customer.paymentTerms,
  creditLimitCents: customer.creditLimitCents,
  ceilingCents: customer.topeAutorizado == null ? undefined : Math.round(customer.topeAutorizado * 100),
})

/** Aplica al cliente solo los campos que cambiaron en el formulario. */
export function aplicarCambios(customer: CustomerRecord, patch: Partial<CustomerEditorValue>): CustomerRecord {
  const { ceilingCents, usualChannel, ...resto } = patch
  return {
    ...customer,
    ...resto,
    ...(usualChannel === undefined ? {} : { usualChannel: usualChannel as CustomerRecord['usualChannel'] }),
    ...('ceilingCents' in patch ? { topeAutorizado: ceilingCents === undefined ? undefined : ceilingCents / 100 } : {}),
  }
}
