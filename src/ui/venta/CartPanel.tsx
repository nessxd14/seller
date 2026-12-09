import { Fragment, forwardRef, useId, useRef, useState, type MouseEvent, type ReactNode, type Ref } from 'react'
import {
  ArrowLeftRight, ArrowUpRight, ChevronDown, ChevronRight, Clock3, FilePenLine, FileText, HandCoins, MoreHorizontal, Package, PauseCircle,
  Printer, QrCode, RotateCcw, ShoppingCart, Store, Trash2, Users, Warehouse, type LucideIcon,
} from 'lucide-react'
import { Button, type ButtonProps } from '../primitives/Button'
import type { Tone } from '../primitives/Display'
import { SplitButton, type MenuItem } from '../primitives/SplitButton'
import { QtyStepper, type Option } from '../primitives/Inputs'
import { cx, money, plural } from '../format'
import type { CartLineView, CartMode, LineAction, LineVtdToggle, SummaryView } from './types'
import s from './CartPanel.module.css'

export const CART_MODES: Record<CartMode, { label: string; short: string; icon: LucideIcon; tone: Tone }> = {
  sale: { label: 'Carrito', short: 'Venta', icon: ShoppingCart, tone: 'blue' },
  vtd: { label: 'VTD', short: 'VTD', icon: Warehouse, tone: 'green' },
  transfer: { label: 'Traslado', short: 'Traslado', icon: ArrowLeftRight, tone: 'violet' },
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
  /** Texto chico bajo «Cobrar» («Pide 1 VTD a almacén y cobra en un paso»). */
  checkoutHint?: string
  checkoutDisabled?: boolean
  onCheckout: () => void
  onSuspend: () => void
  onSaveDraft: () => void
  onRetakeDraft: () => void
  draftsCount: number
  onPreview: () => void
  suspendedCount: number
  onRestoreSuspended: () => void
  /** Botón verde de QR VTD («Solicitar a almacén · QR»). Sin texto = no se muestra. */
  vtdTicketLabel?: string
  onVtdTicket?: () => void
  /** Botón «VTD en espera». */
  onVtdHold?: () => void

  /* Traslado */
  route?: { from: string; to: string }
  onReverseRoute?: () => void
  onReviewTransfer?: () => void

  /*
   * Huecos para la integración. Todos son opcionales: sin ellos el panel se ve como en la demo.
   */
  id?: string
  /** Sin uso desde el rediseño (el panel siempre ocupa el alto); se conserva por compatibilidad. */
  grow?: boolean
  /** Número de la operación («#1048»), junto al contador de unidades. */
  title?: ReactNode
  /** Modos que se ofrecen (por defecto, los tres). */
  modes?: CartMode[]
  disabledModes?: Partial<Record<CartMode, boolean>>
  /** Atributos `data-*` de cada opción de modo. */
  modeData?: Partial<Record<CartMode, MenuItem['data']>>
  /** Acciones extra (VTD por cobrar, pedido de vendedor): menú «Más» junto a los modos. */
  modeExtraItems?: MenuItem[]
  /** Va antes de la cabecera (avisos de la operación). */
  beforeHead?: ReactNode
  /** Reemplaza el bloque Cliente/Vendedor o la ruta del traslado. */
  settings?: ReactNode
  /** Avisos bajo Cliente/Vendedor. */
  afterSettings?: ReactNode
  /** Reemplaza solo el botón de cliente. */
  customerControl?: ReactNode
  sellerDisabled?: boolean
  /** Reemplaza cada línea (para sumarle avisos y campos propios). */
  renderLine?: (line: CartLineView) => ReactNode
  /** No mostrar el estado vacío (hay documentos por cobrar en el carrito). */
  hideEmpty?: boolean
  /** Va debajo de las líneas, dentro de la lista. */
  afterLines?: ReactNode
  /** Reemplaza el botón «Ítem personalizado» bajo las líneas. */
  tools?: ReactNode
  /** Pestaña lateral a la altura de las líneas (ítem personalizado). */
  customTab?: ReactNode
  /** Pestaña lateral a la altura del total (descuento). */
  discountTab?: ReactNode
  /** Sin uso desde el rediseño: el descuento vive en `discountTab`. */
  discountControl?: ReactNode
  /** Reemplaza el resumen de totales. */
  summaryContent?: ReactNode
  /** Reemplaza las acciones del pie. */
  footer?: ReactNode
}

