import type { CajaSummary, EmpresaConfig, SucursalSummary, UserSummary } from '../../application/ports/configRepository'
import type { BranchRow, CompanyValue, UserRow } from '../../ui/operaciones/ConfiguracionView'

const campos: Record<keyof CompanyValue, keyof EmpresaConfig> = {
  name: 'razonSocial', nit: 'nit', city: 'ciudad', address: 'direccion', phone: 'telefono', email: 'email', footer: 'pieDocumento',
}

export function toCompanyValue(empresa: EmpresaConfig): CompanyValue {
  return {
    name: empresa.razonSocial, nit: empresa.nit, city: empresa.ciudad, address: empresa.direccion,
    phone: empresa.telefono, email: empresa.email, footer: empresa.pieDocumento,
  }
}

export function aplicarCambioEmpresa(empresa: EmpresaConfig, patch: Partial<CompanyValue>): EmpresaConfig {
  const cambios = Object.entries(patch).map(([key, value]) => [campos[key as keyof CompanyValue], value])
  return { ...empresa, ...Object.fromEntries(cambios) }
}

/** Los renglones del encabezado del ticket, sin los datos que faltan. */
export function toTicketLines(empresa: EmpresaConfig): string[] {
  return [empresa.nit && `NIT ${empresa.nit}`, empresa.direccion, empresa.ciudad, empresa.telefono].filter(Boolean)
}

export function toUserRow(user: UserSummary): UserRow {
  return { id: String(user.id), name: user.nombre, email: user.email || '—', role: user.rol, active: user.activo }
}

export function toBranchRows(sucursales: SucursalSummary[], cajas: CajaSummary[]): BranchRow[] {
  return [
    ...sucursales.map((s) => ({ id: `sucursal-${s.id}`, name: s.nombre, detail: `Sucursal #${s.id}` })),
    ...cajas.map((c): BranchRow => ({
      id: `caja-${c.id}`, name: c.nombre, detail: 'Caja',
      status: c.activa ? { label: 'Activa', tone: 'green' } : { label: 'Inactiva', tone: 'neutral' },
    })),
  ]
}
