import { expect, test, type Page } from '@playwright/test'

// Datos sintéticos e HTTP interceptado: jamás genera movimientos en las bases reales.
const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const openedAt = '2026-10-02T12:00:00Z'
const turno = { id: 900, caja_id: 1, caja: { nombre: 'Caja Tienda' }, estado: 'ABIERTA', monto_apertura: 500, cajero_id: userId, abierta_por: 'Cajero de prueba', abierta_en: openedAt, cerrada_en: null, diferencia_relevo: null }
const summary = { apertura: 500, ventas: { EFECTIVO: 120, QR: 80 }, ventas_retail: { EFECTIVO: 120 }, ventas_vtd: { QR: 80 }, cantidad_vtd_cobradas: 1, vtd_por_cobrar: { cantidad: 0, total: 0 }, anticipos: { EFECTIVO: 350 }, anulaciones: {}, gastos: { aprobado: 25 }, remesas: 0, inyecciones: 0, cantidad_ventas: 1, pagos_pendientes_verificacion: 0, pagos_rechazados: [], diferencia_relevo: null, esperado_efectivo: 945 }
const movements = [
  { id: 903, tipo: 'EGRESO', subtipo: 'GASTO', metodo: 'EFECTIVO', monto: 25, nota: 'Flete', creado_en: openedAt, cliente: null, pedido: null, venta: null, caja_gasto: { motivo: 'Flete a Carlos por entrega PED-PRUEBA-001', estado: 'APROBADO', comprobante_path: null } },
  { id: 902, tipo: 'ANTICIPO', subtipo: null, metodo: 'EFECTIVO', monto: 350, nota: 'Anticipo sin imputar', creado_en: openedAt, cliente: { nombre: 'Cliente con un nombre muy largo para comprobar el ajuste de texto en móvil' }, pedido: null, venta: null, caja_gasto: null },
  { id: 901, venta_id: 1, tipo: 'VENTA', subtipo: null, metodo: 'EFECTIVO', monto: 120, nota: '', creado_en: openedAt, cliente: null, pedido: null, venta: { numero: 'VTA-PRUEBA-001' }, caja_gasto: null },
]

