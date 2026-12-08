import { useState, type ReactNode } from 'react'
import { Check, FilePenLine, FileText, Landmark, Plus, Receipt, Trash2, Users, X } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, EmptyState } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Dialog } from '../primitives/Dialog'
import { Control, SelectField, TextInput, type Option } from '../primitives/Inputs'
import { money, plural } from '../format'
import { FormPair, FormSection } from '../shared/Forms'
import { KeyValues, RecordList, RecordRow, TrayLayout, TrayPanel } from '../shared/Tray'
import type { CustomerFormValue, CustomerRecord, CustomerType } from './types'
import s from './Comercial.module.css'

export interface ClientesViewProps {
  customers: CustomerRecord[]
  search: string
  onSearch: (v: string) => void
  type: string
  onType: (v: string) => void
  typeOptions: Option[]
  selectedId?: string
  onSelect: (id: string) => void
  onNew: () => void
  onEdit: (id: string) => void
  onHistory?: (id: string) => void
  onDelete?: (id: string) => void
  /** Reemplaza el conteo de la cabecera (p. ej. mientras carga). */
  count?: string
  extraFilters?: ReactNode
  notice?: ReactNode
  emptyState?: ReactNode
  /** Contenido al final del estado de cuenta de la ficha. */
  accountExtra?: ReactNode
}

const organization = (t: CustomerType) => t === 'institutional' || t === 'corporate' || t === 'wholesale'

export function ClientesView(p: ClientesViewProps) {
  const c = p.customers.find((x) => x.id === p.selectedId)
  return (
    <>
      <PageHeader title="Clientes" description="Consulta sus documentos, datos de contacto y estado de cuenta."
        actions={<Button variant="primary" size="lg" icon={Plus} onClick={p.onNew}>Nuevo cliente</Button>} />
      <TrayLayout variant="narrow" side={
        <TrayPanel title="Ficha del cliente" icon={Landmark} headExtra={c && <Badge dot tone={c.status.tone}>{c.status.label}</Badge>}>
          {c ? (
            <div className={s.ficha}>
              <div><h3>{c.name}</h3><small>{c.summary ?? `${c.typeLabel} · ${c.condition}`}</small></div>
              <KeyValues rows={c.facts ?? [[c.document.split(' · ')[0], c.document.split(' · ')[1] ?? '—'], ['Canal habitual', c.usualChannel ?? '—'], ['Teléfono', c.phone || '—'], ['Correo', c.email || '—'], ['Ciudad', c.city || '—']]} />
              <h4>Estado de cuenta</h4>
              {c.accountMessage ? <p>{c.accountMessage}</p> : (
                <dl className={s.account}>
                  <div><dt>{c.balanceLabels?.[0] ?? 'Saldo pendiente'}</dt><dd className="sx-num">{money(c.balanceDue)}</dd>{c.openOrders > 0 && <small>{plural(c.openOrders, 'pedido abierto', 'pedidos abiertos')}</small>}</div>
                  <div><dt>{c.balanceLabels?.[1] ?? 'Saldo a favor'}</dt><dd className="sx-num">{money(c.credit)}</dd></div>
                </dl>
              )}
              {c.accountNotes?.map((note) => <small key={note}>{note}</small>)}
              {p.accountExtra}
              <div className={s.fichaActions}>
                {p.onHistory && <Button size="lg" icon={Receipt} onClick={() => p.onHistory?.(c.id)}>Historial de pagos</Button>}
                {p.onDelete && <Button size="lg" iconOnly variant="danger" icon={Trash2} aria-label="Eliminar cliente" onClick={() => p.onDelete?.(c.id)} />}
                <Button variant="primary" size="lg" icon={FilePenLine} onClick={() => p.onEdit(c.id)}>Editar ficha</Button>
              </div>
            </div>
          ) : <EmptyState icon={Users} title="Elige un cliente" />}
        </TrayPanel>
      }>
        <TrayPanel title="Directorio" icon={Users} count={p.count ?? plural(p.customers.length, 'cliente')}
          search={{ value: p.search, onChange: p.onSearch, placeholder: 'Nombre, documento, teléfono o correo' }}
          filters={<><span style={{ flex: 1 }} />{p.extraFilters}<SelectField autoWidth aria-label="Tipo de cliente" options={p.typeOptions} value={p.type} onChange={(e) => p.onType(e.target.value)} /></>}>
          {p.notice}
          {p.customers.length
            ? <RecordList label="Clientes">{p.customers.map((x) => (
                <RecordRow key={x.id} icon={organization(x.type) ? Landmark : Users} title={x.name} subtitle={`${x.typeLabel} · ${x.document}`}
                  meta={<Badge dot compact tone={x.status.tone}>{x.status.label}</Badge>} selected={x.id === p.selectedId} onSelect={() => p.onSelect(x.id)} />))}</RecordList>
            : p.emptyState ?? <EmptyState icon={Users} title="Sin clientes para esta búsqueda" />}
        </TrayPanel>
      </TrayLayout>
    </>
  )
}