/**
 * Panel derecho de Venta: Venta (tienda + líneas VTD) y Traslado. Ocupa todo el alto; solo
 * las líneas tienen scroll. Las pestañas laterales (ítem personalizado, descuento) se asoman
 * por el borde izquierdo.
 */
export const CartPanel = forwardRef<HTMLElement, CartPanelProps>(function CartPanel(props, ref) {
  const { mode, onModeChange, lines } = props
  const current = CART_MODES[mode]
  const units = lines.reduce((sum, line) => sum + line.quantity, 0)
  const transfer = mode === 'transfer'
  const modes = props.modes ?? (Object.keys(CART_MODES) as CartMode[])
  const tools = props.tools !== undefined ? props.tools : mode === 'sale' && props.onAddCustom && !props.customTab && (
    <div className={s.tools}><Button size="sm" variant="ghost" onClick={props.onAddCustom}>+ Ítem personalizado</Button></div>
  )

  return (
    <aside ref={ref as Ref<HTMLElement>} id={props.id} className={s.cart} data-mode={mode} aria-labelledby="sx-cart-title">
      <h2 id="sx-cart-title" className={s.srOnly} tabIndex={-1}>{current.label}</h2>
      {props.beforeHead}
      <div className={s.head}>
        <div className={s.headRow}>
          <div role="group" aria-label="Operación" className={s.segmented} title="Mayús + Alt + clic en el carrito: entrar o salir de Traslado">
            {modes.map((key) => (
              <button key={key} type="button" aria-pressed={key === mode} disabled={props.disabledModes?.[key]} {...props.modeData?.[key]}
                onClick={() => onModeChange(key)}>{CART_MODES[key].short}</button>
            ))}
          </div>
          {props.modeExtraItems && props.modeExtraItems.length > 0 && <MoreMenu items={props.modeExtraItems} />}
          <span className={s.grow} />
          {props.title && <small className={s.opNumber}>{props.title}</small>}
          <span className={cx(s.units, 'sx-num')}>{plural(units, 'unidad')}</span>
        </div>
        {props.settings !== undefined ? props.settings : transfer ? <TransferHeader {...props} /> : <SaleSettings {...props} />}
        {props.afterSettings}
        {props.modeNote && <p className={s.note} role="status">{props.modeNote}</p>}
      </div>

      <div className={s.listWrap}>
        {props.customTab && <div className={s.tabSlot}>{props.customTab}</div>}
        <div className={s.list}>
          {lines.length
            ? <ul className={s.lines}>{lines.map((line) => props.renderLine
                ? <Fragment key={line.key}>{props.renderLine(line)}</Fragment>
                : <CartLine key={line.key} line={line} transfer={transfer} flash={line.key === props.flashKey} onQuantity={props.onQuantity} onLineAction={props.onLineAction} />)}</ul>
            : !props.hideEmpty && <p className={s.empty}>{transfer ? 'Agrega del catálogo los productos del traslado.' : 'Escanea o toca un producto para empezar.'}</p>}
          {props.afterLines}
          {tools}
        </div>
      </div>

      <div className={s.foot}>
        {props.summaryContent !== undefined
          ? props.summaryContent
          : !transfer && <Summary summary={props.summary} tab={props.discountTab} />}
        {props.status && !transfer && <p className={s.status} role="status">{props.status}</p>}
        <div className={s.actions}>
          {props.footer !== undefined ? props.footer : transfer ? <TransferActions {...props} /> : <SaleActions {...props} />}
        </div>
      </div>
    </aside>
  )
})