async function fixture(page: Page, role = 'gerente', initialOpen = true, authenticate = true, lostPaymentResponse = false, lostExpenseResponse = false, creditor = false) {
  let open = initialOpen
  const writes: { name: string; body: Record<string, unknown> }[] = []
  if (authenticate) await page.addInitScript(({ id, role }) => {
    const encode = (v: object) => btoa(JSON.stringify(v)).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_')
    const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, exp: 4102444800, role: 'authenticated' })}.test`
    localStorage.setItem('sb-zxoxougwgstrarwymlvd-auth-token', JSON.stringify({ access_token: token, refresh_token: 'test-refresh', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: { id, email: 'prueba@example.test', app_metadata: { provider: 'email' }, user_metadata: { role } } }))
  }, { id: userId, role })
  await page.routeWebSocket('**/*.supabase.co/**', (ws) => ws.close())
  await page.route('https://*.supabase.co/**', async (route) => {
    const url = new URL(route.request().url())
    const name = url.pathname.split('/').pop()!
    const rpc = url.pathname.includes('/rpc/')
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : {}
    let data: unknown = []
    if (name === 'perfil') data = [{ id: userId, nombre: 'Usuario de prueba local', email: 'prueba@example.test', rol: role, activo: true }]
    if (name === 'sesion_caja') data = open ? [turno] : []
    if (name === 'movimiento_caja') data = url.searchParams.get('select') === 'venta_id' ? [{ venta_id: 1 }] : movements.map(m => creditor && m.venta ? { ...m, venta: { ...m.venta, cliente_acreedor: true, cliente: { nombre: 'Cliente acreedor de prueba' } } } : m)
    if (name === 'saldo_cliente_uso') data = creditor ? url.searchParams.get('select') === 'venta_id' ? [{ venta_id: 2 }] : [{ id: 904, monto: 100, creado_en: openedAt, anulado_en: null, motivo_anulacion: null, venta: { numero: 'VTA-SALDO-002' }, pedido: null, cliente: { nombre: 'Cliente acreedor de prueba' } }] : []
    if (name === 'venta') data = creditor ? [{ id: 1, numero: 'VTA-PRUEBA-001', total: 120, cliente_acreedor: true, saldo_favor_aplicado: 0, creado_en: openedAt }, { id: 2, numero: 'VTA-SALDO-002', total: 100, cliente_acreedor: true, saldo_favor_aplicado: 100, creado_en: openedAt }] : [{ id: 1, numero: 'VTA-PRUEBA-001', total: 120, creado_en: openedAt }]
    if (name === 'venta_pago') data = [{ venta_id: 1, metodo: 'EFECTIVO', monto: 120, estado_verificacion: 'VERIFICADO' }]
    if (name === 'cliente') data = [{ id: 83, nombre: creditor ? 'Cliente acreedor de prueba' : 'Cliente de prueba', tipo_precio: 'mayorista', documento: '123456', activo: true }]
    if (name === 'resumen_turno') data = { ...summary, ...(creditor ? { saldo_favor_aplicado: 100, ventas_total: 220, ventas_acreedores: 2 } : {}), esperado_efectivo: role === 'cajero' ? null : summary.esperado_efectivo }
    if (name === 'estado_banco_qr') data = { ultimo_latido: openedAt, minutos_desde: 0, en_linea: true }
    if (name === 'consultar_hermes_pos') data = body.p_operacion === 'saldo' ? creditor ? { saldo_confirmado: -100, saldo_provisional: -100, situacion: 'ACREEDOR' } : { saldo_confirmado: 350, saldo_provisional: 350, situacion: 'DEUDOR' } : []
    if (name === 'consultar_saldo_disponible') data = creditor ? { sinCuenta: false, saldoConfirmado: -100, disponible: 100, enRevision: 0, pedidoPendiente: 0, aplicadoPedido: 0, esAcreedor: true } : { sinCuenta: true, disponible: 0 }
    if (rpc && ['abrir_turno', 'registrar_movimiento_turno', 'registrar_cobro_cation'].includes(name)) {
      writes.push({ name, body })
      if (name === 'abrir_turno') { open = true; data = { sesion_id: 900 } }
      if (name === 'registrar_movimiento_turno') data = { movimiento_id: 904, gasto_id: 1 }
      if (name === 'registrar_cobro_cation') data = { movementId: 905, pagoId: 906, saldoProvisional: 0 }
      if (name === 'registrar_cobro_cation' && lostPaymentResponse && writes.filter((w) => w.name === name).length === 1) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: 'Respuesta perdida de prueba' }) })
        return
      }
      if (name === 'registrar_movimiento_turno' && lostExpenseResponse && writes.filter((w) => w.name === name).length === 1) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: 'Respuesta perdida del gasto' }) })
        return
      }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data), headers: { 'content-range': '0-0/1' } })
  })
  return writes
}

test('el carrito destaca al acreedor y retira el aviso al cambiar a mostrador', async ({ page }) => {
  await fixture(page, 'cajero', true, true, false, false, true)
  await page.goto('http://127.0.0.1:5180')
  await page.locator('.customer-select').click()
  await page.getByPlaceholder('Buscar por nombre o NIT…').fill('Cliente acreedor')
  await page.getByRole('button', { name: /Cliente acreedor de prueba · 123456|Cliente acreedor de prueba 123456/ }).click()
  await expect(page.locator('.cart-acreedor .credit-cart-notice')).toContainText('Cliente con saldo a favor')
  await expect(page.locator('.credit-cart-notice')).toContainText('100,00')
  await page.screenshot({ path: '.ui-review.local/seller-carrito-acreedor.png', fullPage: true })
  await page.locator('.customer-select').click()
  await page.getByRole('button', { name: 'Cliente de mostrador', exact: true }).click()
  await expect(page.locator('.cart-acreedor')).toHaveCount(0)
  await expect(page.locator('.credit-cart-notice')).toHaveCount(0)
})

test('caja móvil resalta el saldo y muestra su ticket sin sumar efectivo al arqueo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fixture(page, 'gerente', true, true, false, false, true)
  await page.goto('/')
  await expect(page.locator('.credit-turno-summary')).toContainText('100,00')
  await expect(page.locator('.cash-ledger-row.cash-acreedor-row')).toHaveCount(2)
  await page.getByRole('group', { name: 'Filtrar movimientos' }).getByRole('button', { name: /^Saldo a favor/ }).click()
  await expect(page.locator('.cash-ledger-row')).toHaveCount(1)
  await expect(page.locator('.cash-ledger-row')).toContainText('sin ingreso nuevo de dinero')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: '.ui-review.local/caja-acreedor-mobile.png', fullPage: true })
  await page.getByRole('button', { name: 'Mi caja', exact: true }).click()
  const filaSaldo = page.locator('.cash-ledger-row').filter({ hasText: 'VTA-SALDO-002' }).filter({ hasText: 'Saldo a favor' }).first()
  await expect(filaSaldo).toContainText('Saldo a favor')
  await expect(filaSaldo).toContainText('Cliente con saldo a favor')
})

test('gerente ve ventas, anticipos y gastos del mismo turno en escritorio', async ({ page }) => {
  await fixture(page)
  await page.goto('/')
  const anticipos = page.locator('.resumen-tile').filter({ has: page.getByRole('heading', { name: /Pagos y anticipos/ }) })
  await expect(anticipos).toBeVisible()
  await expect(page.getByText('Flete a Carlos por entrega PED-PRUEBA-001')).toBeVisible()
  await expect(page.getByText('Anticipo sin imputar')).toBeVisible()
  await expect(anticipos).toContainText('Efectivo 350')
  await page.screenshot({ path: '.ui-review.local/caja-desktop.png', fullPage: true })
  const filtros = page.getByRole('group', { name: 'Filtrar movimientos' })
  await filtros.getByRole('button', { name: /^Cobros/ }).click()
  await expect(page.getByText('Anticipo sin imputar')).toBeVisible()
  await expect(page.getByText('Flete a Carlos por entrega PED-PRUEBA-001')).toHaveCount(0)
  await expect(filtros.getByRole('button', { name: /^Remesas/ })).toHaveCount(0)
  await filtros.getByRole('button', { name: /^Todo/ }).click()
  await expect(page.getByText('Flete a Carlos por entrega PED-PRUEBA-001')).toBeVisible()
})

test('móvil permite inspeccionar el turno sin desbordar ni ocultar el detalle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fixture(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Actividad del turno' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true)
  await page.screenshot({ path: '.ui-review.local/caja-mobile.png', fullPage: true })
  await page.getByRole('button', { name: 'Turnos', exact: true }).click()
  await page.getByRole('button', { name: /Caja Tienda · #900/ }).click()
  await expect(page.getByText('Anticipo sin imputar')).toBeVisible()
  await page.setViewportSize({ width: 360, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('heading', { name: 'Actividad del turno' }).scrollIntoViewIfNeeded()
  const navigation = await page.getByRole('navigation', { name: 'Vistas de caja' }).boundingBox()
  expect(navigation!.y).toBeGreaterThanOrEqual(76)
  expect(navigation!.y + navigation!.height).toBeLessThan(200)
  await page.getByRole('button', { name: 'En vivo', exact: true }).click()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expect(page.getByText('Turno #900', { exact: true })).toBeVisible()
})

test('apertura del cajero conserva el conteo ciego y registra denominaciones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const writes = await fixture(page, 'cajero', false)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Cuenta el efectivo recibido' })).toBeVisible()
  const hundreds = page.getByLabel('Cantidad de billetes/monedas de 100', { exact: true })
  await hundreds.fill('2'); await hundreds.press('Tab')
  await page.screenshot({ path: '.ui-review.local/caja-apertura-mobile.png', fullPage: true })
  const halfCoins = page.getByLabel('Cantidad de billetes/monedas de 0.5', { exact: true })
  await halfCoins.fill('4'); await halfCoins.press('Tab')
  await expect(page.locator('.cash-opening-count > footer').getByText('Bs 202,00', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Abrir mi turno' }).click()
  await expect(page.getByRole('heading', { name: 'Actividad del turno' })).toBeVisible()
  expect(writes.filter((w) => w.name === 'abrir_turno')).toHaveLength(1)
  expect(writes.find((w) => w.name === 'abrir_turno')?.body).toMatchObject({ p_caja_id: 1, p_denominaciones: { '100': 2, '0.5': 4 } })
  await expect(page.getByText('Efectivo esperado', { exact: true })).toHaveCount(0)
})

test('un gasto exige detalle y conserva monto, motivo e idempotencia', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => { Object.defineProperty(crypto, 'randomUUID', { value: undefined }) })
  const writes = await fixture(page, 'gerente', true, true, false, true)
  await page.goto('/')
  await page.getByRole('button', { name: 'Mi caja', exact: true }).click()
  await page.getByRole('button', { name: 'Registrar gasto', exact: true }).click()
  await page.getByLabel('Monto (Bs)', { exact: true }).fill('25')
  await page.getByLabel('Monto (Bs)', { exact: true }).press('Tab')
  await page.getByLabel('Detalle del gasto').fill('Taxi')
  await expect(page.getByRole('button', { name: 'Confirmar', exact: true })).toBeDisabled()
  await page.getByLabel('Detalle del gasto').fill('Flete a Carlos por entrega PED-PRUEBA-001')
  await page.screenshot({ path: '.ui-review.local/caja-gasto-mobile.png' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Respuesta perdida del gasto')
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Registrar gasto', exact: true })).toHaveCount(0)
  const movement = writes.find((w) => w.name === 'registrar_movimiento_turno')
  expect(movement?.body).toMatchObject({ p_sesion_id: 900, p_subtipo: 'GASTO', p_monto: 25, p_motivo: 'Flete a Carlos por entrega PED-PRUEBA-001' })
  expect(String(movement?.body.p_idempotencia)).toHaveLength(36)
  const attempts = writes.filter((w) => w.name === 'registrar_movimiento_turno')
  expect(attempts).toHaveLength(2)
  expect(attempts[1].body.p_idempotencia).toBe(attempts[0].body.p_idempotencia)
})

test('login móvil mantiene controles legibles y requiere sesión', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fixture(page, 'gerente', false, false)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tu caja, donde estés.' })).toBeVisible()
  expect(await page.getByLabel('Correo de Seller').evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px')
  await page.screenshot({ path: '.ui-review.local/caja-login-mobile.png', fullPage: true })
})

test('Seller comparte el desglose y permite volver del diálogo al botón de gasto', async ({ page }) => {
  await fixture(page)
  await page.goto('http://127.0.0.1:5180')
  await page.getByRole('button', { name: 'Caja', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Pagos y anticipos de clientes' })).toBeVisible()
  await page.screenshot({ path: '.ui-review.local/seller-caja-desktop.png', fullPage: true })
  const expense = page.getByRole('button', { name: 'Registrar gasto', exact: true })
  await expense.click()
  await expect(page.getByRole('dialog', { name: 'Registrar gasto' })).toBeVisible()
  await page.getByLabel('Detalle del gasto').focus()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Registrar gasto' })).toHaveCount(0)
  await expect(expense).toBeFocused()
})

test('cajero registra pago en la cartera actual y reintenta sin cambiar su clave', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(crypto, 'randomUUID', { value: undefined }) })
  const writes = await fixture(page, 'cajero', true, true, true)
  await page.goto('http://127.0.0.1:5180')
  await page.getByRole('button', { name: 'Registrar pago', exact: true }).click()
  await page.getByLabel('Buscar cliente para registrar pago').fill('Cliente')
  await page.getByRole('button', { name: /Cliente de prueba/ }).click()
  await page.getByLabel('Monto (Bs)', { exact: true }).fill('25')
  await page.getByLabel('Monto (Bs)', { exact: true }).press('Tab')
  await page.getByLabel(/Dejar como anticipo/).check()
  await page.getByRole('combobox', { name: 'Método de pago', exact: true }).selectOption('cash')
  await page.getByRole('button', { name: 'Confirmar pago', exact: true }).click()
  await expect(page.getByText('Respuesta perdida de prueba')).toBeVisible()
  await page.getByRole('button', { name: 'Comprobar el mismo pago', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Pago registrado', exact: true })).toBeVisible()
  const attempts = writes.filter((w) => w.name === 'registrar_cobro_cation')
  expect(attempts).toHaveLength(2)
  expect(attempts[0].body).toMatchObject({ p_cliente_id: 83, p_sesion_id: 900, p_monto: 25, p_no_imputar: true })
  expect(attempts[1].body.p_idempotencia).toBe(attempts[0].body.p_idempotencia)
})


for (const prefix of ['VTA', 'VTD']) {
  test(`productos de ${prefix}: detalle guardado visible en actividad, tickets e histórico móvil`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await fixture(page)
    const numero = `${prefix}-PRUEBA-001`
    await page.route('**/rest/v1/movimiento_caja?**', route => {
      const url = new URL(route.request().url())
      return route.fulfill({ json: url.searchParams.get('select') === 'venta_id' ? [{ venta_id: 1 }] : movements.map(m => m.venta ? { ...m, venta: { numero } } : m) })
    })
    await page.route('**/rest/v1/venta?**', route => {
      const url = new URL(route.request().url())
      const venta = { id: 1, numero, estado: 'COMPLETADA', creado_en: openedAt, subtotal: 120, descuento_total: 5, total: 115, cliente: { nombre: 'Cliente prueba' } }
      return route.fulfill({ json: url.searchParams.has('id') && url.searchParams.get('id')?.startsWith('eq.') ? venta : [venta] })
    })
    await page.route('**/rest/v1/venta_linea?**', route => route.fulfill({ json: [
      { id: 1, cantidad: 24, cantidad_presentacion: 2, precio_unitario: 50, producto: { nombre: 'Tornillos para madera', sku_interno: 'TOR-01' }, presentacion: { nombre: 'Caja de 12' } },
      { id: 2, cantidad: 1, cantidad_presentacion: null, precio_unitario: 20, producto: null, descripcion: 'Corte a medida', unidad_medida: 'SERVICIO' },
    ] }))
    await page.goto('/')
    const row = page.locator('.cash-ledger-row').filter({ hasText: numero })
    await row.getByRole('button', { name: /^Acciones de/ }).click()
    await row.getByRole('menuitem', { name: 'Ver productos' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(`Productos · ${numero}`)
    await expect(dialog).toContainText('Tornillos para madera')
    await expect(dialog).toContainText('Caja de 12')
    await expect(dialog).toContainText('2 × Bs 50,00')
    await expect(dialog).toContainText('Corte a medida')
    await expect(dialog).toContainText('115,00')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const bounds = await dialog.boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(360)
    await page.screenshot({ path: `.ui-review.local/caja-productos-${prefix.toLowerCase()}.png` })
    await dialog.getByRole('button', { name: 'Cerrar detalle' }).click()
    await page.getByRole('button', { name: 'Mi caja', exact: true }).click()
    const filaMiCaja = page.locator('.cash-ledger-row').filter({ hasText: numero }).first()
    await filaMiCaja.getByRole('button', { name: /^Acciones de/ }).click()
    await filaMiCaja.getByRole('menuitem', { name: 'Ver productos' }).click()
    await expect(dialog).toContainText('Corte a medida')
    await dialog.getByRole('button', { name: 'Cerrar detalle' }).click()
    await page.getByRole('button', { name: 'Turnos', exact: true }).click()
    await page.getByRole('button', { name: /Caja Tienda · #900/ }).click()
    await row.getByRole('button', { name: /^Acciones de/ }).click()
    await row.getByRole('menuitem', { name: 'Ver productos' }).click()
    await expect(dialog).toContainText('Tornillos para madera')
    await dialog.getByRole('button', { name: 'Cerrar detalle' }).click()
    let fail = true
    await page.route('**/rest/v1/venta_linea?**', route => fail
      ? route.fulfill({ status: 500, json: { message: 'Error de prueba' } })
      : route.fulfill({ json: [] }))
    await row.getByRole('button', { name: /^Acciones de/ }).click()
    await row.getByRole('menuitem', { name: 'Ver productos' }).click()
    await expect(dialog.getByRole('alert')).toContainText('No se pudo cargar')
    fail = false
    await dialog.getByRole('button', { name: 'Reintentar' }).click()
    await expect(dialog).toContainText('Esta venta no tiene líneas de productos disponibles.')
  })
}

test('móvil: las 4 acciones del turno se ven sin desplazar de lado', async ({ page }) => {
  await fixture(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const barra = page.getByRole('toolbar', { name: 'Acciones del turno' })
  await expect(barra).toBeVisible()
  for (const nombre of ['Gasto', 'Remesa', 'Inyección', 'Cerrar turno']) {
    const caja = await barra.getByRole('button', { name: nombre }).boundingBox()
    expect(caja, nombre).not.toBeNull()
    expect(caja!.x).toBeGreaterThanOrEqual(0)
    expect(caja!.x + caja!.width).toBeLessThanOrEqual(390)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
