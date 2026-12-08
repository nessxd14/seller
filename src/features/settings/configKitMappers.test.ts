import { describe, expect, it } from 'vitest'
import { aplicarCambioEmpresa, toBranchRows, toCompanyValue, toTicketLines, toUserRow } from './configKitMappers'

const empresa = {
  razonSocial: 'Cation SRL', nit: '123', direccion: 'Av. Central', ciudad: 'Trinidad', telefono: '', email: 'a@b.bo',
  pieDocumento: 'Gracias', selloUrl: 'sello.png', firmaUrl: '', firmaNombre: 'R', firmaCargo: 'Gerente',
}

describe('datos de la empresa', () => {
  it('traduce ida y vuelta sin tocar sello ni firma', () => {
    const cambiada = aplicarCambioEmpresa(empresa, { name: 'Otra', footer: 'Hasta pronto' })
    expect(cambiada).toEqual({ ...empresa, razonSocial: 'Otra', pieDocumento: 'Hasta pronto' })
    expect(aplicarCambioEmpresa(empresa, toCompanyValue(empresa))).toEqual(empresa)
  })

  it('el ticket omite los datos vacíos', () => {
    expect(toTicketLines(empresa)).toEqual(['NIT 123', 'Av. Central', 'Trinidad'])
    expect(toTicketLines({ ...empresa, nit: '', direccion: '', ciudad: '' })).toEqual([])
  })
})

describe('listas', () => {
  it('usuario sin correo muestra guion', () => {
    expect(toUserRow({ id: '1', nombre: 'Ana', email: '', rol: 'admin', activo: false }))
      .toEqual({ id: '1', name: 'Ana', email: '—', role: 'admin', active: false })
  })

  it('sucursales y cajas no chocan de clave y solo las cajas tienen estado', () => {
    const filas = toBranchRows([{ id: 1, nombre: 'Tienda', tipo: 'tienda' }], [{ id: 1, nombre: 'Caja Tienda', sucursalId: 1, activa: false }])
    expect(filas.map((f) => f.id)).toEqual(['sucursal-1', 'caja-1'])
    expect(filas[0].status).toBeUndefined()
    expect(filas[1].status?.label).toBe('Inactiva')
  })
})
