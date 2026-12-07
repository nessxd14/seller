import type { ReactNode } from 'react'
import { Building2, Calculator, Printer, Store, Users } from 'lucide-react'
import { PageHeader } from '../shell/PageHeader'
import { Badge, Surface, SurfaceHead, type Tone } from '../primitives/Display'
import { Button } from '../primitives/Button'
import { Control, PrefixSelect, SearchField, TextInput, type Option } from '../primitives/Inputs'
import { cx, money, plural } from '../format'
import { ChoiceCards, FormPair, TextArea } from '../shared/Forms'
import { DataTable } from '../shared/Tray'
import s from './Operaciones.module.css'

export type ConfigSection = 'company' | 'users' | 'branches' | 'printing' | 'totals'
const SECTIONS: Array<{ key: ConfigSection; label: string; icon: typeof Users }> = [
  { key: 'company', label: 'Empresa', icon: Store }, { key: 'users', label: 'Usuarios', icon: Users },
  { key: 'branches', label: 'Sucursales y caja', icon: Building2 }, { key: 'printing', label: 'Impresión', icon: Printer }, { key: 'totals', label: 'Totales', icon: Calculator },
]

export interface CompanyValue { name: string; nit: string; city: string; address: string; phone: string; email: string; footer: string }
export interface UserRow { id: string; name: string; email: string; role: string; active: boolean }
export interface BranchRow { id: string; name: string; detail: string; status: { label: string; tone: Tone } }

export interface ConfiguracionViewProps {
  section: ConfigSection
  onSection: (s: ConfigSection) => void
  canEdit: boolean
  company: CompanyValue
  onCompany: (patch: Partial<CompanyValue>) => void
  companyDirty: boolean
  onSaveCompany: () => void
  users: UserRow[]
  userSearch: string
  onUserSearch: (v: string) => void
  branches: BranchRow[]
  onOpenCash: () => void
  ticketWidth: '80' | '58'
  onTicketWidth: (w: '80' | '58') => void
  totalsMode: string
  onTotalsMode: (v: string) => void
  totalsOptions: Option[]
  /** Ejemplo de totales con el modo elegido. */
  totalsExample: Array<[string, number]>
}

function TicketPreview({ company, width }: { company: CompanyValue; width: '80' | '58' }) {
  return (
    <div className={cx(s.ticket, width === '80' && s.ticketWide)}>
      <strong>{[company.name || 'Empresa', company.city].filter(Boolean).join(' · ')}</strong>
      <div><span>1 × Cuaderno A4</span><b className="sx-num">Bs 18,50</b></div>
      <small>{company.footer || 'Demostración · Documento no fiscal'}</small>
    </div>
  )
}

export function ConfiguracionView(p: ConfiguracionViewProps) {
  let body: ReactNode
  let preview: ReactNode
  if (p.section === 'company') {
    const field = (label: string, key: keyof CompanyValue, type = 'text') => (
      <Control label={label} large><TextInput type={type} value={p.company[key]} disabled={!p.canEdit} onChange={(e) => p.onCompany({ [key]: e.target.value })} /></Control>
    )
    body = <>
      <div className={s.configBody}>
        <FormPair>{field('Razón social', 'name')}{field('NIT', 'nit')}{field('Ciudad', 'city')}{field('Dirección', 'address')}{field('Teléfono', 'phone', 'tel')}{field('Correo electrónico', 'email', 'email')}</FormPair>
        <Control label="Pie del ticket" large><TextArea value={p.company.footer} disabled={!p.canEdit} onChange={(e) => p.onCompany({ footer: e.target.value })} /></Control>
      </div>
      <footer className={s.configFoot}><Button variant="primary" size="lg" disabled={!p.canEdit || !p.companyDirty} onClick={p.onSaveCompany}>Guardar cambios</Button></footer>
    </>
    preview = <Surface aria-label="Vista previa del ticket"><SurfaceHead title="Vista previa del ticket" /><TicketPreview company={p.company} width={p.ticketWidth} /></Surface>
  } else if (p.section === 'users') {
    body = <div className={s.configBody} style={{ paddingInline: 4 }}>
      <div style={{ paddingInline: 12, maxWidth: 420 }}><SearchField compact value={p.userSearch} onChange={(e) => p.onUserSearch(e.target.value)} placeholder="Nombre, correo o rol" aria-label="Buscar usuario" /></div>
      <DataTable label="Usuarios" rows={p.users} rowKey={(u) => u.id} columns={[
        { label: 'Nombre', strong: true, cell: (u) => u.name }, { label: 'Correo', cell: (u) => u.email }, { label: 'Rol', cell: (u) => u.role },
        { label: 'Estado', cell: (u) => <Badge dot compact tone={u.active ? 'green' : 'neutral'}>{u.active ? 'Activo' : 'Inactivo'}</Badge> },
      ]} />
    </div>
  } else if (p.section === 'branches') {
    body = <div className={s.configBody}>
      {p.branches.map((b) => <div key={b.id} className={s.branch}><span><strong>{b.name}</strong><small>{b.detail}</small></span><Badge dot tone={b.status.tone}>{b.status.label}</Badge></div>)}
      <div><Button onClick={p.onOpenCash}>Abrir vista de Caja</Button></div>
    </div>
  } else if (p.section === 'printing') {
    body = <div className={s.configBody}>
      <h3>Formato predeterminado del ticket</h3>
      <ChoiceCards name="ticket-width" value={p.ticketWidth} onChange={p.onTicketWidth} options={[{ value: '80', label: 'Térmico 80 mm' }, { value: '58', label: 'Térmico 58 mm' }]} />
      <p style={{ color: 'var(--sx-muted)', fontSize: 13 }}>Se aplica a Venta y Venta Directa. Puedes cambiar el ancho para una impresión desde la vista previa.</p>
    </div>
    preview = <Surface aria-label="Vista previa del formato"><SurfaceHead title="Vista previa del formato" /><TicketPreview company={p.company} width={p.ticketWidth} /></Surface>
  } else {
    body = <div className={s.configBody}>
      <p style={{ color: 'var(--sx-muted)', fontSize: 13 }}>Elige cómo se muestran los totales en las operaciones nuevas.</p>
      <div><PrefixSelect prefix="Totales" aria-label="Modo de totales" options={p.totalsOptions} value={p.totalsMode} onChange={(e) => p.onTotalsMode(e.target.value)} /></div>
      <div className={s.totalsBox}>{p.totalsExample.map(([k, v]) => <div key={k}><span>{k}</span><strong className="sx-num">{money(v)}</strong></div>)}</div>
    </div>
  }
  const current = SECTIONS.find((x) => x.key === p.section)!
  const titles: Record<ConfigSection, string> = { company: 'Datos de la empresa', users: 'Usuarios', branches: 'Sucursales y caja', printing: 'Impresión', totals: 'Modo de totales' }
  return (
    <>
      <PageHeader title="Configuración" description="Administra los datos y las preferencias de Seller." />
      <div className={cx(s.config, !preview && s.configWide)}>
        <Surface as="div"><nav className={s.menu} aria-label="Secciones de configuración">
          {SECTIONS.map(({ key, label, icon: Icon }) => (
            <button key={key} type="button" className={s.menuItem} aria-current={key === p.section ? 'page' : undefined} onClick={() => p.onSection(key)}><Icon aria-hidden />{label}</button>
          ))}
        </nav></Surface>
        <Surface aria-label={current.label}>
          <SurfaceHead title={titles[p.section]} actions={p.section === 'users' ? <small>{plural(p.users.length, 'usuario')}</small> : undefined} />
          {body}
        </Surface>
        {preview}
      </div>
    </>
  )
}
