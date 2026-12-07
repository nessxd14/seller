import { ArqueoCampana } from '../features/cash/arqueos/ArqueoCampana'
import { ChevronRight, HandCoins, Keyboard, LogOut, Settings } from 'lucide-react'

export function PosHeader({ active, user, onOpenSettings, onOpenShortcuts, onRegistrarPago, onSignOut, notify }: {
  active: string
  user?: { name: string; role: string }
  onOpenSettings: () => void
  onOpenShortcuts: () => void
  onRegistrarPago?: () => void
  onSignOut?: () => void
  notify: (message: string) => void
}) {
  return <header className="topbar">
    <div className="seller-breadcrumb" aria-label="Ubicación actual"><span>Seller</span><ChevronRight size={13} aria-hidden /><strong>{active}</strong></div>
    <div className="header-actions">
      <ArqueoCampana notify={notify} />
      {onRegistrarPago && <button type="button" className="icon-button" aria-label="Registrar pago" title="Registrar pago" onClick={onRegistrarPago}><HandCoins /></button>}
      <button type="button" className="icon-button" aria-label="Atajos de teclado" title="Atajos de teclado (F1)" onClick={onOpenShortcuts}><Keyboard /></button>
      <button type="button" className="icon-button" aria-label="Configuración" title="Configuración" onClick={onOpenSettings}><Settings /></button>
      {user && <span className="seller-session-name" title={user.role}>{user.name}</span>}
      {onSignOut && <button type="button" className="icon-button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={onSignOut}><LogOut /></button>}
    </div>
  </header>
}
