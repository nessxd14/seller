import { ArrowRight, FileText, ShoppingCart, Trash2, Truck, Warehouse } from 'lucide-react'
import { useEffect, useState, type ComponentType } from 'react'
import { tipoBorradorLabel as tipoLabel, type FilaBorrador } from './borradorFila'
import { FeatureShell, FeatureState, FeatureToolbar } from '../shared/FeatureShell'
import { SellerTray, SellerTrayOptions, SellerTrayPreview, SellerTrayRow } from '../shared/SellerTray'
import { useTraySelection } from '../shared/useTraySelection'
import { formatMoney, money, moneyFromDecimal } from '../../domain/common/money'
import { ventaLineTotalCents } from '../../domain/sales/ventaPricing'
import { Modal } from '../../components/Modal'
import { coincideBusqueda } from '../../domain/customers/textSearch'
import { usePos } from '../../context/PosContext'
import { borradorOperacionService, productRepository } from '../../infrastructure/services'
import type { BorradorOperacionRecord, BorradorOperacionTipo } from '../../application/shared/models'
import type { BorradorContenido } from '../../domain/sales/borradorContenido'
import { revalidarCarrito, type CambioLinea } from '../../domain/sales/borradorRevalidacion'

const tipoIcon: Record<BorradorOperacionTipo, typeof ShoppingCart> = { VENTA: ShoppingCart, VENTA_DIRECTA: Warehouse, TRASLADO: Truck, COTIZACION: FileText }

const faltante = (expiraEn: string): { texto: string; vencido: boolean } => {
  const ms = new Date(expiraEn).getTime() - Date.now()
  if (ms <= 0) return { texto: 'Vencido', vencido: true }
  const horas = Math.floor(ms / 3600000)
  const minutos = Math.floor((ms % 3600000) / 60000)
  return { texto: horas > 0 ? `Vence en ${horas} h ${minutos} min` : `Vence en ${minutos} min`, vencido: false }
}

/** Lo que la bandeja del kit necesita de la página: borradores filtrados y las acciones de siempre. */
export interface BandejaBorradores {
  filas: FilaBorrador[]
  cargados: boolean
  total: number
  error: boolean
  reintentar: () => void
  seleccionada?: string
  seleccionar: (id: string) => void
  query: string
  setQuery: (value: string) => void
  tipo: BorradorOperacionTipo | ''
  setTipo: (value: BorradorOperacionTipo | '') => void
  vigencia: '' | 'vigente' | 'vencido'
  setVigencia: (value: '' | 'vigente' | 'vencido') => void
  ocupado: boolean
  irVenta: () => void
  retomar: (fila: FilaBorrador) => void
  eliminar: (fila: FilaBorrador) => void
}

/**
 * Brief S1 — bandeja de borradores: guardado explícito y cross-device (borrador_operacion,
 * RLS por usuario), presentada aparte de Suspendidas ("es una acción distinta"). El barrido
 * de verdad lo hace un pg_cron a los 7 días — acá solo se MARCA vencido a las 24 h, nunca
 * se oculta (brief: "no desaparece de golpe").
 */
