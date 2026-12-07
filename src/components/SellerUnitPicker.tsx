import { ChevronDown, Info, Search } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { coincideBusqueda } from '../domain/customers/textSearch'
import { sellerItemUnits, type SellerItemUnit } from '../domain/sales/sellerItemUnits'

const unitsByName = new Map(sellerItemUnits.flatMap(({ units }) => units.map((unit) => [unit.name, unit] as const)))

function UnitDescription({ unit }: { unit: SellerItemUnit }) {
  return <div className="seller-unit-description">
    <Info size={17} aria-hidden />
    <div><strong>{unit.name}</strong><p>{unit.usage}</p><p><b>Ejemplo</b> · {unit.example}</p></div>
  </div>
}

export function SellerUnitPicker({ value, onChange, optional = false }: {
  value: string
  onChange: (unit: string) => void
  optional?: boolean
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [preview, setPreview] = useState<SellerItemUnit>()
  const current = unitsByName.get(value)
  const groups = sellerItemUnits.map(({ group, units }) => ({
    group,
    units: units.filter(({ name }) => coincideBusqueda(name, query)),
  })).filter(({ units }) => units.length)

  const close = () => { setOpen(false); setQuery(''); setPreview(undefined); trigger.current?.focus() }
  const select = (unit: string) => { onChange(unit); close() }

  return <div className="seller-unit-picker full" onKeyDown={(event) => {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); close() }
  }}>
    <span id={id + '-label'}>Unidad de medida {!optional && <span aria-hidden="true">*</span>}</span>
    <button type="button" ref={trigger} className="seller-unit-trigger" aria-label={`Unidad de medida: ${value || 'Selecciona una unidad'}`}
      aria-controls={id + '-choices'} aria-expanded={open} onClick={() => {
        if (open) close()
        else { setOpen(true); requestAnimationFrame(() => search.current?.focus()) }
      }}>
      <span>{value || 'Selecciona una unidad'}</span><ChevronDown size={16} aria-hidden />
    </button>
    <div id={id + '-choices'} hidden={!open} className="seller-unit-choices">
      <label className="seller-unit-search"><Search size={15} aria-hidden />
        <input ref={search} type="search" aria-label="Filtrar unidades" placeholder="Caja, resma, litro…" value={query}
          onChange={(event) => { setQuery(event.target.value); setPreview(undefined) }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            const matches = groups.flatMap(({ units }) => units)
            if (matches.length === 1) select(matches[0].name)
          }} />
      </label>
      <div className="seller-unit-results" role="group" aria-labelledby={id + '-label'}>
        {optional && !query && <button type="button" className="seller-unit-option" onClick={() => select('')}>Sin unidad</button>}
        {!groups.length && <p role="status">Sin coincidencias.</p>}
        {groups.map(({ group, units }) => <div key={group}>
          <h4>{group}</h4>
          <ul>{units.map((unit) => <li key={unit.name}>
            <button type="button" className="seller-unit-option" aria-pressed={value === unit.name} onClick={() => select(unit.name)}>{unit.name}</button>
            <button type="button" className="seller-unit-info" aria-label={`Información de ${unit.name}`} aria-pressed={preview?.name === unit.name}
              onFocus={() => setPreview(unit)} onMouseEnter={() => setPreview(unit)} onClick={() => setPreview(unit)}><Info size={16} aria-hidden /></button>
          </li>)}</ul>
        </div>)}
      </div>
      {preview && <UnitDescription key={preview.name} unit={preview} />}
    </div>
    {!open && current && <UnitDescription key={current.name} unit={current} />}
    {!open && value && !current && <small className="seller-unit-legacy">Unidad registrada previamente.</small>}
  </div>
}
