const ritmo = 'cubic-bezier(.2,.7,.25,1)'

export function admiteMovimientoAdjuntos() {
  return typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function cerrarConMovimiento(dialogo: HTMLElement | null, cerrar: () => void) {
  if (!admiteMovimientoAdjuntos() || !dialogo || typeof dialogo.animate !== 'function') {
    cerrar()
    return
  }
  dialogo.inert = true
  const salida = dialogo.animate([
    { opacity: 1, transform: 'translateY(0) scale(1)' },
    { opacity: 0, transform: 'translateY(12px) scale(.985)' },
  ], { duration: 180, easing: ritmo, fill: 'forwards' })
  const fondo = dialogo.parentElement?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' })
  void salida.finished.catch(() => {}).then(() => {
    if (dialogo.isConnected) cerrar()
    salida.cancel()
    fondo?.cancel()
  })
}

export function trasladarFichaAdjunto(origen: DOMRect, destino: HTMLElement, capa: HTMLElement, demora: number) {
  if (!admiteMovimientoAdjuntos() || typeof destino.animate !== 'function') return
  const marco = capa.getBoundingClientRect()
  const llegada = destino.getBoundingClientRect()
  const cuerpo = destino.closest('.modal-body')?.getBoundingClientRect() ?? marco
  if (origen.bottom < cuerpo.top || origen.top > cuerpo.bottom || llegada.bottom < cuerpo.top || llegada.top > cuerpo.bottom) return

  const ficha = destino.cloneNode(true) as HTMLElement
  const { backgroundColor, color } = getComputedStyle(destino)
  ficha.classList.add('ped-adjunto-ficha-vuelo')
  ficha.style.backgroundColor = backgroundColor
  ficha.style.color = color
  capa.append(ficha)
  const punto = ({ x, y, width, height }: DOMRect) => ({ x: x - marco.x + width/2 - 19, y: y - marco.y + height/2 - 19 })
  const a = punto(origen)
  const b = punto(llegada)
  const viaje = ficha.animate([
    { opacity: 0, transform: `translate(${a.x}px,${a.y}px) scale(.8)` },
    { opacity: 1, offset: .24, transform: `translate(${a.x + (b.x-a.x)*.23}px,${a.y + (b.y-a.y)*.23 - 20}px) rotate(-8deg)` },
    { opacity: 1, offset: .8, transform: `translate(${b.x}px,${b.y - 4}px) scale(.96)` },
    { opacity: 0, transform: `translate(${b.x}px,${b.y}px) scale(.65)` },
  ], { duration: 390, delay: demora, fill: 'backwards', easing: ritmo })
  destino.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'scale(1)' }],
    { duration: 190, delay: demora + 280, fill: 'backwards', easing: ritmo })
  void viaje.finished.catch(() => {}).then(() => ficha.remove())
}

export function retirarFilaAdjunto(fila: HTMLElement | null, capa: HTMLElement | null) {
  if (!fila || !capa || !admiteMovimientoAdjuntos() || typeof fila.animate !== 'function') return
  const retirada = fila.cloneNode(true) as HTMLElement
  retirada.classList.add('ped-adjunto-fila-retirada')
  retirada.removeAttribute('data-ficha')
  const rect = fila.getBoundingClientRect()
  const marco = capa.getBoundingClientRect()
  const posicion = `translate(${rect.x - marco.x}px,${rect.y - marco.y}px)`
  retirada.style.width = `${rect.width}px`
  capa.append(retirada)
  const salida = retirada.animate([
    { opacity: 1, transform: posicion },
    { opacity: 0, transform: `${posicion} translateX(14px) scale(.96)` },
  ], { duration: 210, easing: ritmo })
  void salida.finished.catch(() => {}).then(() => retirada.remove())
}
