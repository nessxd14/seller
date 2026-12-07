import { forwardRef, type MouseEvent, type ReactNode } from 'react'
import {
  ArrowLeftRight, ArrowUpRight, ChevronDown, ChevronRight, FilePenLine, FileText, HandCoins, PauseCircle, Plus,
  Printer, QrCode, RotateCcw, ShoppingCart, Store, Trash2, Users, Warehouse, type LucideIcon,
} from 'lucide-react'
import { Badge, EmptyState, Surface, TotalCard, type Tone } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { SplitButton } from '../primitives/SplitButton'
import { Control, QtyStepper, SelectField, TextInput, type Option } from '../primitives/Inputs'
import { cx, money, plural } from '../format'
import type { CartLineView, CartMode, LineAction, SummaryView } from './types'
import s from './CartPanel.module.css'

export const CART_MODES: Record<CartMode, { label: string; icon: LucideIcon; tone: Tone }> = {
  sale: { label: 'Carrito', icon: ShoppingCart, tone: 'blue' },
  vtd: { label: 'VTD', icon: Warehouse, tone: 'green' },
  transfer: { label: 'Traslado', icon: ArrowLeftRight, tone: 'violet' },
}

export interface CartPanelProps {
  mode: CartMode
  onModeChange: (mode: CartMode) => void
  lines: CartLineView[]
  onQuantity: (lineKey: string, next: number) => void
  onLineAction: (lineKey: string, action: LineAction) => void
  /** Clave de la línea recién tocada: parpadea una vez. */
  flashKey?: string

  /* Venta / VTD */
  customerName?: string
  customerLocked?: boolean
  onCustomer: () => void
  sellers: Option[]
  seller: string
  onSeller: (value: string) => void
  onAddCustom?: () => void
  summary: SummaryView
  /** Nota del modo (azul/verde/violeta) bajo la cabecera. */
  modeNote?: string
  /** Aviso en rojo sobre las acciones («Revisa la cantidad. El stock de tienda cambió.»). */
  status?: string

  checkoutLabel: string
  checkoutDisabled?: boolean
  onCheckout: () => void
  onSuspend: () => void
  onSaveDraft: () => void
  onRetakeDraft: () => void
  draftsCount: number
  onPreview: () => void
  suspendedCount: number
  onRestoreSuspended: () => void
  /** Botón verde de QR VTD («Solicitar a Almacén» / «Ticket VTD»). Sin texto = no se muestra. */
  vtdTicketLabel?: string
  onVtdTicket?: () => void

  /* Traslado */
  route?: { from: string; to: string }
  onReverseRoute?: () => void
  onReviewTransfer?: () => void
}

/**
 * Panel derecho de Venta con sus tres modos: Carrito (venta de tienda), VTD (venta desde
 * Almacén) y Traslado. El color de acento cambia por modo.
 */
