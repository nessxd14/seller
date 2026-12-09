import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronRight, LayoutGrid } from 'lucide-react'
import sellerMark from '../../assets/seller-marca.png'
import { Dialog } from '../primitives/Dialog'
import { cx } from '../format'
import { ALL_MODULES, MOBILE_PRIMARY, NAV_GROUPS, SHORT_LABEL, type ModuleKey } from './navigation'
import s from './SellerShell.module.css'

export interface SellerShellProps {
  active: ModuleKey
  onNavigate: (key: ModuleKey) => void
  /** Filtra módulos por rol/flags (PERMISOS_MODULO + moduloHabilitado). Por defecto, todos. */
  isEnabled?: (key: ModuleKey) => boolean
  /** Contadores junto al nombre (p. ej. Pedidos en espera). */
  counts?: Partial<Record<ModuleKey, number>>
  companyLine?: string
  branch: { name: string; detail: string; online: boolean }
  /** Extremo derecho de la barra superior (usuario, atajos, «Datos de demostración»…). */
  topEnd?: ReactNode
  /** Contenido a todo el ancho y sin relleno (pantallas que traen su propio diseño). */
  flush?: boolean
  /** Sin barra superior: la pantalla trae su propia cabecera (Venta). */
  hideTop?: boolean
  /** Iniciales del usuario en el pie de la barra; su menú muestra sucursal, turno y `account`. */
  initials?: string
  /** Contenido del menú del usuario (atajos, cerrar sesión…). */
  account?: ReactNode
  children: ReactNode
}

/**
 * Marco de Seller: barra lateral + barra superior + contenido.
 * Reemplaza a `.app-shell.pos-root` de PosPage. Lleva `data-seller-ui`, que es lo que
 * activa los tokens y aísla el kit de las hojas viejas.
 */
export function SellerShell({ active, onNavigate, isEnabled = () => true, counts = {}, companyLine = 'Cation · Trinidad', branch, topEnd, flush, hideTop, initials, account, children }: SellerShellProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const accountId = useId()
  const accountRef = useRef<HTMLDivElement>(null)
  const accountButton = useRef<HTMLButtonElement>(null)
  const toggleAccount = () => {
    const menu = accountRef.current
    const anchor = accountButton.current
    if (!menu || !anchor) return
    if (menu.matches(':popover-open')) { menu.hidePopover(); return }
    menu.showPopover()
    const box = anchor.getBoundingClientRect()
    menu.style.left = `${box.right + 10}px`
    menu.style.top = `${Math.max(8, box.bottom - menu.offsetHeight)}px`
  }
  const groups = NAV_GROUPS.map((group) => ({ ...group, modules: group.modules.filter((m) => isEnabled(m.key)) })).filter((g) => g.modules.length)
  const visible = ALL_MODULES.filter((m) => isEnabled(m.key))
  const primary = visible.filter((m) => MOBILE_PRIMARY.includes(m.key))
  const activeIsPrimary = MOBILE_PRIMARY.includes(active)
  const go = (key: ModuleKey) => { setMoreOpen(false); onNavigate(key) }

  return (
    <div className={s.frame} data-seller-ui="">
      <aside className={s.rail} aria-label="Navegación de Seller">
        <span className={s.brandMark} title={`Seller · ${companyLine}`}><img src={sellerMark} alt={`Seller · ${companyLine}`} /></span>
        <nav aria-label="Módulos de Seller">
          {groups.map((group) => (
            <ul key={group.label} className={s.group} aria-label={group.label}>
              {group.modules.map(({ key, icon: Icon }) => (
                <li key={key}>
                  <button type="button" className={s.link} aria-current={key === active ? 'page' : undefined} aria-label={key} title={key} onClick={() => go(key)}>
                    <Icon aria-hidden /><span aria-hidden>{SHORT_LABEL[key]}</span>
                    {counts[key] ? <b className={s.badgeCount}>{counts[key]}</b> : null}
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </nav>
        <button ref={accountButton} type="button" className={cx(s.avatar, branch.online && s.online)} aria-label={`${branch.name} · ${branch.detail}`}
          title={`${branch.name} · ${branch.detail}`} aria-controls={accountId} onClick={toggleAccount}>
          {initials ?? '·'}
        </button>
        <div ref={accountRef} id={accountId} className={s.accountMenu} popover="auto" aria-label="Sucursal y usuario">
          <div className={s.branch}>
            <span className={cx(s.statusDot, branch.online && s.dotOnline)} aria-hidden />
            <div><strong>{branch.name}</strong><small>{branch.detail}</small></div>
          </div>
          {account && <div className={s.accountBody}>{account}</div>}
        </div>
      </aside>

      <div className={s.workspace}>
        {!hideTop && <header className={s.top}>
          <div className={s.crumb}>Seller<ChevronRight aria-hidden /><strong>{active}</strong></div>
          {topEnd && <div className={s.topEnd}>{topEnd}</div>}
        </header>}
        {/* Con `flush` el contenido trae su propio <main>. */}
        {flush ? children : <main className={s.main}>{children}</main>}
      </div>

      <nav className={s.tabbar} aria-label="Módulos principales" style={{ '--tabs': primary.length + 1 } as CSSProperties}>
        {primary.map(({ key, icon: Icon }) => (
          <button key={key} type="button" className={s.tab} aria-current={key === active ? 'page' : undefined} onClick={() => go(key)}>
            <Icon aria-hidden />{key}
          </button>
        ))}
        <button type="button" className={s.tab} aria-current={!activeIsPrimary ? 'page' : undefined} aria-haspopup="dialog" onClick={() => setMoreOpen(true)}>
          <LayoutGrid aria-hidden />{activeIsPrimary ? 'Más' : active}
        </button>
      </nav>

      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title="Módulos" subtitle={branch.name}>
        <div className={s.sheetGrid}>
          {visible.map(({ key, icon: Icon }) => (
            <button key={key} type="button" className={s.sheetLink} aria-current={key === active ? 'page' : undefined} onClick={() => go(key)}>
              <Icon aria-hidden />{key}
            </button>
          ))}
        </div>
      </Dialog>
    </div>
  )
}
