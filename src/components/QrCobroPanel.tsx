import { Check } from 'lucide-react'
import { useState } from 'react'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const mmss = (segundos: number) => `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
const hhmm = (d: Date) => d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })

export type FaseQrCobro = 'previa' | 'esperando' | 'pagado'

/** Imagen del QR; sin URL o si falla la carga, un recuadro blanco (nunca una imagen rota). */
export function ImagenQrTienda({ url, tamano = 200 }: { url: string | null; tamano?: number }) {
  const [fallida, setFallida] = useState<string | null>(null)
  const estilo = { width: tamano, height: tamano }
  if (!url || fallida === url) return <div className="qr-cobro-imagen qr-cobro-imagen-vacia" style={estilo}>QR de la tienda — pídalo al cajero</div>
  return <img className="qr-cobro-imagen" style={estilo} src={url} alt="QR de la tienda" onError={() => setFallida(url)} />
}

/**
 * QR estático de la tienda en el cobro: imagen, monto exacto, estado y avisos. El mismo panel sirve para el cajero
 * antes de cobrar (`previa`), mientras espera al banco (`esperando`) y cuando el banco ya confirmó (`pagado`).
 * No hay cuenta regresiva ni «QR vencido»: eso es del modo API.
 */
export function QrCobroPanel({ fase, imagenUrl, montoBs, ticket, segundos, confirmadoEn, onOtraForma }: { fase: FaseQrCobro; imagenUrl: string | null; montoBs: number; ticket?: string | null; segundos?: number; confirmadoEn?: Date; onOtraForma?: () => void }) {
  if (fase === 'pagado') {
    return <div className="qr-cobro-pagado" role="status">
      <span className="qr-cobro-check" aria-hidden="true"><Check /></span>
      <strong>Pago recibido · Bs {money(montoBs)}</strong>
      <p>El pago llegó al banco{confirmadoEn ? ` ${hhmm(confirmadoEn)}` : ''} · el ticket se cierra solo</p>
    </div>
  }
  return <div className="qr-cobro-panel">
    <ImagenQrTienda url={imagenUrl} />
    <div className="qr-cobro-datos">
      <strong className="qr-cobro-monto">Bs {money(montoBs)}</strong>
      <p className="qr-cobro-sub">{ticket ? `${ticket} · ` : ''}QR de la tienda</p>
      {fase === 'esperando' && <span className="qr-cobro-chip">Esperando al banco</span>}
      <p className="qr-cobro-linea">El cliente escanea y paga el monto exacto{segundos != null ? ` · esperando ${mmss(segundos)}` : ''}</p>
      <p className="qr-cobro-aviso" role="note">No entregues la mercadería hasta ver «Pago recibido».</p>
      {onOtraForma && <button type="button" className="secondary-button" onClick={onOtraForma}>Cobrar de otra forma</button>}
    </div>
  </div>
}
