import { ArrowLeftRight } from 'lucide-react'
import type { ComponentProps } from 'react'
import type { TransferMotivo } from '../../application/shared/models'
import { EmptyState, Notice } from '../../ui'
import { TransferEditorDialog } from '../../ui/operaciones/TransferEditorDialog'
import { TrasladosView, type TransferFilter } from '../../ui/operaciones/TrasladosView'
import { motivoLabel, sucursalLabel } from './transferFormat'
import { TransfersPage, type BandejaTraslados } from './TransfersPage'
import { toTrasladoRecord } from './trasladosKitMappers'
import { useTransferForm, type TransferFormProps } from './useTransferForm'

const filtros = { todos: 'all', solicitado: 'pending', transito: 'transit', cerrados: 'closed' } as const
const grupos = { all: 'todos', pending: 'solicitado', transit: 'transito', closed: 'cerrados' } as const
const motivos = Object.entries(motivoLabel).map(([value, label]) => ({ value, label }))
const direcciones = [{ value: 'forward', label: 'Almacén → Tienda' }, { value: 'reverse', label: 'Tienda → Almacén' }]

function BandejaKit({ bandeja: b }: { bandeja: BandejaTraslados }) {
  const listo = b.estado === 'ready'
  const filas = listo ? b.traslados : []
  const titulo = b.estado === 'loading' ? 'Cargando traslados'
    : b.estado === 'error' ? 'No se pudieron cargar los traslados'
      : b.total ? 'No hay traslados con esos filtros' : 'No hay solicitudes de traslado'

  return <TrasladosView
    records={filas.map((t) => toTrasladoRecord(t, b.ahora))}
    search={b.query}
    onSearch={b.setQuery}
    searchPlaceholder="Número, asunto, ubicación o solicitante"
    filter={filtros[b.filtro]}
    onFilter={(filter: TransferFilter) => b.setFiltro(grupos[filter])}
    selectedId={listo ? b.seleccionado?.id : undefined}
    onSelect={b.seleccionar}
    onNew={b.nuevo}
    onRefresh={b.actualizar}
    refreshDisabled={b.ocupado}
    onOpen={() => { if (b.seleccionado) b.abrir(b.seleccionado) }}
    count={listo ? undefined : ''}
    notice={b.error ? <Notice tone="amber"><span role="alert">{b.error}</span></Notice> : undefined}
    emptyState={<EmptyState icon={ArrowLeftRight} title={titulo} />}
  />
}

function EditorKit(props: TransferFormProps) {
  const form = useTransferForm(props)
  return <TransferEditorDialog
    subtitle={`${sucursalLabel[form.origin]} → ${sucursalLabel[form.destination]}`}
    direction={form.reverse ? 'reverse' : 'forward'}
    directions={direcciones}
    onDirection={(value) => form.setReverse(value === 'reverse')}
    reason={form.motivo}
    reasons={motivos}
    onReason={(value) => form.changeMotivo(value as TransferMotivo)}
    reference={form.referencia}
    onReference={form.setReferencia}
    note={form.nota}
    onNote={form.setNota}
    query={form.productQuery}
    onQuery={form.setProductQuery}
    results={form.productResults.map((product) => ({ key: String(product.id), name: product.nombre, sku: product.sku }))}
    onAdd={(key) => { const product = form.productResults.find((item) => String(item.id) === key); if (product) form.addProduct(product) }}
    lines={form.lines.map((line) => {
      const presentations = form.presentationsByProduct[line.productId] ?? []
      return {
        key: line.productId, name: line.name, sku: line.sku, quantity: line.quantity,
        presentation: String(line.presentacionId ?? presentations.find((p) => p.esBase)?.id ?? presentations[0]?.id ?? ''),
        presentations: presentations.map((p) => ({ value: String(p.id), label: p.nombre })),
      }
    })}
    onQuantity={(key, quantity) => form.updateLine(key, { quantity })}
    onPresentation={(key, value) => form.choosePresentation(key, Number(value))}
    onRemove={form.removeLine}
    canSave={form.valid}
    saving={form.saving}
    error={form.error || undefined}
    onClose={() => { if (!form.saving) props.onClose() }}
    onSave={() => void form.submit()}
  />
}

/** Traslados con las vistas del kit de interfaz; la lógica y el detalle siguen en TransfersPage. */
export function TransfersPageKit(props: Omit<ComponentProps<typeof TransfersPage>, 'Bandeja' | 'Editor'>) {
  return <TransfersPage {...props} Bandeja={BandejaKit} Editor={EditorKit} />
}