/** Menú «Más» junto a los modos (acciones de documentos). */
function MoreMenu({ items }: { items: MenuItem[] }) {
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const toggle = () => {
    const el = menu.current
    const box = trigger.current?.getBoundingClientRect()
    if (!el || !box) return
    if (el.matches(':popover-open')) { el.hidePopover(); return }
    el.showPopover()
    el.style.left = `${Math.max(8, box.left)}px`
    el.style.top = `${box.bottom + 6}px`
  }
  return <>
    <button ref={trigger} type="button" className={s.more} aria-label="Más acciones del carrito" aria-controls={id} aria-expanded={open} onClick={toggle}><MoreHorizontal aria-hidden /></button>
    <div ref={menu} id={id} className={s.menu} popover="auto" role="menu" aria-label="Más acciones del carrito"
      onToggle={(event) => setOpen((event as unknown as ToggleEvent).newState === 'open')}>
      {items.map((item) => (
        <Button key={item.key} {...item.data} role="menuitem" variant={item.variant} icon={item.icon} disabled={item.disabled}
          onClick={() => { menu.current?.hidePopover(); item.onSelect() }}>{item.label}</Button>
      ))}
    </div>
  </>
}

function SaleSettings({ customerName, customerLocked, onCustomer, customerControl, sellers, seller, onSeller, sellerDisabled }: CartPanelProps) {
  return (
    <div className={s.settings}>
      {customerControl
        ? <div className={s.customerSlot}>{customerControl}</div>
        : <button type="button" className={cx(s.customer, !customerName && s.customerEmpty)} disabled={customerLocked} aria-haspopup="dialog" onClick={onCustomer}>
            <span className={s.customerIcon}>{customerName ? <Users aria-hidden /> : <span aria-hidden>+</span>}</span>
            <span className={s.customerText}><small>Cliente</small><b>{customerName ?? 'Agregar cliente'}</b></span>
          </button>}
      <label className={s.seller}>
        <span className={s.sellerText}><small>Vendedor</small>
          <select aria-label="Venta realizada por" value={seller} disabled={sellerDisabled} onChange={(e) => onSeller(e.target.value)}>
            {sellers.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </span>
        <ChevronDown aria-hidden />
      </label>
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

export interface CartLineProps extends Pick<CartPanelProps, 'onQuantity' | 'onLineAction'> {
  line: CartLineView
  transfer: boolean
  flash?: boolean
  /** Línea elegida con el teclado. */
  selected?: boolean
  onSelect?: () => void
  rowRef?: Ref<HTMLLIElement>
  /** Reemplaza el texto de detalle (precio editable, insignias). */
  meta?: ReactNode
  /** Va debajo de los controles (presentación, avisos de stock). */
  extras?: ReactNode
  /** Texto de la acción de mover. Si se pasa, la línea no se rotula como VTD. */
  moveLabel?: string
  /** Reemplaza el importe («—» en una línea sin precio). */
  amountLabel?: string
  editableQuantity?: boolean
  onKeyboardDone?: () => void
  /** El botón de línea recibe el clic con su evento (para saber si vino del teclado). */
  onEdit?: (viaKeyboard: boolean) => void
  /** Botón VTD de la línea (pedirla a almacén). */
  vtdToggle?: LineVtdToggle
}

export function CartLine({ line, transfer, flash, selected, onSelect, rowRef, meta, extras, moveLabel, amountLabel, editableQuantity, onKeyboardDone, onEdit, onQuantity, onLineAction, vtdToggle }: CartLineProps) {
  const vtd = vtdToggle ? vtdToggle.active : !moveLabel && line.origin === 'warehouse'
  const name = line.name + (vtd ? ' · VTD' : '')
  const edit = (viaKeyboard: boolean) => (onEdit ? onEdit(viaKeyboard) : onLineAction(line.key, 'edit'))
  const selectFromRow = (event: MouseEvent<HTMLElement>) => {
    if (!(event.target as HTMLElement).closest('button, input, select, a, label')) onSelect?.()
  }
  // Atajos de mostrador sobre el botón de línea: Alt + clic mueve, Ctrl + clic quita.
  const main = (event: MouseEvent) => {
    if (event.altKey && line.canMove) onLineAction(line.key, 'move')
    else if (event.ctrlKey || event.metaKey) onLineAction(line.key, 'remove')
    else edit(event.detail === 0)
  }
  const moveText = moveLabel ?? (vtd ? 'Pasar a Tienda' : 'Pasar a VTD')

  return (
    <li ref={rowRef} data-cart-line="" data-vtd={vtd || undefined} className={cx(s.line, flash && s.flash, selected && s.selected, selected && 'cart-item-selected')} onClick={selectFromRow}>
      <span className={s.thumb}>
        {line.imageUrl ? <img src={line.imageUrl} alt="" loading="lazy" /> : line.custom ? <FilePenLine className={s.customIcon} aria-hidden /> : <Package aria-hidden />}
      </span>
      <div className={s.lineMain}>
        <div className={s.lineTop}>
          <h3>{line.name}</h3>
          {!transfer && <strong className="sx-num" data-line-total="">{amountLabel ?? money(line.amount)}</strong>}
        </div>
        {line.custom && <span className={cx(s.lineTag, s.custom)}>Personalizado · sin inventario</span>}
        {line.originLabel && <span className={s.lineTag}><Warehouse aria-hidden />{line.originLabel}</span>}
        <div className={s.controls}>
          {line.locked
            ? <span className={s.locked}>{plural(line.quantity, 'presentación', 'presentaciones')}</span>
            : <span className={s.qty}><QtyStepper value={line.quantity} max={line.max} label={name} editable={editableQuantity} onKeyboardDone={onKeyboardDone} onChange={(next) => onQuantity(line.key, next)} /></span>}
          <div className={s.meta}>{meta ?? <small>{line.detail}</small>}</div>
          {vtdToggle && !line.custom && (
            <button type="button" className={cx(s.vtdToggle, vtdToggle.requested && s.requested)} aria-pressed={vtdToggle.active}
              title={vtdToggle.title} aria-label={vtdToggle.title} disabled={vtdToggle.disabled || vtdToggle.requested} onClick={vtdToggle.onToggle}>
              <Warehouse aria-hidden />VTD
            </button>
          )}
          {transfer
            ? <Button size="sm" iconOnly variant="danger" icon={Trash2} className={s.trash} aria-label={`Quitar ${line.name}`} onClick={() => onLineAction(line.key, 'remove')} />
            : !line.locked && (
              <SplitButton
                className={s.lineAction}
                main={{ size: 'sm', iconOnly: true, icon: FilePenLine, 'aria-label': `Editar ${name}`, title: 'Editar precio y presentación · Alt + clic: mover · Ctrl + clic: quitar', 'data-line-action': 'edit', onClick: main } as ButtonProps}
                menuLabel={`Más acciones para ${name}`}
                items={[
                  { key: 'edit', label: 'Editar precio y presentación', icon: FilePenLine, onSelect: () => onLineAction(line.key, 'edit') },
                  ...(line.canMove ? [{ key: 'move', label: moveText, icon: vtd ? Store : ArrowLeftRight, variant: vtd || moveLabel ? undefined : 'vtd' as const, onSelect: () => onLineAction(line.key, 'move') }] : []),
                  { key: 'remove', label: 'Quitar del carrito', icon: Trash2, variant: 'danger', onSelect: () => onLineAction(line.key, 'remove') },
                ]}
              />
            )}
        </div>
        {extras && <div className={s.extras}>{extras}</div>}
      </div>
    </li>
  )
}

function Summary({ summary, tab }: { summary: SummaryView; tab?: ReactNode }) {
  const split = summary.shopAmount !== undefined && summary.vtdAmount !== undefined
  return (
    <section className={s.summary} aria-label="Resumen de la venta">
      {tab && <div className={s.summaryTab}>{tab}</div>}
      {!summary.hideBreakdown && (split
        ? <>
            <div className={s.row}><span><i className={s.dotShop} />Tienda</span><span className="sx-num">{money(summary.shopAmount!)}</span></div>
            <div className={s.row}><span><i className={s.dotVtd} />VTD · almacén</span><span className="sx-num">{money(summary.vtdAmount!)}</span></div>
          </>
        : <div className={s.row}><span>Subtotal</span><span className="sx-num">{money(summary.subtotal)}</span></div>)}
      {!summary.hideBreakdown && summary.discount > 0 && <div className={cx(s.row, s.discountRow)}><span>Descuento</span><span className="sx-num">− {money(summary.discount)}</span></div>}
      {!summary.hideBreakdown && (summary.extraRows ?? []).map((row) => <div key={row.label} className={s.row}><span>{row.label}</span><span className="sx-num">{money(row.amount)}</span></div>)}
      <div className={s.totalRow}><span>{summary.totalLabel}</span><strong className="sx-num">{money(summary.total)}</strong></div>
    </section>
  )
}

/** Botón principal de cobro (azul, con texto chico debajo). */
export function CheckoutButton({ label, hint, disabled, onClick, tone = 'primary', icon: Icon = HandCoins, kbd = 'F9', trailing, ...rest }: {
  label: ReactNode; hint?: ReactNode; disabled?: boolean; onClick: () => void; tone?: 'primary' | 'vtd' | 'transfer'; icon?: LucideIcon; kbd?: string; trailing?: ReactNode
} & Record<`data-${string}`, string>) {
  return (
    <button type="button" className={cx(s.checkout, tone !== 'primary' && s[tone])} disabled={disabled} onClick={onClick} {...rest}>
      <Icon aria-hidden />
      <span className={s.checkoutText}><b>{label}</b>{hint && <small>{hint}</small>}</span>
      {trailing}
      {kbd && <kbd>{kbd}</kbd>}
    </button>
  )
}

function SaleActions(p: CartPanelProps) {
  const hasLines = p.lines.length > 0
  const canRetake = !hasLines && p.draftsCount > 0
  return (
    <>
      <CheckoutButton label={p.checkoutLabel} hint={p.checkoutHint} disabled={p.checkoutDisabled} onClick={p.onCheckout} />
      <div className={s.pair}>
        <SplitButton className={s.suspend}
          main={{ icon: PauseCircle, kbd: 'F8', children: 'Suspender', disabled: !hasLines, title: 'Mayús + clic para guardar borrador',
            onClick: (e: MouseEvent) => (e.shiftKey ? p.onSaveDraft() : p.onSuspend()) }}
          triggerDisabled={!hasLines && !canRetake && p.suspendedCount === 0}
          menuLabel="Opciones de venta"
          note={hasLines ? 'Atajo · Mayús + clic en Suspender' : undefined}
          items={[
            hasLines
              ? { key: 'draft', label: 'Guardar borrador', icon: FilePenLine, onSelect: p.onSaveDraft }
              : { key: 'retake', label: `Retomar borrador${p.draftsCount ? ' · ' + p.draftsCount : ''}`, icon: FileText, disabled: !canRetake, onSelect: p.onRetakeDraft },
            { key: 'restore', label: `Restaurar venta suspendida${p.suspendedCount ? ' · ' + p.suspendedCount : ''}`, icon: RotateCcw, disabled: !p.suspendedCount, onSelect: p.onRestoreSuspended },
          ]}
        />
        <Button className={s.secondary} icon={Printer} disabled={!hasLines} onClick={p.onPreview}>Ticket previo</Button>
      </div>
      {p.vtdTicketLabel && (
        <div className={s.pair}>
          <Button className={cx(s.secondary, s.vtdSoft)} icon={QrCode} onClick={p.onVtdTicket}>{p.vtdTicketLabel}</Button>
          {p.onVtdHold && <Button className={cx(s.secondary, s.vtdOutline)} icon={Clock3} onClick={p.onVtdHold}>VTD en espera</Button>}
        </div>
      )}
    </>
  )
}

function TransferActions({ lines, onReviewTransfer }: CartPanelProps) {
  return <CheckoutButton tone="transfer" icon={ArrowUpRight} kbd="" label="Preparar solicitud" disabled={!lines.length} onClick={() => onReviewTransfer?.()} />
}

/** Clases del pie para que la integración arme sus propias filas con el mismo aspecto. */
export const cartFooterClass = { pair: s.pair, secondary: s.secondary, vtdSoft: s.vtdSoft, vtdOutline: s.vtdOutline, suspend: s.suspend }