export const CartPanel = forwardRef<HTMLElement, CartPanelProps>(function CartPanel(props, ref) {
  const { mode, onModeChange, lines } = props
  const current = CART_MODES[mode]
  const units = lines.reduce((sum, line) => sum + line.quantity, 0)
  const transfer = mode === 'transfer'
  const nextQuick: CartMode = mode === 'sale' ? 'vtd' : 'sale'

  // Clic en el ícono alterna Carrito ↔ VTD; Mayús + Alt + clic entra/sale de Traslado.
  const quickSwitch = (event: MouseEvent) => {
    if (event.shiftKey && event.altKey) onModeChange(transfer ? 'sale' : 'transfer')
    else onModeChange(nextQuick)
  }

  return (
    <Surface as="aside" ref={ref} className={s.cart} data-mode={mode} aria-labelledby="sx-cart-title">
      <header className={s.head}>
        <div className={s.headTitle}>
          <SplitButton
            key={mode}
            className={s.modeSwitch}
            wideTrigger
            main={{
              iconOnly: true, icon: current.icon, className: s.modeIcon,
              'aria-label': `Modo actual: ${current.label}. Cambiar a ${CART_MODES[nextQuick].label}`,
              title: `Clic: ${CART_MODES[nextQuick].label} · Mayús + Alt + clic: ${transfer ? 'salir de Traslado' : 'Traslado'}`,
              onClick: quickSwitch,
            }}
            menuLabel="Modos del carrito"
            items={(Object.keys(CART_MODES) as CartMode[]).map((key) => ({
              key, label: CART_MODES[key].label, icon: CART_MODES[key].icon, pressed: key === mode, onSelect: () => onModeChange(key),
            }))}
          />
          <h2 id="sx-cart-title" tabIndex={-1}>{current.label}</h2>
        </div>
        <Badge tone={current.tone}>{plural(units, 'unidad')}</Badge>
      </header>

      {transfer ? <TransferHeader {...props} /> : <SaleSettings {...props} />}
      {props.modeNote && <p className={s.note} role="status">{props.modeNote}</p>}

      {lines.length
        ? <ul className={s.lines}>{lines.map((line) => <CartLine key={line.key} line={line} transfer={transfer} flash={line.key === props.flashKey} {...props} />)}</ul>
        : <EmptyState icon={current.icon} tone={current.tone}
            title={transfer ? 'Traslado sin productos' : mode === 'vtd' ? 'VTD sin productos' : 'Carrito vacío'}
            description="Agrega un producto del catálogo." />}

      {mode === 'sale' && props.onAddCustom && (
        <div className={s.tools}><Button size="sm" variant="ghost" icon={Plus} onClick={props.onAddCustom}>Ítem personalizado</Button></div>
      )}

      {!transfer && <Summary summary={props.summary} showDiscount={mode === 'sale'} />}
      {props.status && !transfer && <p className={s.status} role="status">{props.status}</p>}

      <footer className={s.actions}>
        {transfer ? <TransferActions {...props} /> : <SaleActions {...props} />}
      </footer>
    </Surface>
  )
})

function SaleSettings({ customerName, customerLocked, onCustomer, sellers, seller, onSeller }: CartPanelProps) {
  return (
    <div className={s.settings}>
      <Control label="Cliente">
        <Button className={s.customer} icon={customerName ? Users : Plus} disabled={customerLocked} aria-haspopup="dialog" onClick={onCustomer}>
          <span>{customerName ?? 'Agregar cliente'}</span>
        </Button>
      </Control>
      <Control label="Vendedor">
        <SelectField options={sellers} value={seller} onChange={(e) => onSeller(e.target.value)} />
      </Control>
    </div>
  )
}

function TransferHeader({ route, onReverseRoute }: CartPanelProps) {
  if (!route) return null
  return (
    <div className={s.route}>
      <div><small>Ruta del traslado</small><strong>{route.from}<ChevronRight aria-hidden />{route.to}</strong></div>
      <Button size="lg" iconOnly icon={ArrowLeftRight} aria-label="Invertir ruta" title="Invertir ruta" onClick={onReverseRoute} />
    </div>
  )
}

interface CartLineProps extends CartPanelProps { line: CartLineView; transfer: boolean; flash: boolean }

function CartLine({ line, transfer, flash, onQuantity, onLineAction }: CartLineProps) {
  const vtd = line.origin === 'warehouse'
  const name = line.name + (vtd ? ' · VTD' : '')
  // Atajos de mostrador sobre el botón de línea: Alt + clic mueve, Ctrl + clic quita.
  const main = (event: MouseEvent) => onLineAction(line.key, event.altKey && line.canMove ? 'move' : event.ctrlKey || event.metaKey ? 'remove' : 'edit')

  return (
    <li className={cx(s.line, flash && s.flash)}>
      <div>
        <h3>{line.name}</h3>
        <small>{line.detail}</small>
        {line.custom && <span className={cx(s.lineTag, s.custom)}><FilePenLine aria-hidden />Personalizado · sin inventario</span>}
        {line.originLabel && <span className={s.lineTag}><Warehouse aria-hidden />{line.originLabel}</span>}
      </div>
      {!transfer && <strong className="sx-num">{money(line.amount)}</strong>}
      <div className={s.controls}>
        {line.locked
          ? <span className={s.locked}><Warehouse aria-hidden />{plural(line.quantity, 'presentación', 'presentaciones')}</span>
          : <QtyStepper value={line.quantity} max={line.max} label={name} onChange={(next) => onQuantity(line.key, next)} />}
        {transfer
          ? <Button size="sm" iconOnly variant="danger" icon={Trash2} aria-label={`Quitar ${line.name}`} onClick={() => onLineAction(line.key, 'remove')} />
          : !line.locked && (
            <SplitButton
              className={s.lineAction}
              main={{ size: 'sm', iconOnly: true, icon: FilePenLine, 'aria-label': `Editar ${name}`, title: 'Editar precio y presentación · Alt + clic: mover · Ctrl + clic: quitar', onClick: main }}
              menuLabel={`Más acciones para ${name}`}
              items={[
                { key: 'edit', label: 'Editar precio y presentación', icon: FilePenLine, onSelect: () => onLineAction(line.key, 'edit') },
                ...(line.canMove ? [{ key: 'move', label: vtd ? 'Pasar a Tienda' : 'Pasar a VTD', icon: vtd ? Store : Warehouse, variant: vtd ? undefined : 'vtd' as const, onSelect: () => onLineAction(line.key, 'move') }] : []),
                { key: 'remove', label: 'Quitar del carrito', icon: Trash2, variant: 'danger', onSelect: () => onLineAction(line.key, 'remove') },
              ]}
            />
          )}
      </div>
    </li>
  )
}

