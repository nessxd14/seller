import type { CustomerRecord } from '../../application/shared/models'
import type { SaldoClienteLote } from '../../infrastructure/hermes/client'

export const customerTypeLabel: Record<CustomerRecord['type'], string> = { retail: 'Minorista', wholesale: 'Mayorista', institutional: 'Institución / Gobierno', corporate: 'Corporativo' }

export const usualChannelLabel: Record<string, string> = { retail: 'Retail', mayoreo: 'Mayoreo', institucional: 'Institucional', corporativo: 'Corporativo' }

/** null = todavía no se consultó; { mapa: null } = el puente falló; un id ausente = sin cuenta en Hermes. */
export type ConsultaSaldos = { mapa: Map<number, SaldoClienteLote> | null } | null

/** Etiqueta del estado de cuenta que se ve en la fila y en la ficha. */
export function estadoCuenta(customer: CustomerRecord, saldos: ConsultaSaldos, conHermes: boolean): { etiqueta: string; tono: 'green' | 'amber' | 'blue' | 'neutral' } {
  const saldo = saldos?.mapa?.get(Number(customer.id))
  if (conHermes && (customer.type === 'retail' || !saldo)) {
    return { etiqueta: customer.type === 'retail' ? 'Seguimiento en Seller' : !saldos ? 'Consultando' : !saldos.mapa ? 'No disponible' : 'Sin cuenta', tono: 'neutral' }
  }
  const monto = conHermes ? saldo?.saldoProvisional ?? 0 : customer.pendingBalanceCents ?? 0
  if (monto > 0) return { etiqueta: 'Pendiente', tono: 'amber' }
  if (monto < 0) return { etiqueta: 'Saldo a favor', tono: 'green' }
  if (saldo && saldo.saldoConfirmado !== saldo.saldoProvisional) return { etiqueta: 'En revisión', tono: 'blue' }
  return { etiqueta: 'Al día', tono: 'green' }
}
