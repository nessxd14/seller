import { FileText } from 'lucide-react'
import type { ComponentProps } from 'react'
import type { BorradorOperacionTipo } from '../../application/shared/models'
import { Button, EmptyState, Notice, SelectField } from '../../ui'
import { BorradoresView, type DraftFilter } from '../../ui/comercial/OperationTrays'
import { tipoBorradorLabel } from './borradorFila'
import { BorradoresPage, type BandejaBorradores } from './BorradoresPage'
import { toBorradorRecord } from './borradoresKitMappers'

const filtros = { '': 'all', vigente: 'valid', vencido: 'expired' } as const
const vigencias = { all: '', valid: 'vigente', expired: 'vencido' } as const

function BandejaKit({ bandeja: b }: { bandeja: BandejaBorradores }) {
  const actual = b.filas.find((fila) => fila.id === b.seleccionada)
  const titulo = !b.cargados ? (b.error ? 'No se pudieron cargar los borradores' : 'Cargando borradores')
    : b.total ? 'No hay borradores con esos filtros' : 'Todavía no guardaste ningún borrador'

  return <BorradoresView
    records={b.filas.map(toBorradorRecord)}
    search={b.query}
    onSearch={b.setQuery}
    filter={filtros[b.vigencia]}
    onFilter={(filter: DraftFilter) => b.setVigencia(vigencias[filter])}
    selectedId={b.seleccionada}
    onSelect={b.seleccionar}
    onGoVenta={b.irVenta}
    onRetake={() => { if (actual) b.retomar(actual) }}
    onDelete={() => { if (actual) b.eliminar(actual) }}
    busy={b.ocupado}
    count={b.cargados ? undefined : ''}
    extraFilters={<SelectField autoWidth aria-label="Tipo de operación" value={b.tipo} onChange={(e) => b.setTipo(e.target.value as BorradorOperacionTipo | '')}
      options={[{ value: '', label: 'Todos los tipos' }, ...Object.entries(tipoBorradorLabel).map(([value, label]) => ({ value, label }))]} />}
    notice={b.error ? <Notice tone="amber"><span role="alert">No se pudieron cargar los borradores</span> <Button size="sm" onClick={b.reintentar}>Reintentar</Button></Notice> : undefined}
    emptyState={<EmptyState icon={FileText} title={titulo} />}
  />
}

/** Borradores con las vistas del kit de interfaz; la lógica y la revisión de cambios siguen en BorradoresPage. */
export function BorradoresPageKit(props: Omit<ComponentProps<typeof BorradoresPage>, 'Bandeja'>) {
  return <BorradoresPage {...props} Bandeja={BandejaKit} />
}
