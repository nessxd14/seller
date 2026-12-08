import { AlertTriangle, Users, Store, type LucideIcon } from 'lucide-react'
import type { ComponentProps } from 'react'
import { LegacyBlock } from '../../components/LegacyBlock'
import { Control, EmptyState, Notice, TextInput } from '../../ui'
import { ConfiguracionView, type ConfigSection } from '../../ui/operaciones/ConfiguracionView'
import { ImageUploadControl } from '../../ui/operaciones/ImageUploadControl'
import { FormPair } from '../../ui/shared/Forms'
import { ConfigPage, type BandejaConfig, type SettingsSection } from './ConfigPage'
import { aplicarCambioEmpresa, toBranchRows, toCompanyValue, toTicketLines, toUserRow } from './configKitMappers'
import { useImageUpload, type ImageUploadOptions } from './useImageUpload'

const claves: Record<SettingsSection, ConfigSection> = { empresa: 'company', usuarios: 'users', operacion: 'branches', impresion: 'printing', hermes: 'sync' }
const secciones: Partial<Record<ConfigSection, SettingsSection>> = { company: 'empresa', users: 'usuarios', branches: 'operacion', printing: 'impresion', sync: 'hermes' }

const estado = (icon: LucideIcon, title: string) => <EmptyState icon={icon} title={title} />

function Imagen({ hint, disabled, ...options }: ImageUploadOptions & { hint: string; disabled: boolean }) {
  const imagen = useImageUpload(options)
  return <ImageUploadControl label={options.label} hint={hint} previewUrl={imagen.previewUrl || undefined}
    disabled={disabled || imagen.uploading} onFile={(file) => void imagen.onFile(file)} />
}

function BandejaKit({ bandeja: b }: { bandeja: BandejaConfig }) {
  const usuariosListos = b.usersStatus === 'ready'
  const filas = toBranchRows(b.sucursales, b.cajas)

  const firma = b.conFirma ? <>
    <FormPair>
      <Control label="Nombre de quien firma" large><TextInput disabled={!b.canEdit} value={b.empresa.firmaNombre} placeholder="Ej. Rony Argana" onChange={(e) => b.setEmpresa({ ...b.empresa, firmaNombre: e.target.value })} /></Control>
      <Control label="Cargo" large><TextInput disabled={!b.canEdit} value={b.empresa.firmaCargo} placeholder="Ej. Gerente Comercial" onChange={(e) => b.setEmpresa({ ...b.empresa, firmaCargo: e.target.value })} /></Control>
    </FormPair>
    <FormPair>
      <Imagen label="Sello" hint="PNG con fondo transparente — un JPG con fondo blanco tapa el texto del documento." url={b.empresa.selloUrl} disabled={!b.canEdit} notify={b.notify} onUploaded={(url) => b.setEmpresa({ ...b.empresa, selloUrl: url })} />
      <Imagen label="Firma" hint="PNG con fondo transparente, igual que el sello." url={b.empresa.firmaUrl} disabled={!b.canEdit} notify={b.notify} onUploaded={(url) => b.setEmpresa({ ...b.empresa, firmaUrl: url })} />
    </FormPair>
  </> : undefined

  return <ConfiguracionView
    sections={b.secciones.map((seccion) => claves[seccion])}
    section={claves[b.section]}
    onSection={(key) => { const seccion = secciones[key]; if (seccion) b.setSection(seccion) }}
    canEdit={b.canEdit}
    company={toCompanyValue(b.empresa)}
    onCompany={(patch) => b.setEmpresa(aplicarCambioEmpresa(b.empresa, patch))}
    companyDirty={!b.saving && Boolean(b.empresa.razonSocial.trim())}
    onSaveCompany={b.guardar}
    saveLabel={b.saving ? 'Guardando...' : 'Guardar cambios'}
    companyNote={b.canEdit ? 'Aparecen en tickets, cotizaciones, pedidos y notas de entrega.' : <Notice tone="amber">Solo un administrador puede editar los datos de la empresa.</Notice>}
    companyState={b.empresaStatus === 'loading' ? estado(Store, 'Cargando datos de la empresa') : b.empresaStatus === 'error' ? estado(AlertTriangle, 'No se pudieron cargar los datos de la empresa') : undefined}
    companyExtra={firma}
    footerLabel="Pie de documento"
    ticketLines={toTicketLines(b.empresa)}
    users={usuariosListos ? b.usuarios.map(toUserRow) : []}
    userSearch={b.userQuery}
    onUserSearch={b.setUserQuery}
    usersCount={usuariosListos ? undefined : ''}
    usersNote="Solo lectura — la creación y edición de usuarios se gestiona fuera del POS."
    usersState={b.usersStatus === 'loading' ? estado(Users, 'Cargando usuarios')
      : b.usersStatus === 'error' ? estado(AlertTriangle, 'No se pudieron cargar los usuarios')
        : !b.totalUsuarios ? estado(Users, 'No hay usuarios')
          : !b.usuarios.length ? estado(Users, 'No encontramos usuarios') : undefined}
    branches={filas}
    branchesState={filas.length ? undefined : estado(Store, 'No hay sucursales ni cajas disponibles')}
    ticketWidth={b.printFormat === 'ticket-58' ? '58' : '80'}
    onTicketWidth={(width) => b.changeFormat(width === '58' ? 'ticket-58' : 'ticket-80')}
    ticketNote="Las preferencias se guardan en este dispositivo. También puedes cambiar el ancho desde la vista previa de una impresión."
    docFormat={{
      title: 'Cotizaciones y notas de entrega',
      value: b.docPrintFormat,
      options: [{ value: 'carta', label: 'Carta' }, { value: 'rollo-80', label: 'Rollo 80 mm' }],
      onChange: (value) => b.changeDocFormat(value === 'rollo-80' ? 'rollo-80' : 'carta'),
      note: 'Los pedidos siempre se imprimen en carta.',
    }}
    // La cola de reintentos con Hermes sigue siendo la pieza anterior: mueve dinero y no se reescribe aquí.
    syncContent={b.sync ? <LegacyBlock bare className="settings-workspace">{b.sync}</LegacyBlock> : undefined}
  />
}

/** Configuración con la vista del kit de interfaz; la lógica sigue en ConfigPage. */
export function ConfigPageKit(props: Omit<ComponentProps<typeof ConfigPage>, 'Bandeja'>) {
  return <ConfigPage {...props} Bandeja={BandejaKit} />
}
