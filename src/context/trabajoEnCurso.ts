import { useEffect, useSyncExternalStore } from 'react'

/**
 * «Hay trabajo en curso»: señal compartida para no recargar la app (aviso de versión nueva)
 * mientras alguien está a mitad de algo. Cada pantalla registra su motivo mientras dure
 * (`useTrabajoEnCurso(activo, motivo)`) y lo quita al terminar o desmontarse.
 *
 * Es un almacén de módulo y no un Provider de React: el Seller tiene varios marcos (kit,
 * POS viejo, celular, piso) y la señal tiene que llegar a todos sin envolver cada uno.
 *
 * Quién se registra hoy: carrito con líneas (PosPage), edición de pedido con cambios,
 * pedido de piso con líneas o enviándose, traslado de piso (pedir/recibir) y «Es mía» en
 * curso. Los formularios en ventana (cobro, pago, VTD, arqueo, cierre, editor de cotización)
 * se detectan aparte, por cualquier ventana modal abierta (ver `hayVentanaModalAbierta`).
 */

const activos = new Map<symbol, string>()
const oyentes = new Set<() => void>()
let version = 0

const avisar = () => { version++; oyentes.forEach((oyente) => oyente()) }

export const registrarTrabajo = (motivo: string): (() => void) => {
  const id = Symbol(motivo)
  activos.set(id, motivo)
  avisar()
  return () => { if (activos.delete(id)) avisar() }
}

export const motivosTrabajoEnCurso = (): string[] => [...activos.values()]

const suscribir = (oyente: () => void) => { oyentes.add(oyente); return () => { oyentes.delete(oyente) } }
const leerVersion = () => version

/** Registra `motivo` como trabajo en curso mientras `activo` sea true. */
export function useTrabajoEnCurso(activo: boolean, motivo: string): void {
  useEffect(() => (activo ? registrarTrabajo(motivo) : undefined), [activo, motivo])
}

/** true si alguna pantalla registró trabajo en curso. */
export function useHayTrabajoRegistrado(): boolean {
  useSyncExternalStore(suscribir, leerVersion, leerVersion)
  return activos.size > 0
}

/** Cualquier ventana modal abierta (Dialog del kit = `<dialog open>`, Modal viejo = aria-modal). */
export const SELECTOR_VENTANA_MODAL = 'dialog[open], [role="dialog"][aria-modal="true"]'
export const hayVentanaModalAbierta = (raiz: ParentNode = document): boolean => raiz.querySelector(SELECTOR_VENTANA_MODAL) !== null
