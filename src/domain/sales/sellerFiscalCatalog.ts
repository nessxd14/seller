// Selección de papelería y libros del clasificador sincronizado del SIN.
// Fuente: siat-service/docs/catalogos, exportación piloto de Cation (commit fff2dcb, 2026-11-20).
export type SectorItemSin = 1 | 8

export interface ClasificacionItemSin {
  codigoDocumentoSector: SectorItemSin
  codigoUnidadMedida: number
  actividadEconomica?: string
  codigoProductoSin?: string
}

export interface ClasificacionItemDraft {
  sector: SectorItemSin
  codigoUnidad?: number
  producto?: string
}

const codigosUnidadSin: Record<string, readonly number[]> = {
  "UNIDAD (BIENES)": [57],
  "PIEZAS": [47],
  "PAR": [43],
  "JUEGO": [21],
  "CONJUNTO": [117],
  "KIT": [25],
  "SET": [130],
  "PACK": [119],
  "PAQUETE": [42],
  "CAJA": [6],
  "CARTONES": [7],
  "BOLSA": [4, 75],
  "BULTO": [66],
  "FARDO": [15],
  "DISPLAY": [65],
  "ESTUCHE": [79],
  "BLISTER": [104],
  "TIRA": [105],
  "BANDEJA": [102],
  "SOBRES": [111],
  "RESMA": [51],
  "HOJA": [20],
  "PLIEGO": [49],
  "CUARTILLA": [127],
  "ROLLO": [70],
  "BOBINAS": [1],
  "DOCENA": [14],
  "GRUESA": [18],
  "CIENTO DE UNIDADES": [11],
  "MILLARES": [38],
  "METRO": [30],
  "METRO CUADRADO": [31],
  "CENTIMETRO LINEAL": [10],
  "CENTIMETRO CUADRADO": [8],
  "MILIMETRO": [35],
  "PULGADAS": [50],
  "GRAMO": [17],
  "KILOGRAMO": [22],
  "LITRO": [28],
  "MILILITRO": [34],
  "FRASCO": [80],
  "BOTELLAS": [5],
  "MINI BOTELLA": [82],
  "BIDÓN": [74],
  "POMO": [96],
  "POTE": [121],
  "BALDE": [2],
  "LATAS": [26],
  "TUBO": [86],
  "SACHET": [83],
  "AEROSOL": [115],
  "UNIDAD (SERVICIOS)": [58],
}

export const sectoresItemSin: Readonly<Record<SectorItemSin, string>> = {
  1: 'Compra y venta',
  8: 'Tasa cero · Libros',
}

export const homologacionesItemSin = [
  { sector: 1, actividadEconomica: "4761300", codigoProductoSin: "1003646", descripcion: "Artículos de papelería · cuadernos, bolígrafos, cartulinas y útiles" },
  { sector: 1, actividadEconomica: "4649610", codigoProductoSin: "1003646", descripcion: "Artículos de papelería · cuadernos, bolígrafos, cartulinas y útiles" },
  { sector: 1, actividadEconomica: "4649610", codigoProductoSin: "1004724", descripcion: "Papel y derivados" },
  { sector: 1, actividadEconomica: "4649610", codigoProductoSin: "1004725", descripcion: "Cartón y materiales de embalaje" },
  { sector: 1, actividadEconomica: "475990", codigoProductoSin: "38911", descripcion: "Bolígrafos, lápices, portaminas y artículos de dibujo" },
  { sector: 1, actividadEconomica: "475990", codigoProductoSin: "389119", descripcion: "Bolígrafos, lápices y artículos de dibujo importados" },
  { sector: 1, actividadEconomica: "475990", codigoProductoSin: "38912", descripcion: "Sellos manuales, componedores y tampones de tinta" },
  { sector: 1, actividadEconomica: "475990", codigoProductoSin: "389129", descripcion: "Sellos manuales, componedores y tampones de tinta importados" },
  { sector: 8, actividadEconomica: "4761100", codigoProductoSin: "1001075", descripcion: "Libros o textos escolares impresos" },
  { sector: 8, actividadEconomica: "4761100", codigoProductoSin: "1001076", descripcion: "Libros de consulta general impresos" },
  { sector: 8, actividadEconomica: "4761100", codigoProductoSin: "1001078", descripcion: "Libros profesionales, técnicos y académicos impresos" },
  { sector: 8, actividadEconomica: "4761100", codigoProductoSin: "1001079", descripcion: "Libros para niños impresos" },
 ] as const

export function unidadesSinPara(nombre: string): readonly number[] {
  return Object.hasOwn(codigosUnidadSin, nombre) ? codigosUnidadSin[nombre] : []
}

export const claveHomologacion = ({ actividadEconomica, codigoProductoSin }: Pick<ClasificacionItemSin, 'actividadEconomica' | 'codigoProductoSin'>) =>
  `${actividadEconomica}:${codigoProductoSin}`

export function borradorItemSin(actual?: ClasificacionItemSin): ClasificacionItemDraft {
  return {
    sector: actual?.codigoDocumentoSector ?? 1,
    codigoUnidad: actual?.codigoUnidadMedida,
    producto: actual?.codigoProductoSin ? claveHomologacion(actual) : undefined,
  }
}

export function resolverItemSin(unidad: string, draft: ClasificacionItemDraft): ClasificacionItemSin | undefined {
  if (draft.sector === 8 && unidad === 'UNIDAD (SERVICIOS)') return undefined
  const unidades = unidadesSinPara(unidad)
  const codigoUnidad = unidades.length === 1 ? unidades[0] : draft.codigoUnidad
  if (codigoUnidad == null || !unidades.includes(codigoUnidad)) return undefined
  const producto = draft.producto && homologacionesItemSin.find((opcion) =>
    opcion.sector === draft.sector && claveHomologacion(opcion) === draft.producto)
  if (draft.producto && !producto) return undefined
  return {
    codigoDocumentoSector: draft.sector,
    codigoUnidadMedida: codigoUnidad,
    ...(producto ? { actividadEconomica: producto.actividadEconomica, codigoProductoSin: producto.codigoProductoSin } : {}),
  }
}
