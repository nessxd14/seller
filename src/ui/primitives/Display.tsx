import type { HTMLAttributes, ReactNode, Ref } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cx } from '../format'
import s from './Display.module.css'

export type Tone = 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'violet'
const toneClass = (tone: Tone | 'white' | undefined) => (tone && tone !== 'neutral' ? s[tone] : undefined)

/* ---------------- Badge ---------------- */
export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone | 'white'
  /** Punto de color a la izquierda (estados). */
  dot?: boolean
  icon?: LucideIcon
  compact?: boolean
}
export function Badge({ tone = 'neutral', dot, icon: Icon, compact, className, children, ...rest }: BadgeProps) {
  return (
    <span className={cx(s.badge, toneClass(tone), compact && s.compact, className)} {...rest}>
      {dot && <span className={s.dot} aria-hidden />}
      {Icon && <Icon aria-hidden />}
      {children}
    </span>
  )
}

/* ---------------- Glyph ---------------- */
export interface GlyphProps { icon: LucideIcon; tone?: Tone; size?: 'sm' | 'md' | 'lg'; variant?: 'wash' | 'solid' | 'onDark'; className?: string }
export function Glyph({ icon: Icon, tone = 'blue', size = 'md', variant = 'wash', className }: GlyphProps) {
  return (
    <span className={cx(s.glyph, toneClass(tone), size === 'sm' && s.glyphSm, size === 'lg' && s.glyphLg, variant !== 'wash' && s[variant], className)} aria-hidden>
      <Icon />
    </span>
  )
}

/* ---------------- Surface ---------------- */
export interface SurfaceProps extends HTMLAttributes<HTMLElement> { as?: 'section' | 'aside' | 'div' | 'article'; ref?: Ref<HTMLElement> }
export function Surface({ as: Tag = 'section', className, ref, ...rest }: SurfaceProps) {
  return <Tag ref={ref as Ref<HTMLDivElement>} className={cx(s.surface, className)} {...rest} />
}

export interface SurfaceHeadProps { title: ReactNode; titleId?: string; icon?: LucideIcon; actions?: ReactNode; className?: string }
export function SurfaceHead({ title, titleId, icon, actions, className }: SurfaceHeadProps) {
  return (
    <header className={cx(s.head, className)}>
      <div className={s.headTitle}>{icon && <Glyph icon={icon} size="sm" />}<h2 id={titleId}>{title}</h2></div>
      {actions && <div className={s.headActions}>{actions}</div>}
    </header>
  )
}

/* ---------------- EmptyState ---------------- */
export interface EmptyStateProps { icon: LucideIcon; title: string; description?: string; action?: ReactNode; tone?: Tone }
export function EmptyState({ icon, title, description, action, tone }: EmptyStateProps) {
  return (
    <div className={s.empty}>
      <Glyph icon={icon} tone={tone} />
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  )
}

/* ---------------- TotalCard ---------------- */
export interface TotalRow { label: string; value: string }
export interface TotalCardProps { rows?: TotalRow[]; label: string; value: string; className?: string }
/** Caja oscura de totales del carrito: filas chicas + total grande. */
export function TotalCard({ rows = [], label, value, className }: TotalCardProps) {
  return (
    <div className={cx(s.total, className)}>
      {rows.map((row) => <TotalCardRow key={row.label} {...row} />)}
      <h3 className={s.grandLabel}>{label}</h3>
      <strong className={cx(s.grandValue, 'sx-num')}>{value}</strong>
    </div>
  )
}
function TotalCardRow({ label, value }: TotalRow) {
  return <><small>{label}</small><span className="sx-num">{value}</span></>
}

/** Franja oscura de una sola línea (Fondo de apertura, Total contado…). */
export function TotalBand({ label, value, className }: { label: string; value: string; className?: string }) {
  return <div className={cx(s.totalBand, className)} role="status"><span>{label}</span><strong className="sx-num">{value}</strong></div>
}

/* ---------------- MetricCard ---------------- */
export interface MetricCardProps { icon: LucideIcon; tone?: Tone; value: ReactNode; label: string; onClick?: () => void }
export function MetricCard({ icon, tone, value, label, onClick }: MetricCardProps) {
  const body = <><Glyph icon={icon} tone={tone} /><span><strong className="sx-num">{value}</strong><small>{label}</small></span></>
  return onClick
    ? <button type="button" className={s.metric} onClick={onClick}>{body}</button>
    : <div className={s.metric}>{body}</div>
}

/* ---------------- DataPair ---------------- */
export function DataPair({ label, value, className }: { label: string; value: ReactNode; className?: string }) {
  return <div className={cx(s.pair, className)}><dt>{label}</dt><dd>{value}</dd></div>
}

/* ---------------- Notice ---------------- */
export function Notice({ tone = 'blue', icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return <p className={cx(s.notice, toneClass(tone), className)} role="status">{Icon && <Icon aria-hidden />}<span>{children}</span></p>
}