function Summary({ summary, showDiscount }: { summary: SummaryView; showDiscount: boolean }) {
  const rows = summary.hideBreakdown ? [] : [
    { label: 'Subtotal', value: money(summary.subtotal) },
    { label: 'Descuento', value: (summary.discount ? '− ' : '') + money(summary.discount) },
  ]
  return (
    <section className={s.summary} aria-label="Resumen de la venta">
      {showDiscount && (
        <details className={s.discount}>
          <summary>Descuento<ChevronDown aria-hidden /></summary>
          <div className={s.discountBody}>
            <Control label="Código de descuento">
              <div className={s.discountRow}><TextInput placeholder="Ingresa un código" disabled /><Button disabled>Aplicar</Button></div>
            </Control>
            <p>Podrás aplicar códigos aquí cuando estén disponibles.</p>
          </div>
        </details>
      )}
      <TotalCard rows={rows} label={summary.totalLabel} value={money(summary.total)} />
    </section>
  )
}

function SaleActions(p: CartPanelProps) {
  const vtdMode = p.mode === 'vtd'
  const hasLines = p.lines.length > 0
  const canRetake = !hasLines && p.draftsCount > 0
  const extra: ReactNode[] = []
  if (!vtdMode) {
    extra.push(
      <SplitButton key="suspend" className={s.suspend}
        main={{ icon: PauseCircle, kbd: 'F8', children: 'Suspender', disabled: !hasLines, title: 'Mayús + clic para guardar borrador',
          onClick: (e: MouseEvent) => (e.shiftKey ? p.onSaveDraft() : p.onSuspend()) }}
        triggerDisabled={!hasLines && !canRetake}
        menuLabel={`Opciones de venta${canRetake ? ' · ' + plural(p.draftsCount, 'borrador') : ''}`}
        note={hasLines ? 'Atajo · Mayús + clic en Suspender' : undefined}
        items={[hasLines
          ? { key: 'draft', label: 'Guardar borrador', icon: FilePenLine, onSelect: p.onSaveDraft }
          : { key: 'retake', label: 'Retomar borrador', icon: FileText, onSelect: p.onRetakeDraft }]}
      />,
      <Button key="preview" icon={Printer} disabled={!hasLines} onClick={p.onPreview}>Ticket previo</Button>,
    )
    if (!hasLines && p.suspendedCount > 0) extra.push(<Button key="restore" className={s.full} icon={RotateCcw} onClick={p.onRestoreSuspended}>Restaurar venta suspendida</Button>)
  }
  return (
    <>
      <Button className={s.full} size="xl" spread variant={vtdMode ? 'vtdSolid' : 'primary'} icon={HandCoins} kbd="F9"
        disabled={p.checkoutDisabled} onClick={p.onCheckout}>{p.checkoutLabel}</Button>
      {extra}
      {p.vtdTicketLabel && <Button className={s.full} variant="vtd" icon={QrCode} onClick={p.onVtdTicket}>{p.vtdTicketLabel}</Button>}
    </>
  )
}

function TransferActions({ lines, onReviewTransfer }: CartPanelProps) {
  return <Button className={s.full} size="xl" variant="transferSolid" icon={ArrowUpRight} disabled={!lines.length} onClick={onReviewTransfer}>Preparar solicitud</Button>
}
