import type { CambioMetodoRepository } from '../../application/ports/repositories'
import type { CambioMetodoSolicitud } from '../../application/shared/models'
import { mockAuthSessionProvider } from './MockAuthSessionProvider'

// Réplica mínima de las RPC reales: solo pide el cajero, resuelven las cuentas de anulador_autorizado.
const APROBADORES = new Set(['nessxd14@gmail.com', 'piterali.argana@gmail.com'])
const DETALLE_MIN = 10
const NOTA_RECHAZO_MIN = 5

let solicitudes: CambioMetodoSolicitud[] = []
let sequence = 0

const actor = async () => {
  const session = await mockAuthSessionProvider.getSession()
  const email = session?.user.email ?? session?.user.name ?? 'Usuario POS'
  return { email, puede: APROBADORES.has(session?.user.email ?? '') }
}
const exigirAprobador = async () => {
  const a = await actor()
  if (!a.puede) throw Object.assign(new Error('Solo Ness o el gerente pueden resolver solicitudes de cambio de método.'), { code: '42501' })
  return a
}

export const cambioMetodoMockRepository: CambioMetodoRepository & { reset(): void; sembrar(s: CambioMetodoSolicitud[]): void } = {
  reset() { solicitudes = []; sequence = 0 },
  sembrar(s) { solicitudes = [...s] },
  async solicitar({ ventaPagoId, metodoNuevo, motivoTipo, detalle }) {
    const a = await actor()
    if (detalle.trim().length < DETALLE_MIN) throw new Error('Escribe el detalle del cambio (entre 10 y 300 caracteres).')
    if (solicitudes.some((s) => s.ventaPagoId === ventaPagoId && s.estado === 'SOLICITADA')) throw new Error('Ya hay una solicitud de cambio de método pendiente.')
    const id = String(++sequence)
    solicitudes = [{
      id, ventaId: ventaPagoId, numero: `VTA-MOCK-${id}`, ventaPagoId, sesionCajaId: '1', sesionEstado: 'ABIERTA',
      metodoAnterior: metodoNuevo === 'EFECTIVO' ? 'QR' : 'EFECTIVO', metodoNuevo, montoBs: 0, motivoTipo, detalle: detalle.trim(),
      estado: 'SOLICITADA', solicitadoPor: a.email, solicitadoEn: new Date().toISOString(), bancoHint: { tipo: 'NO_ENCONTRADO' },
    }, ...solicitudes]
    return { solicitudId: id, ventaId: ventaPagoId, numero: `VTA-MOCK-${id}`, estado: 'SOLICITADA' }
  },
  async retirar(solicitudId) {
    const a = await actor()
    const s = solicitudes.find((x) => x.id === solicitudId && x.estado === 'SOLICITADA' && x.solicitadoPor === a.email)
    if (!s) throw new Error(`La solicitud ${solicitudId} no está pendiente o no es tuya.`)
    solicitudes = solicitudes.map((x) => (x.id === solicitudId ? { ...x, estado: 'RETIRADA', resueltoPor: a.email, resueltoEn: new Date().toISOString() } : x))
  },
  async aprobar(solicitudId, nota) {
    const a = await exigirAprobador()
    if (!solicitudes.some((x) => x.id === solicitudId && x.estado === 'SOLICITADA')) throw new Error(`La solicitud ${solicitudId} ya no está pendiente.`)
    solicitudes = solicitudes.map((x) => (x.id === solicitudId ? { ...x, estado: 'APROBADA', resueltoPor: a.email, resueltoEn: new Date().toISOString(), notaResolucion: nota?.trim() || undefined, bancoHint: undefined } : x))
  },
  async rechazar(solicitudId, nota) {
    const a = await exigirAprobador()
    if (nota.trim().length < NOTA_RECHAZO_MIN) throw new Error('Indica al cajero por qué se rechaza (mínimo 5 caracteres).')
    if (!solicitudes.some((x) => x.id === solicitudId && x.estado === 'SOLICITADA')) throw new Error(`La solicitud ${solicitudId} ya no está pendiente.`)
    solicitudes = solicitudes.map((x) => (x.id === solicitudId ? { ...x, estado: 'RECHAZADA', resueltoPor: a.email, resueltoEn: new Date().toISOString(), notaResolucion: nota.trim(), bancoHint: undefined } : x))
  },
  async listar(estado = 'SOLICITADA', limite = 50) {
    const a = await actor()
    return solicitudes.filter((s) => (estado === null || s.estado === estado) && (a.puede || s.solicitadoPor === a.email)).slice(0, limite)
  },
}
