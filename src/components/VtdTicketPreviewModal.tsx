import { Printer, QrCode } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Modal } from './Modal'
import d from './sale/KitDialogs.module.css'
import { DocQr } from './DocQr'
import { qrContentForVtd, tryDocumentQr } from '../domain/documents/qrContent'
import { featureFlags } from '../config/featureFlags'
import { empresaStore as empresa } from '../config/empresaStore'
import { readDefaultPrintFormat, type PrintFormat } from './printFormat'
import type { VentaDirectaRecord } from '../application/shared/models'

const money = (cents: number) => (cents / 100).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * Brief VTD 2.3 — ticket del VTD, reutilizando la infraestructura térmica del documento
 * ROARI v1.1 (mismas clases .ticket/.ticket-58/.ticket-80 y las reglas @media print de
 * workflows.css). Lleva, como mínimo: identificador (numero VTD-2026-NNNNN, ver B1),
 * QR para preparación y verificación en Almacén, marca "VENTA DIRECTA", modo PAGADO/POR
 * COBRAR bien visible, y cantidades en unidades de PRESENTACIÓN (nunca base).
 */
export function VtdTicketPreviewModal({ venta, onClose }: { venta: VentaDirectaRecord; onClose: () => void }) {
  const [format, setFormat] = useState<PrintFormat>(readDefaultPrintFormat)
  const [qrListo, setQrListo] = useState('')
  const [qrError, setQrError] = useState(false)
  const content = tryDocumentQr(() => qrContentForVtd(venta.id)) ?? ''
  const preparandoQr = Boolean(content && qrListo !== content)
  const ready = useCallback(() => { setQrListo(content); setQrError(false) }, [content])
  const failed = useCallback(() => setQrError(true), [])
  return (
    <Modal title="Solicitud a almacén" titleIcon={QrCode} subtitle={`${venta.numero} · ticket de venta directa · documento no fiscal`} onClose={onClose} className={`${d.modal} ${d.ticketSize} ${d.green}`}>
      <div className={d.paper}>
      <div className={`ticket ${format} ticket-vtd`}>
        <div className="vtd-badge">VENTA DIRECTA</div>
        <div className="ticket-brand">
          <strong>{empresa.razonSocial}</strong>
          <span>{empresa.direccion}</span>
          <small>{empresa.ciudad}</small>
        </div>
        <div className="ticket-meta">
          <span>{venta.numero}</span>
          <span>{new Date(venta.creadoEn).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })}</span>
        </div>
        <div className={`vtd-modo-pill ${venta.modo === 'PRECOBRADO' ? 'pagado' : 'por-cobrar'}`}>
          {venta.modo === 'PRECOBRADO' ? 'PAGADO' : 'POR COBRAR'}
        </div>
        {venta.lines.map((line) => (
          <div className="ticket-line" key={line.id}>
            <span>{line.cantidadPresentacion} × {line.name}{line.presentacionNombre ? ` (${line.presentacionNombre})` : ''}</span>
            <strong>{money(line.precioUnitarioCents * line.cantidadPresentacion)}</strong>
          </div>
        ))}
        <div className="ticket-totals">
          <div><span>Subtotal</span><span>Bs {money(venta.subtotalCents)}</span></div>
          <div><span>Descuento</span><span>− Bs {money(venta.discountCents)}</span></div>
          <div><strong>TOTAL</strong><strong>Bs {money(venta.totalCents)}</strong></div>
        </div>
        <div className="vtd-barcode-wrap">
          {content ? <DocQr content={content} className="vtd-documento-qr" resolution={320} margin={4} onReady={ready} onError={failed} /> : <small>QR de Almacén no disponible</small>}
          <small>{venta.numero}</small>
        </div>
        {content && <p>Entregar contra este ticket en Almacén Central</p>}
      </div>
      </div>
      <div className={d.row} style={{ padding: '12px 24px 0' }}>
        <span className={d.label} style={{ margin: 0 }}>Papel</span>
        <div role="group" aria-label="Ancho del papel" className={d.seg}>{(['ticket-58', 'ticket-80'] as const).map((f) => <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}>{f === 'ticket-58' ? '58 mm' : '80 mm'}</button>)}</div>
        <span className={d.grow} />
        <span className={d.pill} style={venta.modo === 'PRECOBRADO' ? { background: '#14243c', color: '#fff' } : undefined}>{venta.modo === 'PRECOBRADO' ? 'Pagado' : 'Por cobrar en caja'}</span>
      </div>
      <footer className={d.foot} style={{ background: '#fff', borderTop: 0 }}>
        {qrError && <small role="alert" style={{ color: '#9f342c' }}>No se pudo generar el QR. Cierra y vuelve a abrir el ticket.</small>}
        <button type="button" className={d.btn} onClick={onClose}>Seguir vendiendo</button>
        <button type="button" aria-label={preparandoQr ? 'Preparando QR…' : 'Imprimir'} className={`${d.primary} ${d.primaryGreen}`} disabled={preparandoQr || qrError || (!content && featureFlags.supabase)} onClick={() => window.print()}><Printer /> {preparandoQr ? 'Preparando QR…' : 'Imprimir ticket'}</button>
      </footer>
    </Modal>
  )
}