export function BorradoresPage({ notify, onRetomado, Bandeja }: { notify: (message: string) => void; onRetomado: () => void; Bandeja?: ComponentType<{ bandeja: BandejaBorradores }> }) {
  const { loadSuspendedSale, loadTrasladoDraft, loadVtdDraft } = usePos()
  const [borradores, setBorradores] = useState<BorradorOperacionRecord[] | null>(null)
  const [errorLista, setErrorLista] = useState(false)
  const [query, setQuery] = useState('')
  const [tipo, setTipo] = useState<BorradorOperacionTipo | ''>('')
  const [vigencia, setVigencia] = useState<'' | 'vigente' | 'vencido'>('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [revisando, setRevisando] = useState<{ borrador: BorradorOperacionRecord; cambios: CambioLinea[]; aplicar: () => void } | null>(null)
  const [, setTick] = useState(0)

  const load = () => void borradorOperacionService.list().then((lista) => {
    setBorradores(lista)
    setErrorLista(false)
  }).catch(() => setErrorLista(true))
  useEffect(() => { load() }, [])
  useEffect(() => { const id = setInterval(() => setTick((t) => t + 1), 30000); return () => clearInterval(id) }, [])

  const eliminar = async (borrador: BorradorOperacionRecord) => {
    if (!window.confirm(`¿Eliminar el borrador ${borrador.titulo || tipoLabel[borrador.tipo]}?`)) return
    setBusyId(borrador.id)
    try {
      await borradorOperacionService.remove(borrador.id)
      notify('Borrador eliminado')
      load()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo eliminar el borrador')
    } finally {
      setBusyId(null)
    }
  }

  const retomar = async (borrador: BorradorOperacionRecord) => {
    if (borrador.tipo === 'COTIZACION') { notify('Retomar cotizaciones desde acá no está soportado todavía'); return }
    setBusyId(borrador.id)
    try {
      const contenido = borrador.contenido as BorradorContenido
      // Brief S1: "revalidar productos y precios contra la base y avisar qué cambió" — el
      // canal de precios de VTD/Traslado es siempre retail (VTD es retail-only; el
      // traslado no factura, pero igual conviene detectar productos borrados).
      const channel = contenido.tipo === 'VENTA' ? contenido.channel : 'retail'
      const { cart, cambios } = await revalidarCarrito(contenido.cart, channel, (id) => productRepository.getById(id))
      const aplicar = () => {
        if (contenido.tipo === 'VENTA') loadSuspendedSale({ channel: contenido.channel, cart, discount: contenido.discount, customer: contenido.customer })
        else if (contenido.tipo === 'VENTA_DIRECTA') loadVtdDraft({ cart, vtdUbicacionId: contenido.vtdUbicacionId, vtdPrecobrado: contenido.vtdPrecobrado })
        else loadTrasladoDraft({ cart, trasladoMotivo: contenido.trasladoMotivo, trasladoOrigenId: contenido.trasladoOrigenId, trasladoDestinoId: contenido.trasladoDestinoId })
        setRevisando(null)
        onRetomado()
        notify(`Borrador retomado${cambios.length ? ' — revisá los cambios marcados' : ''}`)
      }
      if (cambios.length) setRevisando({ borrador, cambios, aplicar })
      else aplicar()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'No se pudo retomar el borrador')
    } finally {
      setBusyId(null)
    }
  }

  const filtrados = (borradores ?? []).map((borrador) => {
    const contenido = borrador.contenido as Partial<BorradorContenido> | null
    const lineas = Array.isArray(contenido?.cart) ? contenido.cart.filter((linea) => linea && Number.isFinite(linea.precioAplicado) && Number.isFinite(linea.cantidad)) : []
    const cliente = contenido?.tipo === 'VENTA' ? contenido.customer?.name : undefined
    const subtotal = lineas.reduce((suma, linea) => suma + ventaLineTotalCents(linea), 0)
    const descuento = contenido?.tipo === 'VENTA' && Number.isFinite(contenido.discount) ? moneyFromDecimal(contenido.discount ?? 0).cents : 0
    const totalCents = borrador.tipo === 'TRASLADO' || !lineas.length ? null : Math.max(0, subtotal - Math.max(0, descuento))
    return {
      id: borrador.id, borrador, cliente, lineas, totalCents, ...faltante(borrador.expiraEn),
      titulo: borrador.titulo || `${tipoLabel[borrador.tipo]} sin título`,
    }
  }).filter(({ borrador, vencido, titulo, cliente, lineas }) => (!tipo || borrador.tipo === tipo) &&
    (!vigencia || vencido === (vigencia === 'vencido')) &&
    coincideBusqueda([titulo, cliente, tipoLabel[borrador.tipo], ...lineas.map(({ sku }) => sku)].filter(Boolean).join(' '), query))
  const seleccion = useTraySelection(filtrados)
  const actual = seleccion.active
  const fecha = (valor: string) => new Date(valor).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })

  // Aviso de precios o productos cambiados: el mismo con las dos bandejas.
  const modalCambios = <>
      {revisando && (
        <Modal title="Cambios desde que se guardó" subtitle="El borrador es una foto del momento — revisá antes de continuar" onClose={() => setRevisando(null)}>
          <div className="modal-body">
            <ul className="borrador-cambios-list">
              {revisando.cambios.map((c, i) => (
                <li key={i}>
                  {c.tipo === 'eliminado'
                    ? <span><strong>{c.nombre}</strong> ya no existe en el catálogo — se sacó de la línea.</span>
                    : <span><strong>{c.nombre}</strong>: precio guardado Bs {c.precioAnterior?.toFixed(2)}, precio actual Bs {c.precioActual?.toFixed(2)}.</span>}
                </li>
              ))}
            </ul>
          </div>
          <footer className="modal-actions">
            <button className="secondary-button" onClick={() => setRevisando(null)}>Cancelar</button>
            <button className="primary-button" onClick={revisando.aplicar}>Continuar de todas formas</button>
          </footer>
        </Modal>
      )}
  </>

  if (Bandeja) return <>
    <Bandeja bandeja={{
      filas: filtrados, cargados: borradores !== null, total: borradores?.length ?? 0, error: errorLista,
      reintentar: () => { setErrorLista(false); load() },
      seleccionada: actual?.id,
      seleccionar: (id) => { const fila = filtrados.find((item) => item.id === id); if (fila) seleccion.select(fila) },
      query, setQuery, tipo, setTipo, vigencia, setVigencia, ocupado: busyId !== null, irVenta: onRetomado,
      retomar: (fila) => void retomar(fila.borrador), eliminar: (fila) => void eliminar(fila.borrador),
    }} />
    {modalCambios}
  </>

  return (
    <FeatureShell className="borradores-workspace" eyebrow="OPERACIONES" title="Borradores" subtitle="Consulta tus operaciones guardadas y retómalas en Venta."
      action={<div className="seller-tray-hero"><button type="button" className="primary-button" onClick={onRetomado}>Ir a Venta <ArrowRight size={15} aria-hidden /></button></div>}>
      <div className="seller-tray-layout">
        <SellerTray title="Guardados" icon={FileText} count={borradores ? `${filtrados.length} ${filtrados.length === 1 ? 'borrador' : 'borradores'}` : undefined}
          filters={<FeatureToolbar query={query} onQuery={setQuery} placeholder="Título, cliente o SKU">
            <select aria-label="Tipo de operación" value={tipo} onChange={(event) => setTipo(event.target.value as typeof tipo)}>
              <option value="">Todos los tipos</option>
              {Object.entries(tipoLabel).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <SellerTrayOptions label="Vigencia" options={[['', 'Todos'], ['vigente', 'Vigentes'], ['vencido', 'Vencidos']]} value={vigencia} onChange={setVigencia} />
          </FeatureToolbar>}>
          {errorLista ? <div>
            <FeatureState type="error" text="No se pudieron cargar los borradores" />
            <button type="button" className="secondary-button" onClick={() => { setErrorLista(false); load() }}>Reintentar</button>
          </div> : borradores === null ? <FeatureState type="skeleton" text="Cargando borradores" />
            : !filtrados.length ? <FeatureState type={borradores.length ? 'no-results' : 'empty'} text={borradores.length ? 'No hay borradores con esos filtros' : 'Todavía no guardaste ningún borrador'} />
            : <ul className="seller-tray-list">{filtrados.map((fila) => <SellerTrayRow key={fila.id} icon={tipoIcon[fila.borrador.tipo]}
              title={fila.titulo} secondary={[fila.cliente, tipoLabel[fila.borrador.tipo], fecha(fila.borrador.actualizadoEn)].filter(Boolean).join(' · ')}
              selected={actual?.id === fila.id} onSelect={() => seleccion.select(fila)}
              trailing={<>{fila.totalCents !== null && <strong>{formatMoney(money(fila.totalCents))}</strong>}
                <span className="seller-tray-state" title={fila.texto} data-tone={fila.vencido ? 'amber' : 'green'}>{fila.vencido ? 'Vencido' : 'Vigente'}</span></>} />)}</ul>}
        </SellerTray>
        <SellerTrayPreview title="Vista previa del borrador" icon={FileText} mobileOpen={seleccion.mobileOpen} onClose={seleccion.close}
          state={actual && <span className="seller-tray-state" title={actual.texto} data-tone={actual.vencido ? 'amber' : 'green'}>{actual.vencido ? 'Vencido' : 'Vigente'}</span>}
          actions={actual && <>
            <button type="button" className="secondary-button" aria-label={`Eliminar borrador ${actual.titulo}`} disabled={busyId !== null} onClick={() => void eliminar(actual.borrador)}><Trash2 aria-hidden /></button>
            <button type="button" className="primary-button" disabled={busyId !== null || actual.borrador.tipo === 'COTIZACION'} onClick={() => void retomar(actual.borrador)}><ShoppingCart aria-hidden /> Retomar borrador</button>
          </>}>
          {actual ? <>
            <div className="seller-preview-identity"><h3>{actual.titulo}</h3><p>{tipoLabel[actual.borrador.tipo]}</p></div>
            <dl className="seller-preview-meta">
              {actual.cliente && <div><dt>Cliente</dt><dd>{actual.cliente}</dd></div>}
              <div><dt>Guardado</dt><dd>{fecha(actual.borrador.actualizadoEn)}</dd></div>
              <div><dt>{actual.vencido ? 'Venció' : 'Vence'}</dt><dd>{fecha(actual.borrador.expiraEn)}</dd></div>
            </dl>
            {actual.lineas.length > 0 && <section><h4>Productos · {actual.lineas.length}</h4>
              <ul className="seller-preview-line-list">{actual.lineas.map((linea, index) => <li key={`${linea.id}:${index}`}>
                <span><strong>{linea.nombre}</strong><small>{linea.cantidad} {linea.presentacionNombre ?? linea.unidadMedida ?? 'uds.'}{linea.sku && ` · ${linea.sku}`}</small></span>
                {actual.totalCents !== null && <strong>{formatMoney(money(ventaLineTotalCents(linea)))}</strong>}
              </li>)}</ul>
            </section>}
            {actual.totalCents !== null && <div className="seller-preview-total"><span>Total del borrador</span><strong>{formatMoney(money(actual.totalCents))}</strong></div>}
          </> : <p>Selecciona un borrador para ver su contenido.</p>}
        </SellerTrayPreview>
      </div>
      {modalCambios}
    </FeatureShell>
  )
}
