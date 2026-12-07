import { SellerCustomItemDialog } from '../../../components/SellerCustomItemDialog'
import type { CambioPedido } from '../../../domain/orders/pedidoEdicion.types'

export function ItemPersonalizadoModal({ onAplicar, onClose }: { onAplicar: (cambio: CambioPedido) => void; onClose: () => void }) {
  return <SellerCustomItemDialog title="Ítem personalizado" subtitle="Agrega un ítem fuera del catálogo a la edición del pedido."
    action="Agregar a la edición" allowDecimals onClose={onClose} onConfirm={({ descripcion, cantidad, precio, unidadMedida }) => onAplicar({
      op: 'agregar', producto_id: null, presentacion_id: null, cantidad_presentacion: cantidad, precio_unitario: precio,
      descuento_pct: 0, es_personalizado: true, descripcion, unidad_medida: unidadMedida, cantidad_compra: 0,
    })} />
}
