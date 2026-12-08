import { expect, test, type Page } from '@playwright/test'

const modulo = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Módulos de Seller' }).getByRole('button', { name, exact: true })
const titulo = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true })
const filasCarrito = (page: Page) => page.locator('[data-cart-line]')
const agregarPrimerProducto = (page: Page) =>
  page.getByRole('region', { name: 'Catálogo' }).getByRole('button', { name: /^Agregar / }).first().click()

test('navega entre módulos principales', async ({ page }) => {
  await page.goto('/')
  for (const name of ['Cotizaciones', 'Pedidos', 'Clientes', 'Caja']) {
    await modulo(page, name).click()
    await expect(titulo(page, name)).toBeVisible()
  }
})

test('atajos enfocan búsqueda y agregan coincidencia exacta', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('F2')
  const search=page.getByRole('searchbox',{name:'Buscar producto, SKU o código'})
  await expect(search).toBeFocused()
  await search.fill('777100100001')
  await search.press('Enter')
  await expect(filasCarrito(page)).toHaveCount(1)
})

test('crea cotización mock', async ({ page }) => {
  await page.goto('/')
  await modulo(page, 'Cotizaciones').click()
  await page.getByRole('button', { name: 'Nueva cotización' }).click()
  const editor = page.getByRole('dialog', { name: 'Nueva cotización / pedido' })
  await editor.getByRole('button', { name: /Librería San Marcos/ }).click()
  await editor.getByRole('textbox', { name: 'Escanear código' }).fill('777100100001')
  await editor.getByRole('textbox', { name: 'Escanear código' }).press('Enter')
  await editor.getByLabel(/Condición de pago/).selectOption({ index: 1 })
  await editor.getByRole('button', { name: /Guardar/ }).click()
  await expect(page.getByText('Cotización guardada')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '3 cotizaciones' })).toBeVisible()
})

test('venta Retail completa con pago mock', async ({ page }) => {
  await page.goto('/')
  await agregarPrimerProducto(page)
  await page.keyboard.press('F9')
  await page.getByRole('button',{name:'QR',exact:true}).click()
  await page.getByRole('button',{name:'Confirmar cobro'}).click()
  await expect(page.getByRole('heading',{name:'¡Cobro confirmado!'})).toBeVisible()
})

test('suspende y restaura una venta', async ({ page }) => {
  await page.goto('/')
  await agregarPrimerProducto(page)
  await expect(filasCarrito(page)).toHaveCount(1)
  await page.keyboard.press('F8')
  await expect(filasCarrito(page)).toHaveCount(0)
  await modulo(page, 'Suspendidas').click()
  await page.getByRole('button',{name:'Restaurar'}).click()
  await expect(filasCarrito(page)).toHaveCount(1)
})

test('sesión expirada e inactiva quedan bloqueadas', async ({ page }) => {
  await page.goto('/')
  const selector=page.getByLabel('Sesión mock')
  await selector.selectOption('expired')
  await expect(page.getByRole('heading',{name:'Sesión expirada'})).toBeVisible()
  await selector.selectOption('inactive')
  await expect(page.getByRole('heading',{name:'Usuario inactivo'})).toBeVisible()
  await selector.selectOption('no-profile')
  await expect(page.getByRole('heading',{name:'Acceso restringido'})).toBeVisible()
})

test('conflicto ofrece resolución explícita', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button',{name:'Simular conflicto'}).click()
  await expect(page.getByRole('heading',{name:'Cambios encontrados'})).toBeVisible()
  await page.getByRole('button',{name:'Conservar copia local'}).click()
  await expect(page.getByText('Copia local conservada')).toBeVisible()
})

const BLOQUEADO = 'Tu rol no permite abrir este módulo'

test('cajero no puede despachar', async ({ page }) => {
  await page.goto('/')
  await modulo(page, 'Pedidos').click()
  await expect(titulo(page, 'Pedidos')).toBeVisible()
  await page.getByLabel('Sesión mock').selectOption('cajero')
  await expect(page.getByText(BLOQUEADO)).toBeVisible()
  await expect(modulo(page, 'Pedidos')).toHaveCount(0)
})

