import { ArqueoCampana } from '../features/cash/arqueos/ArqueoCampana'
import { HandCoins, Keyboard, Plus, ScanBarcode, Search, Settings } from 'lucide-react'

const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('') || '?'

export function PosHeader({ search, setSearch, onNew, onRegistrarPago, user, onOpenSettings, onOpenShortcuts, newBlocked = false, notify }: { search: string; setSearch: (value: string) => void; onNew: () => void; onRegistrarPago?: () => void; user?: { name: string; role: string }; onOpenSettings?: () => void; onOpenShortcuts?: () => void; newBlocked?: boolean; notify?: (message: string) => void }) {
  return <header className="topbar">
    <div className="global-search">
      <Search aria-hidden="true" />
      <input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); setSearch(''); event.currentTarget.blur() }
      }} placeholder="Buscar productos por nombre, código o SKU…" aria-label="Buscar productos" />
      <kbd>F2</kbd>
      <button type="button" aria-label="Escanear código de barras" onClick={(event) => event.currentTarget.parentElement?.querySelector('input')?.focus()}>
        <ScanBarcode aria-hidden="true" />
      </button>
    </div>
    <div className="header-actions">
      {notify && <ArqueoCampana notify={notify} />}
      <button type="button" className="icon-button" aria-label="Atajos de teclado" title="Atajos de teclado (F1)" onClick={onOpenShortcuts}><Keyboard /></button>
      <button type="button" className="icon-button" aria-label="Configuración" onClick={onOpenSettings}><Settings /></button>
      <div className="profile"><span>{initialsOf(user?.name ?? 'Usuario POS')}</span><div><strong>{user?.name ?? 'Usuario POS'}</strong><small>{user?.role ?? ''}</small></div></div>
      <div className="seller-operation-actions" role="group" aria-label="Acciones de operación">
        <button type="button" className="primary-button" disabled={newBlocked} aria-label="Nueva operación"
          title={onRegistrarPago ? 'Nueva operación · Mayús + clic para registrar pago' : 'Nueva operación'}
          onClick={(event) => {
            if (event.shiftKey && onRegistrarPago) onRegistrarPago()
            else onNew()
          }}
        ><Plus aria-hidden="true" /><span>Nueva operación</span></button>
        {onRegistrarPago && <button type="button" className="secondary-button seller-register-payment"
          onClick={onRegistrarPago} aria-label="Registrar pago" title="Registrar pago"
        ><HandCoins aria-hidden="true" /><span>Registrar pago</span></button>}
      </div>
    </div>
  </header>
}
