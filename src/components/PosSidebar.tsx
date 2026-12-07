import { ArrowLeftRight, BarChart3, Boxes, ClipboardList, FileText, LayoutGrid, PauseCircle, Percent, Receipt, Save, Settings, ShoppingBag, Users, WalletCards, Warehouse } from 'lucide-react'
import { useEffect, useState } from 'react'
import { empresaStore as empresa } from '../config/empresaStore'
import sellerMark from '../assets/seller-marca.png'
import { useCashSession } from '../context/CashSessionContext'
import { turnoService } from '../infrastructure/services'
import { featureFlags } from '../config/featureFlags'

const navigation = [
  {
    label: 'Ventas',
    items: [
      ['Venta', ShoppingBag], ['Suspendidas', PauseCircle], ['Borradores', Save],
      ['Cotizaciones', FileText], ['Pedidos', ClipboardList], ['Venta Directa', Warehouse],
    ],
  },
  {
    label: 'Operaciones',
    items: [
      ['Clientes', Users], ['Pagos', Receipt], ['Productos', LayoutGrid], ['Inventario', Boxes], ['Traslados', ArrowLeftRight],
      ['Caja', WalletCards], ['Reportes', BarChart3], ['Comisiones', Percent], ['Configuración', Settings],
    ],
  },
] as const

// Brief Caja-1 B2: el pie ya no es texto fijo — refleja el turno real ("Caja Tienda ·
// Turno de <nombre>" o "Caja cerrada"). En modo mock no hay turno de cajero (ver
// CashPage.tsx), así que conserva el texto de siempre.
function useTurnoFooterLabel(sessionId: string | null): string {
  const [label, setLabel] = useState('Caja 01 · En línea')
  useEffect(() => {
    if (!featureFlags.supabase) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- refleja el turno abierto/cerrado en cuanto cambia sessionId
    if (!sessionId) { setLabel('Caja cerrada'); return }
    let cancelled = false
    void turnoService.getSesionAbierta().then((sesion) => {
      if (cancelled) return
      setLabel(sesion ? `${sesion.cajaNombre} · Turno de ${sesion.abiertaPor ?? 'cajero'}` : 'Caja cerrada')
    })
    return () => { cancelled = true }
  }, [sessionId])
  return label
}

export function PosSidebar({ active = 'Venta', onNavigate = () => undefined }: { active?: string; onNavigate?: (name: string) => void }) {
  const { sessionId } = useCashSession()
  const turnoLabel = useTurnoFooterLabel(sessionId)
  return <aside className="sidebar">
    <div className="brand">
      <div className="brand-mark" aria-hidden="true"><img src={sellerMark} alt="" /></div>
      <div><strong>Seller</strong><span>{['Cation', empresa.ciudad.split(' · ')[0]].filter(Boolean).join(' · ')}</span></div>
    </div>
    <nav aria-label="Navegación principal">
      {navigation.map(({ label, items }) => <div className="seller-nav-group" key={label} role="group" aria-label={label}>
        <span className="seller-nav-label" aria-hidden="true">{label}</span>
        {items.map(([name, Icon]) => <button
          key={name} type="button" onClick={() => onNavigate(name)} className={name === active ? 'active' : ''}
          aria-current={name === active ? 'page' : undefined} aria-label={name} title={name}
        ><Icon aria-hidden="true" /><span>{name}</span></button>)}
      </div>)}
    </nav>
    <div className="sidebar-footer"><span className={`status-dot ${sessionId ? '' : 'status-dot-off'}`} /><div><strong>Sucursal Central</strong><small>{turnoLabel}</small></div></div>
  </aside>
}
