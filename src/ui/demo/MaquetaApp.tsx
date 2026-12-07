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
import s from './MaquetaApp.module.css'

const PATHS: Partial<Record<ModuleKey, string>> = { Venta: '/maqueta', Caja: '/maqueta/caja' }
const fromPath = (path: string): ModuleKey => (/^\/maqueta\/caja\/?$/.test(path) ? 'Caja' : 'Venta')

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
    if (path && path !== window.location.pathname) window.history.pushState(null, '', path)
    window.scrollTo({ top: 0 })
  }

  return (
    <SellerShell active={active} onNavigate={go}
      branch={{ name: 'Sucursal Central', detail: shiftOpen ? 'Caja Tienda · Turno #01' : 'Caja Tienda · Sin turno abierto', online: shiftOpen }}
      counts={{ Pedidos: 3 }}
      topEnd={<span className={s.demo}><span className={s.dot} aria-hidden />Datos de demostración</span>}>
      {active === 'Venta' && <VentaDemo notify={notify} onOpenCash={() => go('Caja')} />}
      {active === 'Caja' && <CajaDemo notify={notify} onGo={go} onShiftChange={setShiftOpen} />}
      {active !== 'Venta' && active !== 'Caja' && (
        <>
          <PageHeader title={active} />
          <Surface>
            <EmptyState icon={Hammer} title="Pantalla pendiente en el kit"
              description="Esta tanda trae Venta y Caja. Las demás pantallas se rehacen con los mismos componentes."
              action={<Button variant="primary" onClick={() => go('Venta')}>Ir a Venta</Button>} />
          </Surface>
        </>
      )}
      <Toast message={toast} />
    </SellerShell>
  )
}
