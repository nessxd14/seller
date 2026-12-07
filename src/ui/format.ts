/** Formatos del kit. Montos SIEMPRE en centavos (enteros) para no arrastrar decimales. */
const bs = new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const money = (cents: number): string => 'Bs ' + bs.format(cents / 100)

/** «1 unidad», «3 unidades», «2 presentaciones»… */
export const plural = (n: number, singular: string, pluralForm?: string): string =>
  `${n} ${n === 1 ? singular : pluralForm ?? (/[aeiouáéó]$/i.test(singular) ? singular + 's' : singular + 'es')}`

const hora = new Intl.DateTimeFormat('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/La_Paz' })
const fechaHora = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/La_Paz' })

export const formatHour = (date: Date | number): string => hora.format(date)
export const formatDateTime = (date: Date | number): string => fechaHora.format(date)

export const cx = (...names: Array<string | false | null | undefined>): string => names.filter(Boolean).join(' ')
