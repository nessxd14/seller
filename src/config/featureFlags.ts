export const featureFlags = {
  quotations: true,
  orders: true,
  cash: true,
  credit: true,
  printing: true,
  // La copia local de pruebas puede usar los repositorios mock sin credenciales.
  // Si no se configura este modo, se conserva el backend Supabase existente.
  supabase: import.meta.env.VITE_POS_MODE !== 'mock',
  // Cargo automático a la cuenta del cliente en Hermes al confirmar una venta.
  // APAGADO a propósito (2026-08-01): registrar_cargo_saldo inserta un
  // movimiento_cuenta tipo CARGO (deuda), pero en este POS toda venta se cobra
  // completa antes de confirmarse — registrar_venta rechaza pagos que no cubran
  // el total y "Crédito" no existe como método en modo Supabase. Encenderlo
  // como está hoy le acumula al cliente una deuda por cada compra al contado.
  // No volver a encender esto sin definir primero la venta a crédito de punta a
  // punta (método de pago, condición, y qué contrapartida se registra).
  hermesCargoVenta: false,
  // Brief VTD: venta directa de almacén (abrir_venta/completar_venta/ajustar_venta_abierta/
  // anular_venta ya están desplegadas en Supabase — ver migración 2026-08-17). B1/B2
  // resueltos: numeración propia VTD-2026-NNNNN y bandeja como pestaña propia en Ventas.
  ventaDirectaAlmacen: true,
  // Brief Comisiones Fase 1: comision_regla/comision_vendedor/comision_devengo +
  // features/comisiones/. Solo POTENCIAL — DEVENGADA depende de Hermes (Fase 2).
  comisiones: true,
  // Brief "Seller: edición de pedido" (rama feat/editar-pedido): detalle con
  // ítems/surtido/línea de tiempo y sesión de edición en /pedidos/:id/editar. Depende de la
  // migración 2026-10-23_pedidos_edicion.sql. En false todo queda exactamente como antes
  // (es el camino de vuelta atrás).
  edicionPedido: true,
  // Rediseño dic 2026: marco y pantallas del kit de src/ui. En false se muestra la interfaz
  // anterior (es el camino de vuelta atrás).
  uiKit: true,
  // Catálogo local versionado (Fase 2): IndexedDB + catalogo_snapshot/catalogo_delta.
  // VITE_CATALOGO_LOCAL=0 vuelve al cargador anterior (lecturas paginadas de producto,
  // v_presentacion_precio e identificador). Se conserva una versión.
  catalogoLocal: import.meta.env.VITE_CATALOGO_LOCAL !== '0',
} as const

