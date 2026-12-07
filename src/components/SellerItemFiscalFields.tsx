import { ChevronDown, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { coincideBusqueda } from '../domain/customers/textSearch'
import { claveHomologacion, homologacionesItemSin, sectoresItemSin, unidadesSinPara, type ClasificacionItemDraft, type SectorItemSin } from '../domain/sales/sellerFiscalCatalog'

export function SellerItemFiscalFields({ unidad, value, onChange }: {
  unidad: string
  value: ClasificacionItemDraft
  onChange: (value: ClasificacionItemDraft) => void
}) {
  const unidades = unidadesSinPara(unidad)
  const [query, setQuery] = useState('')
  const summary = useRef<HTMLElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const options = homologacionesItemSin.filter((option) => option.sector === value.sector)
  const selected = options.find((option) => claveHomologacion(option) === value.producto)
  const matches = options.filter((option) => coincideBusqueda(
    `${option.descripcion} ${option.codigoProductoSin} ${option.actividadEconomica}`, query,
  ))
  const serviceInBooks = value.sector === 8 && unidad === 'UNIDAD (SERVICIOS)'

  function closePicker(disclosure: HTMLDetailsElement | null) {
    if (disclosure) disclosure.open = false
    setQuery('')
    summary.current?.focus()
  }

  return <fieldset className="seller-item-fiscal full">
    <legend>Clasificación SIN</legend>
    <div className="seller-item-fiscal-fields">
      <label>Sector fiscal
        <select value={value.sector} onChange={(event) => onChange({ ...value, sector: Number(event.target.value) as SectorItemSin, producto: undefined })}>
          <option value={1}>{sectoresItemSin[1]} · 1</option>
          <option value={8}>{sectoresItemSin[8]} · 8</option>
        </select>
      </label>
      {unidades.length === 1 && <div className="seller-fiscal-unit">
        <span>Código SIN de unidad</span><strong>{unidades[0]}</strong>
      </div>}
      {unidades.length > 1 && <label>Código SIN de unidad
        <select required value={value.codigoUnidad ?? ''} onChange={(event) =>
          onChange({ ...value, codigoUnidad: event.target.value ? Number(event.target.value) : undefined })}>
          <option value="">Elige el código de {unidad}</option>
          {unidades.map((codigo) => <option value={codigo} key={codigo}>{codigo} · {unidad}</option>)}
        </select>
      </label>}
    </div>
    {serviceInBooks && <p className="seller-fiscal-issue" role="status">El sector Tasa cero · Libros requiere una unidad de bienes.</p>}
    {unidad && unidades.length === 0 && <p className="seller-fiscal-issue" role="status">Elige una unidad del clasificador para asignar su código SIN.</p>}
    <details className="seller-homologation" onToggle={(event) => {
      if (event.currentTarget.open) search.current?.focus()
    }} onKeyDown={(event) => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.preventDefault()
        event.stopPropagation()
        closePicker(event.currentTarget)
      }
    }}>
      <summary ref={summary}>
        <span><b>Homologación de producto o servicio</b><small>{selected ? `${selected.codigoProductoSin} · ${selected.descripcion}` : 'Pendiente de homologar'}</small></span>
        <ChevronDown size={17} aria-hidden />
      </summary>
      <div className="seller-homologation-options">
        <label className="seller-unit-search"><Search size={16} aria-hidden />
          <input ref={search} type="search" aria-label="Buscar código o producto SIN" placeholder="Código, nombre o actividad" value={query}
            onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }} />
        </label>
        <div className="seller-homologation-results">
          {matches.map((option) => {
            const key = claveHomologacion(option)
            return <button type="button" key={key} aria-pressed={value.producto === key} onClick={(event) => {
              onChange({ ...value, producto: key })
              closePicker(event.currentTarget.closest('details'))
            }}>
              <span><b>{option.codigoProductoSin}</b> · {option.descripcion}</span>
              <small>Actividad económica {option.actividadEconomica}</small>
            </button>
          })}
          {matches.length === 0 && <p role="status">El catálogo disponible no contiene esa búsqueda.</p>}
        </div>
        {selected && <button type="button" className="seller-clear-homologation" onClick={(event) => {
          onChange({ ...value, producto: undefined })
          closePicker(event.currentTarget.closest('details'))
        }}>Dejar pendiente de homologar</button>}
      </div>
    </details>
  </fieldset>
}
