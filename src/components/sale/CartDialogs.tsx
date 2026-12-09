import { useEffect, useState } from 'react'
import { type CartCustomer } from '../../context/PosContext'
import { Modal } from '../Modal'
import { SellerCustomItemDialog } from '../SellerCustomItemDialog'
import { SuspendedSalesModal } from '../SuspendedSalesModal'
import { PaymentModal } from '../PaymentModal'
import { TicketPreviewModal } from '../TicketPreviewModal'
import { VtdTicketPreviewModal } from '../VtdTicketPreviewModal'
import { VtdPaymentModal } from '../VtdPaymentModal'
import { CobrarVtdPickerModal } from '../CobrarVtdPickerModal'
import { GuardarBorradorModal } from '../GuardarBorradorModal'
import { TrasladoQr } from '../TrasladoQr'
import { CartReview } from '../CartReview'
import type { CustomerRecord } from '../../application/shared/models'
import { customerService } from '../../infrastructure/services'
import { PagoModal } from '../PagoModal'
import type { CartOperation } from './useCartOperation'

/** Anticipo desde el carrito: usa el mismo formulario de Registrar pago (motivo obligatorio y lista de pedidos). */
function AnticipoPago({ cliente, onClose, notify }: { cliente: CartCustomer | null; onClose: () => void; notify: (message: string) => void }) {
  const clienteId = cliente?.id
  const [record, setRecord] = useState<CustomerRecord | null | undefined>(clienteId ? undefined : null)
  useEffect(() => {
    if (!clienteId) return
    let active = true
    void customerService.getById(clienteId).then(found => { if (active) setRecord(found) }).catch(() => { if (active) setRecord(null) })
    return () => { active = false }
  }, [clienteId])
  if (record === undefined) return null
  return <PagoModal initialCustomer={record ?? undefined} initialTab="anticipo" onClose={onClose} notify={notify} />
}

/** Diálogos que abre el carrito. Se montan igual desde el carrito anterior y el del kit. */
export function CartDialogs({ op }: { op: CartOperation }) {
  const { vtdCobroSeleccionadas, channel, cart, subtotal, total, discount, addCustomItem, customer, mode, pedidoAlmacen, customItemOpen, setCustomItemOpen, originStock, invalidateOriginStock, paymentOpen, setPaymentOpen, ticketOpen, setTicketOpen, reviewOpen, setReviewOpen, anticipoOpen, setAnticipoOpen, trasladoCreado, setTrasladoCreado, guardarBorradorOpen, setGuardarBorradorOpen, guardandoBorrador, guardarBorradorError, guardarBorrador, vtdSubmitting, vtdError, vtdPaymentOpen, setVtdPaymentOpen, vtdResult, setVtdResult, abrirVentaDirecta, vtdCobroPickerOpen, setVtdCobroPickerOpen, pedidoBs, agregarVtdCobro, notify } = op
  return <>
    {op.suspendedOpen && <SuspendedSalesModal onRestore={(sale) => op.restore(sale)} onClose={() => op.setSuspendedOpen(false)} />}
    {customItemOpen && <SellerCustomItemDialog title="Agregar ítem personalizado" subtitle="Venta de mostrador · Sin movimiento de inventario"
      action="Agregar al carrito" onClose={() => setCustomItemOpen(false)} onConfirm={addCustomItem} withSin={mode === 'venta'} />}
    {paymentOpen && <PaymentModal onClose={() => setPaymentOpen(false)} onCheckoutSuccess={() => invalidateOriginStock()} />}{ticketOpen && <TicketPreviewModal onClose={() => setTicketOpen(false)} />}
    {vtdPaymentOpen && <VtdPaymentModal total={pedidoAlmacen ? pedidoBs : total} submitting={vtdSubmitting} error={vtdError} onClose={() => setVtdPaymentOpen(false)} onConfirm={(payments) => void abrirVentaDirecta(payments)} />}
    {vtdResult && <VtdTicketPreviewModal venta={vtdResult} onClose={() => setVtdResult(null)} />}
    {trasladoCreado && <Modal title="Solicitud de traslado creada" subtitle={trasladoCreado.numero} onClose={() => setTrasladoCreado(null)}>
      <div className="modal-body"><TrasladoQr id={trasladoCreado.id} numero={trasladoCreado.numero} /></div>
      <footer className="modal-actions"><button className="primary-button" onClick={() => setTrasladoCreado(null)}>Listo</button></footer>
    </Modal>}
    {vtdCobroPickerOpen && <CobrarVtdPickerModal yaSeleccionadas={vtdCobroSeleccionadas.map((v) => v.ventaId)} onClose={() => setVtdCobroPickerOpen(false)} onAdd={agregarVtdCobro} />}
    {guardarBorradorOpen && <GuardarBorradorModal submitting={guardandoBorrador} error={guardarBorradorError} onClose={() => setGuardarBorradorOpen(false)} onConfirm={(titulo) => void guardarBorrador(titulo)} />}
    {anticipoOpen && <AnticipoPago cliente={customer} onClose={() => setAnticipoOpen(false)} notify={notify} />}
    {reviewOpen && <CartReview items={cart} channel={channel} originStock={originStock} customer={customer} subtotal={subtotal} discount={discount} total={total} onClose={() => setReviewOpen(false)} onCheckout={() => { setReviewOpen(false); setPaymentOpen(true) }} />}
  </>
}
