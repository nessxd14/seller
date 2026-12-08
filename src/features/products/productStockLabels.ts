import type { StockByLocation } from '../../infrastructure/supabase/ProductRepository.supabase'

// sucursal_id (2=Tienda, 1=Almacén Central) is the meaningful business location; ubicacion_id
// is a finer-grained bin within a sucursal (real ubicacion rows start at id 4, so a product's
// stock is spread across several ubicacion rows per sucursal). Show both together so the
// per-location breakdown is actually informative instead of a bare "Ubicación 27".
const sucursalName = (sucursalId?: number) => sucursalId === 2 ? 'Tienda' : sucursalId === 1 ? 'Almacén Central' : undefined

export const locationLabel = (row: StockByLocation) => {
  const sucursal = sucursalName(row.sucursalId)
  return sucursal ? `${sucursal} · Ubicación ${row.ubicacionId}` : `Ubicación ${row.ubicacionId}`
}
