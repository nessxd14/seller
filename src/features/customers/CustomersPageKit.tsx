import { Users } from 'lucide-react'
import type { ComponentProps } from 'react'
import { DuplicateCustomerPanel } from '../../components/DuplicateCustomerPanel'
import { LegacyBlock } from '../../components/LegacyBlock'
import { SaldoBadge } from '../../components/SaldoBadge'
import { featureFlags } from '../../config/featureFlags'
import { Button, EmptyState, Notice } from '../../ui'
import { ClientesView } from '../../ui/comercial/ClientesView'
import { CustomerEditorDialog } from '../../ui/comercial/CustomerEditorDialog'
import { aplicarCambios, toClienteRecord, toEditorValue } from './clientesKitMappers'
import { customerTypeLabel, usualChannelLabel } from './customerEstado'
import { CustomersPage, type BandejaClientes } from './CustomersPage'
import { useCustomerEditor, type CustomerEditorProps } from './useCustomerEditor'

const toOptions = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }))
const typeOptions = toOptions(customerTypeLabel)
const channelOptions = toOptions(usualChannelLabel)

function BandejaKit({ bandeja: b }: { bandeja: BandejaClientes }) {
  const actual = b.seleccionado
  const listo = b.estado === 'ready'
  const conFiltros = Boolean(b.query || b.tipo)

  return <ClientesView
    customers={listo ? b.clientes.map((customer) => toClienteRecord(customer, b.saldos, featureFlags.supabase)) : []}
    search={b.query}
    onSearch={b.setQuery}
    type={b.tipo}
    onType={b.setTipo}
    typeOptions={[{ value: '', label: 'Todos los tipos' }, ...typeOptions]}
    selectedId={listo ? actual?.id : undefined}
    onSelect={b.seleccionar}
    onNew={b.nuevo}
    onEdit={() => { if (actual) b.editar(actual) }}
    onHistory={b.verHistorialPagos && actual && actual.type !== 'retail' ? () => b.verHistorialPagos?.(actual) : undefined}
    onDelete={b.eliminar && actual ? () => b.eliminar?.(actual) : undefined}
    count={listo ? undefined : ''}
    extraFilters={conFiltros ? <Button size="sm" onClick={() => { b.setQuery(''); b.setTipo('') }}>Limpiar filtros</Button> : undefined}
    notice={b.estado === 'error' ? <Notice tone="amber"><span role="alert">No se pudieron cargar los clientes</span> <Button size="sm" onClick={b.reintentar}>Reintentar</Button></Notice> : undefined}
    emptyState={b.estado === 'error' ? <></> : <EmptyState icon={Users} title={!listo ? 'Cargando clientes' : b.total ? 'No encontramos coincidencias' : 'Tu directorio está listo para el primer cliente'} />}
    accountExtra={featureFlags.supabase && actual && actual.type !== 'retail' ? <LegacyBlock bare><SaldoBadge clienteId={actual.id} /></LegacyBlock> : undefined}
  />
}

function EditorKit(props: CustomerEditorProps) {
  const { isNew, onClose, onGoToCustomer } = props
  const editor = useCustomerEditor(props)
  const { value, saving, duplicado } = editor
  // El diálogo del kit no usa la validación del navegador: el formato del correo se revisa aquí.
  const guardar = () => {
    if (value.email && !/^[^\s@]+@[^\s@]+$/.test(value.email)) { editor.setError('Revisa el formato del correo.'); return }
    void editor.submit()
  }

  return <CustomerEditorDialog
    isNew={isNew}
    value={toEditorValue(value)}
    onChange={(patch) => editor.setValue((current) => aplicarCambios(current, patch))}
    typeOptions={typeOptions}
    channelOptions={channelOptions}
    requireDocument={editor.requiereNit}
    showCreditLimit={!featureFlags.supabase}
    showCeiling={editor.requiereTope}
    saving={saving}
    error={editor.error || undefined}
    onClose={() => { if (!saving) onClose() }}
    onSave={guardar}
  >
    {!editor.requiereNit && editor.documentoFaltante && <Notice>Este cliente no tiene documento cargado — puedes completarlo más adelante.</Notice>}
    {isNew && featureFlags.supabase && <LegacyBlock bare>
      <DuplicateCustomerPanel nombre={value.name} documento={value.document} onCandidatesChange={editor.setCandidatosSimilares} onUseCustomer={(candidate) => void editor.usarCandidato(candidate)} />
    </LegacyBlock>}
    {duplicado && <Button onClick={() => onGoToCustomer(duplicado)}>Ver a {duplicado.name}</Button>}
  </CustomerEditorDialog>
}

/** Clientes con las vistas del kit de interfaz; la lógica sigue en CustomersPage y useCustomerEditor. */
export function CustomersPageKit(props: Omit<ComponentProps<typeof CustomersPage>, 'Bandeja' | 'Editor'>) {
  return <CustomersPage {...props} Bandeja={BandejaKit} Editor={EditorKit} />
}
