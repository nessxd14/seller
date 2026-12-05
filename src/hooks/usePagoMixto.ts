import { useState } from 'react'
import type { SaleCheckoutPayment } from '../application/ports/repositories'

type Parte = 'efectivo' | 'digital'
type MetodoDigital = 'qr' | 'transfer'
const centavos = (bs: number) => Math.round(bs * 100)

export function usePagoMixto(total: number) {
  const totalCents = Math.max(0, centavos(total))
  const [ultimaEdicion, setUltimaEdicion] = useState<{ parte: Parte; cents: number }>({ parte: 'efectivo', cents: 0 })
  const [recibido, setRecibido] = useState(0)
  const [medioDigital, setMedioDigital] = useState<MetodoDigital>('qr')
  const montoEditado = Math.min(totalCents, ultimaEdicion.cents)
  const efectivoCents = ultimaEdicion.parte === 'efectivo' ? montoEditado : totalCents - montoEditado
  const digitalCents = totalCents - efectivoCents
  const recibidoCents = centavos(recibido)
  const recibidoInsuficiente = recibidoCents > 0 && recibidoCents < efectivoCents

  const actualizar = (parte: Parte, bs: number) => {
    const cents = Math.max(0, Math.min(totalCents, centavos(bs)))
    if (cents !== (parte === 'efectivo' ? efectivoCents : digitalCents)) setUltimaEdicion({ parte, cents })
  }

  const pagos = (): SaleCheckoutPayment[] => {
    const lista: SaleCheckoutPayment[] = []
    if (efectivoCents > 0) lista.push({
      method: 'cash', amountCents: efectivoCents, ...(recibidoCents > 0 ? { receivedCents: recibidoCents } : {}),
    })
    if (digitalCents > 0) lista.push({ method: medioDigital, amountCents: digitalCents })
    return lista
  }

  return {
    total: totalCents / 100,
    efectivo: efectivoCents / 100,
    digital: digitalCents / 100,
    recibido, setRecibido, medioDigital, setMedioDigital,
    actualizar, recibidoInsuficiente, pagos,
  }
}
