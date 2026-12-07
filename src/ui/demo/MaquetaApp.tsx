import { useEffect, useState } from 'react'
import { Hammer } from 'lucide-react'
import '../base.css'
import { SellerShell } from '../shell/SellerShell'
import { PageHeader } from '../shell/PageHeader'
import { EmptyState, Surface } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Toast } from '../primitives/Toast'
import { useToast } from '../primitives/useToast'
import type { ModuleKey } from '../shell/navigation'
import { VentaDemo } from './VentaDemo'
import { CajaDemo } from './CajaDemo'
import { BorradoresDemo, ClientesDemo, CotizacionesDemo, SuspendidasDemo } from './ComercialDemo'
import { PedidosDemo } from './PedidosDemo'
import { VentaDirectaDemo } from './VentaDirectaDemo'
import { ConfiguracionDemo, InventarioDemo, ProductosDemo, ReportesDemo, TrasladosDemo } from './OperacionesDemo'
import s from './MaquetaApp.module.css'

const SLUGS: Record<ModuleKey, string> = {
  Venta: '', Suspendidas: 'suspendidas', Borradores: 'borradores', Cotizaciones: 'cotizaciones', Pedidos: 'pedidos', 'Venta Directa': 'venta-directa',
  Clientes: 'clientes', Pagos: 'pagos', Productos: 'productos', Inventario: 'inventario', Traslados: 'traslados', Caja: 'caja', Reportes: 'reportes',
  Comisiones: 'comisiones', Configuración: 'configuracion',
}
const PATHS = Object.fromEntries(Object.entries(SLUGS).map(([k, v]) => [k, v ? `/maqueta/${v}` : '/maqueta'])) as Record<ModuleKey, string>
const READY: ModuleKey[] = ['Venta', 'Caja', 'Pedidos', 'Venta Directa', 'Suspendidas', 'Borradores', 'Cotizaciones', 'Clientes', 'Productos', 'Inventario', 'Traslados', 'Reportes', 'Configuración']
const fromPath = (path: string): ModuleKey => {
  const slug = path.replace(/^\/maqueta\/?/, '').replace(/\/$/, '')
  return (Object.entries(SLUGS).find(([, v]) => v === slug)?.[0] as ModuleKey | undefined) ?? 'Venta'
}

/**
 * Vista previa navegable del kit en /maqueta y /maqueta/caja (sin sesión ni Supabase).
 * Sirve para revisar el diseño dentro de la app real, con todas las hojas viejas cargadas.
 */
export default function MaquetaApp() {
  const [active, setActive] = useState<ModuleKey>(() => fromPath(window.location.pathname))
  const [shiftOpen, setShiftOpen] = useState(true)
  const [toast, notify] = useToast()

  useEffect(() => {
    const onPop = () => setActive(fromPath(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const go = (key: ModuleKey) => {
    setActive(key)
    const path = PATHS[key]
    if (path !== window.location.pathname) window.history.pushState(null, '', path)
    window.scrollTo({ top: 0 })
  }

  return (
    <SellerShell active={active} onNavigate={go}
      branch={{ name: 'Sucursal Central', detail: shiftOpen ? 'Caja Tienda · Turno #01' : 'Caja Tienda · Sin turno abierto', online: shiftOpen }}
      counts={{ Pedidos: 3 }}
      topEnd={<span className={s.demo}><span className={s.dot} aria-hidden />Datos de demostración</span>}>
      {active === 'Venta' && <VentaDemo notify={notify} onOpenCash={() => go('Caja')} />}
      {active === 'Caja' && <CajaDemo notify={notify} onGo={go} onShiftChange={setShiftOpen} />}
      {active === 'Suspendidas' && <SuspendidasDemo notify={notify} onGo={go} />}
      {active === 'Borradores' && <BorradoresDemo notify={notify} onGo={go} />}
      {active === 'Cotizaciones' && <CotizacionesDemo notify={notify} onGo={go} />}
      {active === 'Pedidos' && <PedidosDemo notify={notify} onGo={go} />}
      {active === 'Venta Directa' && <VentaDirectaDemo notify={notify} onGo={go} />}
      {active === 'Clientes' && <ClientesDemo notify={notify} onGo={go} />}
      {active === 'Productos' && <ProductosDemo />}
      {active === 'Inventario' && <InventarioDemo notify={notify} onGo={go} />}
      {active === 'Traslados' && <TrasladosDemo notify={notify} onGo={go} />}
      {active === 'Reportes' && <ReportesDemo notify={notify} onGo={go} />}
      {active === 'Configuración' && <ConfiguracionDemo notify={notify} onGo={go} />}
      {!READY.includes(active) && (
        <>
          <PageHeader title={active} />
          <Surface>
            <EmptyState icon={Hammer} title="Pantalla pendiente en el kit"
              description={active === 'Pagos' || active === 'Comisiones' ? 'Esta pantalla no estaba en la maqueta de Codex.' : 'Se rehace con los mismos componentes en la siguiente tanda.'}
              action={<Button variant="primary" onClick={() => go('Venta')}>Ir a Venta</Button>} />
          </Surface>
        </>
      )}
      <Toast message={toast} />
    </SellerShell>
  )
}
