import type { usePagoMixto } from '../hooks/usePagoMixto'
import { NumberField } from './NumberField'

const dinero = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function PagoMixtoFields({ pago }: { pago: ReturnType<typeof usePagoMixto> }) {
  return <>
    <div className="mixed-fields">
      <label>Efectivo (Bs)
        <NumberField syncWhilePristine min={0} max={pago.total} value={pago.efectivo} onCommit={(value) => pago.actualizar('efectivo', value)} />
      </label>
      <div className="mixed-digital-field">
        <label>{pago.medioDigital === 'qr' ? 'QR' : 'Transferencia'} (Bs)
          <NumberField syncWhilePristine min={0} max={pago.total} value={pago.digital} onCommit={(value) => pago.actualizar('digital', value)} />
        </label>
        <select aria-label="Método del importe digital" value={pago.medioDigital} onChange={(event) => pago.setMedioDigital(event.target.value === 'qr' ? 'qr' : 'transfer')}>
          <option value="qr">QR</option><option value="transfer">Transferencia</option>
        </select>
      </div>
      <label>Recibido en efectivo (Bs)
        <NumberField min={0} value={pago.efectivo > 0 ? pago.recibido : 0} disabled={!pago.efectivo} onCommit={pago.setRecibido} />
        <small>Opcional. Se usa para calcular el cambio.</small>
      </label>
    </div>
    {pago.recibidoInsuficiente && <p className="mock-note payment-error" role="alert">El efectivo recibido debe cubrir la parte en efectivo.</p>}
    <div className={`mixed-status ${pago.recibidoInsuficiente ? '' : 'valid'}`}>
      <span>Total distribuido</span><strong>Bs {dinero(pago.total)}</strong>
      {pago.efectivo > 0 && pago.recibido >= pago.efectivo && <small>Cambio en efectivo: Bs {dinero(pago.recibido - pago.efectivo)}</small>}
    </div>
  </>
}
