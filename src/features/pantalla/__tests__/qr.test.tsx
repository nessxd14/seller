// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { aceptarEstado, construirEstado, esPantallaEstado, type PantallaCobro, type PantallaEstado } from '../../../domain/pantalla/pantallaCliente'
import { reducirVista, vistaInicial } from '../pantallaVista'

const createSignedUrl = vi.hoisted(() => vi.fn())
vi.mock('../../../infrastructure/supabase/supabaseClient', () => ({ supabase: { storage: { from: () => ({ createSignedUrl }) } } }))
import { Cobro, Gracias } from '../PantallaVistas'

afterEach(() => { cleanup(); createSignedUrl.mockReset() })

const qr = { imagenUrl: 'https://x.test/qr.png?token=1', monto: 92.5, estado: 'esperando' as const, titular: 'Cation SRL' }
const estado = (over: Partial<PantallaEstado> = {}): PantallaEstado => ({
  v: 1, seq: 1, emisorId: 'a', cajaId: 1, ts: '2026-12-01T10:00:00.000Z', fase: 'cobro', lineas: [], ultimaKey: null, ultimoCambio: null, unidades: 0, subtotal: 92.5, descuento: 0, total: 92.5, ...over,
})
const conCobro = (cobro: PantallaCobro, over: Partial<PantallaEstado> = {}) => estado({ cobro, ...over })

describe('contrato: cobro.qr', () => {
  it('construirEstado deja pasar cobro.qr tal cual', () => {
    const e = construirEstado({ cajaId: 1, seq: 1, emisorId: 'a', fase: 'cobro', carrito: [], subtotal: 92.5, total: 92.5, cobro: { metodo: 'qr', qr } })
    expect(e.cobro?.qr).toEqual(qr)
    expect(e.v).toBe(1)
  })

  it('el reducer acepta snapshots con y sin qr (una tablet vieja ignora el campo nuevo)', () => {
    const sin = estado({ cobro: { metodo: 'qr' } })
    const con = estado({ seq: 2, cobro: { metodo: 'qr', qr } })
    expect(esPantallaEstado(sin, 1)).toBe(true)
    expect(esPantallaEstado(con, 1)).toBe(true)
    expect(aceptarEstado(sin, con)).toBe(true)
    const v1 = reducirVista(vistaInicial, { tipo: 'estado', estado: sin })
    const v2 = reducirVista(v1, { tipo: 'estado', estado: con })
    expect(v2.estado?.cobro?.qr?.estado).toBe('esperando')
  })
})