test('almacén no puede vender', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Sesión mock').selectOption('almacen')
  await expect(page.getByText(BLOQUEADO)).toBeVisible()
  await expect(modulo(page, 'Venta')).toHaveCount(0)
  await modulo(page, 'Pedidos').click()
  await expect(titulo(page, 'Pedidos')).toBeVisible()
})

test('auditor no puede crear cotizaciones', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Sesión mock').selectOption('auditor')
  await modulo(page, 'Cotizaciones').click()
  await expect(titulo(page, 'Cotizaciones')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Vista previa de COT-2026-0042' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nueva cotización' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(Duplicar|Convertir) COT/ })).toHaveCount(0)
})

test('convierte cotización, crea pedido y bloquea edición', async ({ page }) => {
  await page.goto('/')
  await modulo(page, 'Cotizaciones').click()
  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Convertir COT-2026-0042 en pedido' }).click()
  await page.getByRole('button', { name: 'Convertir a pedido' }).click()
  await expect(titulo(page, 'Pedidos')).toBeVisible()
  await modulo(page, 'Cotizaciones').click()
  const converted = page.getByRole('listitem').filter({ hasText: 'COT-2026-0042' })
  await expect(converted.getByText('Convertida')).toBeVisible()
  await expect(converted.getByRole('button', { name: /^Convertir/ })).toHaveCount(0)
  await converted.getByRole('button', { name: /Ver cotización/ }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: /Convertir a pedido|Guardar/ })).toHaveCount(0)
})

test('almacén realiza despacho parcial mock desde dos ubicaciones', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Sesión mock').selectOption('almacen')
  await modulo(page, 'Pedidos').click()
  await page.getByRole('button', { name: 'Resumen rápido del pedido PED-2026-0187' }).click()
  await page.getByRole('button', { name: 'Abrir pedido completo' }).click()
  const detalle = page.getByRole('dialog').last()
  await expect(detalle).toContainText(/Almacén\s*20 uds/)
  await expect(detalle).toContainText(/Tienda\s*10 uds/)
  page.once('dialog',(dialog)=>dialog.accept())
  await page.getByRole('button',{name:'Despacho parcial'}).click()
  await expect(page.locator('.toast').getByText('Despacho parcial simulado')).toBeVisible()
})

// Conteo ciego: el cajero declara lo que cuenta y no ve el esperado ni la diferencia.
test('cierre de caja con conteo ciego', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Sesión mock').selectOption('cajero')
  await modulo(page, 'Caja').click()
  await page.getByRole('button', { name: 'Declarar caja' }).click()
  await page.getByLabel('Cantidad de billetes de Bs 100').fill('5')
  await page.getByRole('button', { name: 'Abrir mi turno' }).click()
  await page.getByRole('button', { name: 'Cerrar turno' }).click()
  const cierre = page.getByRole('dialog')
  await cierre.getByLabel('Cantidad de billetes de Bs 100').fill('4')
  await expect(cierre.getByText(/Sobrante|Faltante|Esperado/)).toHaveCount(0)
  await cierre.getByRole('button', { name: /Continuar|Siguiente/ }).click()
  await cierre.getByRole('button', { name: 'No entrego nada' }).click()
  await cierre.getByRole('button', { name: 'Confirmar cierre' }).click()
  await expect(page.getByText('Cierre guardado en historial local')).toBeVisible()
})

test('pago mixto mock cubre exactamente el total', async ({ page }) => {
  await page.goto('/')
  await agregarPrimerProducto(page)
  await page.keyboard.press('F9')
  await page.getByRole('button',{name:'Pago mixto'}).click()
  await expect(page.locator('.mixed-status.valid')).toContainText('Total distribuido')
  await page.getByRole('button',{name:'Confirmar cobro'}).click()
  await expect(page.getByRole('heading',{name:'¡Cobro confirmado!'})).toBeVisible()
})
