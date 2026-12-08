import type { QuoteDraft } from '../../application/shared/models'
import type { QuoteRecord } from '../../ui/comercial/CotizacionesView'
import { statusChipClass, statusLabel } from '../shared/FeatureShell'

const DAY_MS = 86_400_000
const tonos = { ok: 'green', pending: 'amber', problem: 'red' } as const
const sinAvisoDeVigencia = ['expired', 'rejected', 'converted']

/** Cotización de la lista → registro de la bandeja del kit. `totalCents` ya viene calculado. */
export function toQuoteRecord(quote: QuoteDraft, totalCents: number, ahora = Date.now()): QuoteRecord {
  const dias = Math.ceil((new Date(quote.validUntil).getTime() - ahora) / DAY_MS)
  const porVencer = dias <= 7 && !sinAvisoDeVigencia.includes(quote.status)
  return {
    id: quote.id,
    title: quote.asunto || quote.customerName || 'Cotización sin cliente',
    subtitle: [quote.number, quote.asunto && quote.customerName, quote.solicitanteNombre].filter(Boolean).join(' · '),
    amount: Math.max(0, totalCents),
    status: { label: statusLabel[quote.status], tone: tonos[statusChipClass(quote.status)] },
    warning: porVencer ? (dias < 0 ? 'Vigencia concluida' : `Vence en ${dias} d`) : undefined,
  }
}