describe('vista de cobro con QR', () => {
  it('esperando: imagen, monto, indicación, estado y titular; sin cuenta regresiva', () => {
    const { container } = render(<Cobro estado={conCobro({ metodo: 'qr', qr })} />)
    expect((screen.getByAltText('QR de la tienda') as HTMLImageElement).src).toContain('qr.png')
    expect(screen.getByText('Escanee con la app de su banco')).toBeTruthy()
    expect(screen.getByText('Bs 92,50')).toBeTruthy()
    expect(screen.getByText('Esperando confirmación del banco…')).toBeTruthy()
    expect(screen.getByText('QR de la tienda · Titular: Cation SRL')).toBeTruthy()
    expect(container.textContent).not.toMatch(/venci|0:\d\d/i)
  })

  it('sin titular se omite esa parte', () => {
    render(<Cobro estado={conCobro({ metodo: 'qr', qr: { ...qr, titular: undefined } })} />)
    expect(screen.getByText('QR de la tienda')).toBeTruthy()
  })

  it('pagado: marco verde, «¡Pago recibido!», banda y hora del banco', () => {
    const { container } = render(<Cobro estado={conCobro({ metodo: 'qr', qr: { ...qr, estado: 'pagado', confirmadoEn: '2026-12-01T18:22:00' } })} />)
    expect(container.querySelector('.pc-qr--pagado')).toBeTruthy()
    expect(screen.getByText('¡Pago recibido!')).toBeTruthy()
    expect(screen.getByText('Pagado con QR · Bs 92,50')).toBeTruthy()
    expect(screen.getByText(/Confirmado por el banco a las 18:22\. No necesita mostrar el comprobante\./)).toBeTruthy()
  })

  it('sin confirmar: el cajero confirmará, en ámbar y sin aspecto de error', () => {
    const { container } = render(<Cobro estado={conCobro({ metodo: 'qr', qr: { ...qr, estado: 'sin_confirmar' } })} />)
    expect(screen.getByText('El cajero confirmará su pago')).toBeTruthy()
    expect(container.querySelector('.pc-qr-estado--ambar')).toBeTruthy()
    expect(container.textContent).not.toMatch(/error|falló/i)
  })

  it('imagen nula o que falla: recuadro blanco, nunca una imagen rota', () => {
    render(<Cobro estado={conCobro({ metodo: 'qr', qr: { ...qr, imagenUrl: null } })} />)
    expect(screen.getByText('QR de la tienda — pídalo al cajero')).toBeTruthy()
    expect(screen.queryByAltText('QR de la tienda')).toBeNull()
    cleanup()
    render(<Cobro estado={conCobro({ metodo: 'qr', qr })} />)
    fireEvent.error(screen.getByAltText('QR de la tienda'))
    expect(screen.getByText('QR de la tienda — pídalo al cajero')).toBeTruthy()
  })

  it('vencido (solo modo API): QR gris y aviso de no escanear', () => {
    render(<Cobro estado={conCobro({ metodo: 'qr', qr: { ...qr, estado: 'vencido' } })} />)
    expect(screen.getByText('Este QR venció — por favor, no lo escanee')).toBeTruthy()
    expect(screen.getByText('El cajero está generando un QR nuevo…')).toBeTruthy()
  })

  it('pago mixto: muestra total y efectivo, y el QR más chico', () => {
    const { container } = render(<Cobro estado={conCobro({ metodo: 'mixto', efectivo: 40, digital: 52.5, qr: { ...qr, monto: 52.5 } })} />)
    expect(container.querySelector('.pc-qr--mixto')).toBeTruthy()
    expect(screen.getByText('Efectivo')).toBeTruthy()
    expect(screen.getByText('Bs 52,50')).toBeTruthy()
  })

  it('sin qr (QR no configurado) conserva el texto de siempre', () => {
    render(<Cobro estado={conCobro({ metodo: 'qr' })} />)
    expect(screen.getByText('Escanee el QR del cajero para pagar')).toBeTruthy()
  })
})

describe('«Gracias» con QR', () => {
  it('pagado: forma de pago y fila verde «Pago confirmado por el banco · hh:mm»', () => {
    render(<Gracias estado={conCobro({ metodo: 'qr', qr: { ...qr, estado: 'pagado', confirmadoEn: '2026-12-01T18:22:00' } }, { fase: 'gracias', ticket: 'VTA-1' })} />)
    expect(screen.getByText('Forma de pago: QR')).toBeTruthy()
    expect(screen.getByText(/Pago confirmado por el banco · 18:22/)).toBeTruthy()
  })
  it('sin confirmar: solo «Forma de pago: QR»', () => {
    render(<Gracias estado={conCobro({ metodo: 'qr', qr: { ...qr, estado: 'sin_confirmar' } }, { fase: 'gracias' })} />)
    expect(screen.getByText('Forma de pago: QR')).toBeTruthy()
    expect(screen.queryByText(/Pago confirmado por el banco/)).toBeNull()
  })
})

describe('la tablet nunca firma URLs', () => {
  it('renderizar las vistas no llama a createSignedUrl', () => {
    render(<Cobro estado={conCobro({ metodo: 'qr', qr })} />)
    render(<Gracias estado={conCobro({ metodo: 'qr', qr: { ...qr, estado: 'pagado' } })} />)
    expect(createSignedUrl).not.toHaveBeenCalled()
  })

  it('ningún archivo de la tablet importa Storage ni el caché de URLs firmadas', () => {
    const carpeta = join(__dirname, '..')
    const fuentes = readdirSync(carpeta).filter((f) => /\.(ts|tsx)$/.test(f)).filter((f) => !['PantallaClienteContext.tsx', 'usePantallaClienteEmisor.ts', 'EmisorPantalla.ts'].includes(f))
    for (const f of fuentes) {
      const texto = readFileSync(join(carpeta, f), 'utf8')
      expect(texto, f).not.toMatch(/createSignedUrl|DocumentosEmpresaStorage|qrCobro'/)
    }
  })
})
