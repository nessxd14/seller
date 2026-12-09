import { Printer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePos } from '../context/PosContext'
import { Modal } from './Modal'
import d from './sale/KitDialogs.module.css'
import { ventaLineTotalCents } from '../domain/sales/ventaPricing'
import { empresaStore as empresa, loadEmpresaConfig } from '../config/empresaStore'
import { readDefaultPrintFormat, type PrintFormat } from './printFormat'
import { formatQtyWithUnit } from '../domain/sales/unitOfMeasure'

const money = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function TicketPreviewModal({ onClose }: { onClose: () => void }) {
  const { cart, subtotal, discount, total } = usePos()
  // Initializes from the Configuración > Impresión default (localStorage), but this
  // dropdown still overrides it for a single print — the page sets the default only.
  const [format,setFormat]=useState<PrintFormat>(readDefaultPrintFormat)
  const [reprint,setReprint]=useState(false)
  useEffect(() => { void loadEmpresaConfig() }, [])
  // Brief Caja-1 B1: esto es el carrito ANTES de cobrar — sin numero real todavía (lo
  // asigna _registrar_venta_nucleo recién al cobrar, ver PaymentModal/VentaTicket). El
  // título y el subtítulo lo dicen explícitamente para no confundirlo con un ticket ya
  // emitido; operationNumber (contador por pestaña en sessionStorage) ya no se muestra
  // como si fuera un número de documento.
  return <Modal title="Ticket previo" titleIcon={Printer} subtitle="Para que el cliente revise antes de pagar · no es comprobante" onClose={onClose} className={`${d.modal} ${d.ticketSize}`}><div className={d.paper}><div className={`ticket ${format}`}>{reprint&&<div className="reprint-mark">REIMPRESIÓN</div>}<div className="ticket-brand"><strong>{empresa.razonSocial}</strong><span>{empresa.direccion}</span><small>{empresa.ciudad}</small></div><div className="ticket-meta"><span>Pre-ticket (sin número)</span><span>{new Date().toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })}</span></div>{cart.map((item) => <div className="ticket-line" key={item.id}><span>{item.isCustomItem ? formatQtyWithUnit(item.cantidad, item.unidadMedida) : item.cantidad} × {item.nombre}{item.presentacionNombre && item.factorUnidadBase !== 1 ? ` (${item.presentacionNombre})` : ''}</span><strong>{money(ventaLineTotalCents(item) / 100)}</strong></div>)}<div className="ticket-totals"><div><span>Subtotal</span><span>Bs {money(subtotal)}</span></div><div><span>Descuento</span><span>− Bs {money(discount)}</span></div><div><strong>TOTAL</strong><strong>Bs {money(total)}</strong></div></div><p>¡Gracias por elegir {empresa.razonSocial}!</p></div></div>
    <div className={d.row} style={{ padding: '12px 24px 0' }}>
      <span className={d.label} style={{ margin: 0 }}>Papel</span>
      <div role="group" aria-label="Ancho del papel" className={d.seg}>{(['ticket-58', 'ticket-80'] as const).map((f) => <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}>{f === 'ticket-58' ? '58 mm' : '80 mm'}</button>)}</div>
      <span className={d.grow} />
      <label className={d.row} style={{ gap: 6, fontSize: 12, fontWeight: 600, color: '#334459' }}><input type="checkbox" checked={reprint} onChange={(e)=>setReprint(e.target.checked)}/> Marcar reimpresión</label>
    </div>
    <footer className={d.foot} style={{ background: '#fff', borderTop: 0 }}><button type="button" className={d.btn} onClick={onClose}>Volver</button><button type="button" className={d.primary} onClick={() => window.print()}><Printer /> Imprimir</button></footer></Modal>
}
