import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { useEsCelular } from '../../mobile/useEsCelular'

export function SellerTray({ title, icon: Icon, count, filters, children }: {
  title: string
  icon: LucideIcon
  count?: string
  filters?: ReactNode
  children: ReactNode
}) {
  return <section className="seller-tray" aria-label={title}>
    <header className="seller-tray-head">
      <h2><span className="seller-tray-icon"><Icon size={17} aria-hidden /></span>{title}</h2>
      {count && <small role="status">{count}</small>}
    </header>
    {filters}
    {children}
  </section>
}

export function SellerTrayRow({ icon: Icon, title, secondary, trailing, selected, onSelect }: {
  icon: LucideIcon
  title: string
  secondary: ReactNode
  trailing?: ReactNode
  selected: boolean
  onSelect: () => void
}) {
  return <li><button type="button" className="seller-tray-row" aria-current={selected ? 'true' : undefined} onClick={onSelect}>
    <span className="seller-tray-icon"><Icon size={17} aria-hidden /></span>
    <span className="seller-tray-row-main"><strong>{title}</strong><small>{secondary}</small></span>
    {trailing && <span className="seller-tray-row-end">{trailing}</span>}
  </button></li>
}

export function SellerTrayPreview({ title, icon: Icon, state, mobileOpen = false, onClose, children, actions }: {
  title: string
  icon: LucideIcon
  state?: ReactNode
  mobileOpen?: boolean
  onClose: () => void
  children: ReactNode
  actions?: ReactNode
}) {
  const celular = useEsCelular()
  const content = <div className="seller-preview-body">{children}</div>
  const footer = actions && <footer className="seller-preview-actions">{actions}</footer>
  if (celular) return mobileOpen ? <Modal title={title} subtitle={state} className="commercial-modal seller-preview-modal" onClose={onClose}>
    <div className="modal-body">{content}</div>{footer}
  </Modal> : null
  return <aside className="seller-preview" aria-label={title}>
    <header className="seller-tray-head">
      <h2><span className="seller-tray-icon"><Icon size={17} aria-hidden /></span>{title}</h2>
      {state}
    </header>
    {content}{footer}
  </aside>
}

export function SellerTrayOptions<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (value: T) => void
}) {
  return <div className="seller-tray-options" role="group" aria-label={label}>
    {options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>)}
  </div>
}
