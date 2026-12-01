import type { ReactNode } from 'react'
import type { TurnoResumen } from '../../application/shared/models'
import { InfoHint } from '../../components/InfoHint'
import { Tooltip } from './ui/Tooltip'
import { metodoVisual, type TipoCajaId } from './ui/iconosCaja'
import { TipoIcono } from './ui/CajaIconos'

const bs = (value: number) => value.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const entero = (value: number) => value.toLocaleString('es-BO', { maximumFractionDigits: 0 })
const suma = (valores: number[]) => valores.reduce((total, v) => total + v, 0)

type Pista = { title: string; text: string }
export interface PistasResumen { vta: Pista; vtd: Pista; anticipos: Pista; gasto: Pista; remesa: Pista; inyeccion: Pista; fueraArqueo: Pista }

/** Porcentaje (0–100) de una parte; 0 si el total es 0. */
export const porcentaje = (parte: number, total: number): number => (total > 0 ? Math.round((parte / total) * 10000) / 100 : 0)

/** Barra fina efectivo vs digital (QR, transferencia y el resto), calculada con los valores por método. */
function BarraMetodos({ metodos }: { metodos: Record<string, number> }) {
  const efectivo = metodos.EFECTIVO ?? 0
  const digital = suma(Object.entries(metodos).filter(([m]) => m !== 'EFECTIVO').map(([, v]) => v))
  const total = efectivo + digital
  if (total <= 0) return <div className="tile-barra vacia" aria-hidden="true" />
  return <div className="tile-barra" aria-hidden="true" data-efectivo={porcentaje(efectivo, total)} data-digital={porcentaje(digital, total)}><span className="efectivo" style={{ width: `${porcentaje(efectivo, total)}%` }} /><span className="digital" style={{ width: `${porcentaje(digital, total)}%` }} /></div>
}

const detalleMetodos = (metodos: Record<string, number>, extra?: string): string => {
  const partes = Object.entries(metodos).filter(([, v]) => v > 0).map(([m, v]) => `${metodoVisual(m).label} ${entero(v)}`)
  if (extra) partes.push(extra)
  return partes.length ? partes.join(' · ') : 'Sin cobros registrados'
}

function Tile({ tipo, etiqueta, pistas, total, children }: { tipo: TipoCajaId; etiqueta: string; pistas: Pista[]; total: ReactNode; children: ReactNode }) {
  return <article className="resumen-tile">
    <div className="resumen-tile-cabecera"><h3 title={etiqueta}>{etiqueta}</h3><Tooltip className="resumen-tile-icono" texto={pistas.map((p) => `${p.title}: ${p.text}`).join(' ')}><TipoIcono tipo={tipo} tamano={30} /></Tooltip></div>
    <strong className="resumen-tile-total">{total}</strong>
    {children}
  </article>
}

/** Cinco fichas del desglose del turno; los totales salen de `resumen_turno`, nada se recalcula por lado cliente salvo sumar por método. */
export function ResumenTiles({ resumen, pistas }: { resumen: TurnoResumen; pistas: PistasResumen }) {
  const aprobados = resumen.gastosPorEstado.aprobado ?? 0
  const pendientes = resumen.gastosPorEstado.pendiente ?? 0
  const saldoUsado = resumen.saldoFavorAplicadoBs ?? 0
  return <>
    <section className="resumen-tiles" aria-label="Desglose del turno">
      <Tile tipo="VENTA" etiqueta="Mostrador (VTA)" pistas={[pistas.vta]} total={`Bs ${bs(suma(Object.values(resumen.ventasRetailPorMetodo)))}`}>
        <BarraMetodos metodos={resumen.ventasRetailPorMetodo} />
        <p>{detalleMetodos(resumen.ventasRetailPorMetodo)}</p>
      </Tile>
      <Tile tipo="VTD" etiqueta="Venta directa (VTD)" pistas={[pistas.vtd]} total={`Bs ${bs(suma(Object.values(resumen.ventasVtdPorMetodo)))}`}>
        <BarraMetodos metodos={resumen.ventasVtdPorMetodo} />
        <p>{detalleMetodos(resumen.ventasVtdPorMetodo, `${resumen.cantidadVtdCobradas} VTD cobradas`)}</p>
      </Tile>
      <Tile tipo="COBRO" etiqueta="Pagos y anticipos" pistas={[pistas.anticipos]} total={`Bs ${bs(suma(Object.values(resumen.anticiposPorMetodo)))}`}>
        <BarraMetodos metodos={resumen.anticiposPorMetodo} />
        <p>{detalleMetodos(resumen.anticiposPorMetodo)}</p>
      </Tile>
      <Tile tipo="GASTO" etiqueta="Gastos" pistas={[pistas.gasto]} total={`Bs ${bs(aprobados + pendientes)}`}>
        <div className="tile-barra vacia" aria-hidden="true" />
        <p>Aprobados {bs(aprobados)} · por revisar {bs(pendientes)}</p>
      </Tile>
      <Tile tipo="REMESA" etiqueta="Remesas / Inyecciones" pistas={[pistas.remesa, pistas.inyeccion]} total={`Bs ${bs(resumen.remesasBs)}`}>
        <div className="tile-barra vacia" aria-hidden="true" />
        <p>Remesas {bs(resumen.remesasBs)} · Inyecciones {bs(resumen.inyeccionesBs)}</p>
      </Tile>
    </section>
    {(saldoUsado > 0 || resumen.cobrosFueraArqueoBs > 0) && <div className="resumen-aparte">
      {saldoUsado > 0 && <div className="credit-turno-summary"><div><strong>Saldo de clientes utilizado</strong><small>Dinero recibido anteriormente; fuera del arqueo de este turno.</small></div><b>Bs {bs(saldoUsado)}</b></div>}
      {resumen.cobrosFueraArqueoBs > 0 && <div className="credit-turno-summary fuera-arqueo"><div><strong>Cobros recibidos por gerencia<InfoHint title={pistas.fueraArqueo.title} text={pistas.fueraArqueo.text} /></strong><small>Fuera del arqueo: no entraron a este cajón.</small></div><b>Bs {bs(resumen.cobrosFueraArqueoBs)}</b></div>}
    </div>}
  </>
}
