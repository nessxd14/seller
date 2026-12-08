import { describe, expect, it } from 'vitest'
import type { QuoteDraft } from '../../application/shared/models'
import { toQuoteRecord } from './cotizacionesKitMappers'

const quote: QuoteDraft = {
  id: '218', number: 'COT-2026-00218', customerId: 'c1', customerName: 'Cliente Uno', channel: 'mayoreo', status: 'draft',
  validUntil: '2026-12-20', terms: '', notes: '', generalDiscountCents: 0, createdAt: '2026-12-01T12:00:00Z', lines: [],
}
const ahora = new Date('2026-12-07T12:00:00Z').getTime()

describe('toQuoteRecord', () => {
  it('titula con el asunto y deja número, cliente y solicitante debajo', () => {
    const record = toQuoteRecord({ ...quote, asunto: 'Material escolar', solicitanteNombre: 'Ana' }, 90000, ahora)
    expect(record).toMatchObject({ id: '218', title: 'Material escolar', subtitle: 'COT-2026-00218 · Cliente Uno · Ana', amount: 90000 })
    expect(toQuoteRecord(quote, 90000, ahora)).toMatchObject({ title: 'Cliente Uno', subtitle: 'COT-2026-00218' })
  })

  it('no muestra importes negativos', () => {
    expect(toQuoteRecord(quote, -50, ahora).amount).toBe(0)
  })

  it('avisa la vigencia solo cuando falta una semana o menos y la cotización sigue viva', () => {
    expect(toQuoteRecord(quote, 1, ahora).warning).toBeUndefined()
    expect(toQuoteRecord({ ...quote, validUntil: '2026-12-10' }, 1, ahora).warning).toBe('Vence en 3 d')
    expect(toQuoteRecord({ ...quote, validUntil: '2026-12-01' }, 1, ahora).warning).toBe('Vigencia concluida')
    expect(toQuoteRecord({ ...quote, validUntil: '2026-12-01', status: 'converted' }, 1, ahora).warning).toBeUndefined()
  })
})