/* ============================ Formulario ============================ */
export interface CustomerFormDialogProps {
  open: boolean
  onClose: () => void
  initial?: CustomerFormValue
  typeOptions: Option[]
  documentOptions: Option[]
  /** Devuelve un mensaje de error si algo no valida; nada si se guardó. */
  onSave: (value: CustomerFormValue) => string | void
}
const EMPTY: CustomerFormValue = { type: 'retail', name: '', documentType: '', documentNumber: '', phone: '', email: '', city: '', condition: 'Contado' }

/** «Nuevo cliente» / «Editar cliente». Institución exige NIT. */
export function CustomerFormDialog(p: CustomerFormDialogProps) {
  return p.open ? <CustomerForm key={p.initial?.name ?? 'new'} {...p} /> : null
}
function CustomerForm(p: CustomerFormDialogProps) {
  const [v, setV] = useState<CustomerFormValue>(p.initial ?? EMPTY)
  const [error, setError] = useState<string>()
  const institution = v.type === 'institutional'
  const set = (patch: Partial<CustomerFormValue>) => { setV({ ...v, ...patch }); setError(undefined) }
  const save = () => {
    if (!v.name.trim()) { setError('Ingresa el nombre o la razón social.'); return }
    if (institution && !v.documentNumber.trim()) { setError('El NIT es obligatorio para instituciones.'); return }
    const problem = p.onSave({ ...v, documentType: institution ? 'NIT' : v.documentType })
    if (problem) setError(problem)
  }
  return (
    <Dialog open onClose={p.onClose} title={p.initial ? 'Editar cliente' : 'Nuevo cliente'} subtitle="Datos para ventas, cotizaciones y pedidos" icon={Users}
      onSubmit={save} error={error}
      footer={<><Button size="lg" icon={X} onClick={p.onClose}>Cancelar</Button><Button size="lg" type="submit" variant="primary" icon={Check}>Guardar cliente</Button></>}>
      <FormSection title="Identificación fiscal" icon={FileText}>
        <Control label="Tipo de cliente" large><SelectField options={p.typeOptions} value={v.type} onChange={(e) => set({ type: e.target.value as CustomerType, ...(e.target.value === 'institutional' ? { documentType: 'NIT' } : {}) })} /></Control>
        <Control label="Nombre o razón social" large><TextInput value={v.name} maxLength={120} data-autofocus onChange={(e) => set({ name: e.target.value })} /></Control>
        <FormPair>
          <Control label="Tipo de documento" large><SelectField disabled={institution} options={[{ value: '', label: 'Elige el tipo' }, ...p.documentOptions]} value={institution ? 'NIT' : v.documentType} onChange={(e) => set({ documentType: e.target.value })} /></Control>
          <Control label={institution ? 'NIT obligatorio' : 'Número de documento'} large><TextInput value={v.documentNumber} maxLength={48} inputMode={institution ? 'numeric' : 'text'} onChange={(e) => set({ documentNumber: e.target.value })} /></Control>
        </FormPair>
      </FormSection>
      <FormSection title="Contacto y condiciones" icon={Users}>
        <FormPair>
          <Control label="Teléfono" large><TextInput type="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} /></Control>
          <Control label="Correo electrónico" large><TextInput type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} /></Control>
          <Control label="Ciudad" large><TextInput value={v.city} onChange={(e) => set({ city: e.target.value })} /></Control>
          <Control label="Condición habitual" large><SelectField options={[{ value: 'Contado', label: 'Contado' }, { value: 'Crédito', label: 'Crédito' }]} value={v.condition} onChange={(e) => set({ condition: e.target.value as 'Contado' | 'Crédito' })} /></Control>
        </FormPair>
      </FormSection>
    </Dialog>
  )
}
