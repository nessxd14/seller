import type { ReactNode } from 'react'
import { HandCoins, Keyboard, LogOut } from 'lucide-react'
import { empresaStore as empresa } from '../config/empresaStore'
import { useCashSession } from '../context/CashSessionContext'
import { ArqueoCampana } from '../features/cash/arqueos/ArqueoCampana'
import { Button, SellerShell, type ModuleKey } from '../ui'
import { useTurnoFooterLabel } from './useTurnoFooterLabel'
import s from './KitShell.module.css'

export interface KitShellProps {
  active: string
  onNavigate: (name: string) => void
  isEnabled: (name: string) => boolean
  user?: { name: string; role: string }
  onOpenShortcuts: () => void
  onRegistrarPago?: () => void
  onSignOut?: () => void
  notify: (message: string) => void
  /** Venta usa la grilla propia; el resto de los módulos lleva `module-mode`. */
  esVenta: boolean
  /** La pantalla ya es del kit: no se envuelve en las clases anteriores. */
  pantallaKit?: boolean
  modo: string
  /** Pantalla actual. */
  children: ReactNode
  /** Avisos y modales que PosPage pinta fuera del área de trabajo. */
  extras?: ReactNode
}

/**
 * Marco nuevo (`SellerShell`) alrededor de las pantallas actuales. Estas todavía cuelgan sus
 * estilos y variables de `.app-shell.pos-root.seller-shell`, así que conservan esas clases
 * dentro del marco hasta que cada una pase al kit.
 */
export function KitShell({ active, onNavigate, isEnabled, user, onOpenShortcuts, onRegistrarPago, onSignOut, notify, esVenta, pantallaKit, modo, children, extras }: KitShellProps) {
  const { sessionId } = useCashSession()
  const turnoLabel = useTurnoFooterLabel(sessionId)

  const topEnd = <>
    <ArqueoCampana notify={notify} />
    {onRegistrarPago && <Button size="sm" icon={HandCoins} onClick={onRegistrarPago}>Registrar pago</Button>}
    <Button size="sm" variant="ghost" icon={Keyboard} iconOnly aria-label="Atajos de teclado" title="Atajos de teclado (F1)" onClick={onOpenShortcuts} />
    {user && <span title={user.role}>{user.name}</span>}
    {onSignOut && <Button size="sm" variant="ghost" icon={LogOut} iconOnly aria-label="Cerrar sesión" title="Cerrar sesión" onClick={onSignOut} />}
  </>

  const initials = user?.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
  const account = <>
    {user && <div className={s.accountUser}><strong>{user.name}</strong><small>{user.role}</small></div>}
    {onRegistrarPago && <Button size="sm" variant="ghost" icon={HandCoins} className={s.accountItem} onClick={onRegistrarPago}>Registrar pago</Button>}
    <Button size="sm" variant="ghost" icon={Keyboard} className={s.accountItem} kbd="F1" onClick={onOpenShortcuts}>Atajos de teclado</Button>
    {onSignOut && <Button size="sm" variant="ghost" icon={LogOut} className={s.accountItem} onClick={onSignOut}>Cerrar sesión</Button>}
  </>

  return <SellerShell
    flush={!pantallaKit || esVenta}
    hideTop={esVenta && pantallaKit}
    initials={initials}
    account={account}
    active={active as ModuleKey}
    onNavigate={onNavigate}
    isEnabled={isEnabled}
    companyLine={['Cation', empresa.ciudad.split(' · ')[0]].filter(Boolean).join(' · ')}
    branch={{ name: 'Sucursal Central', detail: turnoLabel, online: Boolean(sessionId) }}
    topEnd={topEnd}
  >
    {pantallaKit
      ? <>{children}<div className={`${s.soloExtras} pos-root seller-shell`}>{extras}</div></>
      : <div className={`${s.legacy} app-shell pos-root seller-shell${esVenta ? '' : ' module-mode'}`} data-seller-legacy="" data-modo={modo}>
      <div className="workspace">{children}</div>
      {extras}
    </div>}
  </SellerShell>
}
