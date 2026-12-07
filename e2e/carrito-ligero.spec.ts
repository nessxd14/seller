import { expect, test } from '@playwright/test'
import { fixture, normalItem } from './checkout.fixture'

test('cantidad, precio manual y presentación conservan sus reglas en la lista ligera', async ({ page }) => {
  const writes = await fixture(page, { products: true })
  await page.route('**/rest/v1/v_presentacion_precio?**', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify([
      { presentacion_id: 44, producto_id: 44, nombre: 'Unidad', es_base: true, activo: true, factor_unidad_base: 1, precio_retail: 150, precio_mayoreo: 150, precio_institucion: 150, precio_corporativo: 150 },
      { presentacion_id: 45, producto_id: 44, nombre: 'Paquete', es_base: false, activo: true, factor_unidad_base: 500, precio_retail: 70000, precio_mayoreo: 65000, precio_institucion: 65000, precio_corporativo: 65000, tiene_precio_propio: true },
      { presentacion_id: 46, producto_id: 44, nombre: 'Caja solo Almacén', es_base: false, activo: true, factor_unidad_base: 1000, vende_tienda: false, vende_almacen: true },
    ]),
  }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Agregar Material de Almacén QA', exact: true }).click()
  const row = page.locator('.seller-sale-line')
  await row.getByRole('button', { name: 'Editar cantidad: 1' }).click()
  await row.getByRole('spinbutton', { name: 'Cantidad', exact: true }).fill('3')
  await row.getByRole('spinbutton', { name: 'Cantidad', exact: true }).press('Enter')
  await expect(row.locator('.line-total')).toContainText('450,00')
  await row.locator('[data-line-action="price"]').click()
  await row.getByLabel('Precio unitario Material de Almacén QA', { exact: true }).fill('20')
  await row.getByLabel('Precio unitario Material de Almacén QA', { exact: true }).press('Enter')
  await expect(row.locator('.cart-manual-price')).toBeVisible()
  await expect(row.locator('.line-price-warning')).toContainText('Precio muy bajo')
  await expect(row.getByRole('combobox')).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Canal comercial' }).selectOption('mayoreo')
  await expect(row.locator('.line-total')).toContainText('60,00')
  await row.getByRole('button', { name: 'Editar Material de Almacén QA', exact: true }).click()
  const editor = page.getByRole('dialog', { name: 'Editar línea' })
  const presentation = editor.getByRole('combobox', { name: 'Presentación', exact: true })
  await expect(presentation.locator('option')).toHaveText(['Unidad', 'Paquete'])
  await presentation.selectOption('45')
  await expect(editor.getByLabel('Precio aplicado', { exact: true })).toHaveValue('65000')
  await editor.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(row.locator('.line-total')).toContainText('60,00')
  await row.getByRole('button', { name: 'Editar Material de Almacén QA', exact: true }).click()
  await presentation.selectOption('45')
  await editor.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
  await expect(row.locator('.line-equivalence')).toContainText('3 Paquete = 1.500 Unidad')
  await expect(row.locator('.line-total')).toContainText('195.000,00')
  await expect(row.locator('.cart-manual-price')).toHaveCount(0)
  await expect(row.locator('.line-price-warning')).toHaveCount(0)
  await row.getByRole('button', { name: 'Editar Material de Almacén QA', exact: true }).click()
  await expect(page.getByLabel('Precio configurado', { exact: true })).toHaveValue('Bs 65000.00')
  expect(writes).toHaveLength(0)
  expect(writes.runtimeErrors).toEqual([])
})

test('Agregar anima la fila de Venta cada vez y respeta el movimiento reducido', async ({ page }) => {
  await fixture(page, { products: true })
  await page.addInitScript(() => {
    const animate = Element.prototype.animate
    Element.prototype.animate = function (...args) {
      if (this.classList.contains('seller-sale-line')) {
        const root = document.documentElement
        root.dataset.lineAnimations = String(Number(root.dataset.lineAnimations ?? 0) + 1)
      }
      return animate.apply(this, args)
    }
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const add = page.getByRole('button', { name: 'Agregar Material de Almacén QA', exact: true })
  await add.click()
  const row = page.locator('.seller-sale-line')
  await expect(row).toHaveCount(1)
  await expect(row).not.toHaveClass(/\bcart-item-light\b/)
  await expect(page.locator('html')).toHaveAttribute('data-line-animations', '1')
  await add.click()
  await expect(row.getByRole('button', { name: 'Editar cantidad: 2' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-line-animations', '2')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await add.click()
  await expect(row.getByRole('button', { name: 'Editar cantidad: 3' })).toBeVisible()
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))
  await expect(page.locator('html')).toHaveAttribute('data-line-animations', '2')
})

test('el catálogo conserva una foto cuadrada y diferencia las cuatro disponibilidades', async ({ page }) => {
  await fixture(page, { products: 4 })
  await page.route('**/rest/v1/rpc/stock_vendible_lote', async (route) => {
    const row = (producto_id: number) => ({ producto_id, vendible: 12, reservado: 0, motivo: null })
    await route.fulfill({ json: { stock: [], overrides: [], vendible_tienda: [row(44), row(46)], vendible_almacen: [row(44), row(45)] } })
  })
  await page.goto('/')
  const cards = page.locator('.product-card')
  await expect(cards).toHaveCount(4)
  const states = ['ambos', 'almacen', 'tienda', 'agotado']
  for (const state of states) await expect(page.locator(`.product-card[data-estado="${state}"]`)).toHaveCount(1)
  const geometry = await cards.evaluateAll((elements) => elements.map((card) => {
    const visual = card.querySelector('.product-visual')!
    const { width, height } = visual.getBoundingClientRect()
    return { width, height, background: getComputedStyle(visual).backgroundImage }
  }))
  expect(new Set(geometry.map((item) => item.background)).size).toBe(4)
  for (const item of geometry) expect(item.height).toBeCloseTo(item.width, 0)
  await page.getByRole('button', { name: 'Agregar Material de Almacén QA', exact: true }).click()
  const first = page.locator('.product-card[data-estado="ambos"] .product-visual')
  await expect(first.getByText('En carrito × 1')).toBeVisible()
})

test('un ítem personalizado conserva el sector, la unidad SIN y su homologación al retomar la venta', async ({ page }) => {
  await fixture(page)
  await page.goto('/')
  await page.keyboard.press('F10')
  const dialog = page.getByRole('dialog', { name: 'Agregar ítem personalizado' })
  await dialog.getByLabel('Descripción', { exact: true }).fill('Libro escolar QA')
  await dialog.getByLabel('Precio unitario (Bs)', { exact: true }).fill('50')
  await dialog.getByRole('button', { name: /^Unidad de medida:/ }).click()
  await dialog.getByRole('button', { name: 'BOLSA', exact: true }).click()
  const submit = dialog.getByRole('button', { name: 'Agregar al carrito', exact: true })
  await expect(submit).toBeDisabled()
  await expect(dialog.getByRole('combobox', { name: 'Código SIN de unidad' }).locator('option')).toHaveText(['Elige el código de BOLSA', '4 · BOLSA', '75 · BOLSA'])
  await dialog.getByRole('combobox', { name: 'Código SIN de unidad' }).selectOption('75')
  await expect(submit).toBeEnabled()

  await dialog.getByRole('button', { name: /^Unidad de medida:/ }).click()
  await dialog.getByRole('button', { name: 'UNIDAD (BIENES)', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Sector fiscal' }).selectOption('8')
  await expect(dialog.locator('.seller-fiscal-unit')).toContainText('57')
  await dialog.locator('.seller-homologation summary').click()
  await dialog.getByRole('searchbox', { name: 'Buscar código o producto SIN' }).fill('1001075')
  await dialog.getByRole('button', { name: /1001075.*Libros o textos escolares/ }).click()
  await submit.click()

  await page.keyboard.press('F8')
  await page.getByRole('button', { name: 'Restaurar venta suspendida', exact: true }).click()
  await page.getByRole('button', { name: 'Editar Libro escolar QA', exact: true }).click()
  const editor = page.getByRole('dialog', { name: 'Editar línea' })
  await expect(editor.getByRole('combobox', { name: 'Sector fiscal' })).toHaveValue('8')
  await expect(editor.locator('.seller-fiscal-unit')).toContainText('57')
  await expect(editor.locator('.seller-homologation summary')).toContainText('1001075')
})

test.describe('Venta en celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('el catálogo conserva la miniatura al lado del producto y deja abrir el carrito', async ({ page }) => {
    await fixture(page, { products: true })
    await page.goto('/')
    await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('button', { name: 'Venta', exact: true }).tap()
    const card = page.locator('.product-card').filter({ hasText: 'Material de Almacén QA' })
    await card.getByRole('button', { name: 'Agregar Material de Almacén QA', exact: true }).tap()
    const geometry = await card.evaluate((el) => {
      const image = el.querySelector('.product-visual')!.getBoundingClientRect()
      const info = el.querySelector('.product-info')!.getBoundingClientRect()
      return { imageRight: image.right, imageTop: image.top, infoLeft: info.left, infoTop: info.top }
    })
    expect(geometry.imageRight).toBeLessThanOrEqual(geometry.infoLeft)
    expect(Math.abs(geometry.imageTop - geometry.infoTop)).toBeLessThan(20)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await page.getByRole('button', { name: /Ver carrito/ }).tap()
    const row = page.locator('.seller-sale-line')
    await expect(row).toContainText('Material de Almacén QA')
    await row.getByRole('button', { name: 'Editar Material de Almacén QA', exact: true }).tap()
    await expect(page.getByRole('heading', { name: 'Editar línea' })).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar', exact: true }).tap()
    await expect(page.locator('.cart-toolbar').getByText('+ Agregar', { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Agregar ítem personalizado', exact: true }).tap()
    await expect(page.getByRole('heading', { name: 'Agregar ítem personalizado' })).toBeVisible()
  })
})

test('F3, F4, F9 y F8 siguen disponibles con las acciones secundarias plegadas', async ({ page }) => {
  const writes = await fixture(page)
  await page.goto('/')
  await normalItem(page)
  await page.keyboard.press('F3')
  await expect(page.getByRole('heading', { name: 'Editar línea', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))
  await page.keyboard.press('F4')
  await expect(page.getByLabel('Precio unitario Servicio de mostrador', { exact: true })).toBeFocused()
  await page.getByLabel('Precio unitario Servicio de mostrador', { exact: true }).fill('25')
  await page.getByLabel('Precio unitario Servicio de mostrador', { exact: true }).press('Enter')
  await page.keyboard.press('F9')
  await expect(page.getByRole('heading', { name: 'Registrar cobro', exact: true })).toBeVisible()
  await expect(page.locator('.payment-total')).toContainText('25,00')
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('F8')
  await expect(page.getByRole('heading', { name: 'Tu carrito está vacío' })).toBeVisible()
  expect(writes).toHaveLength(0)
  expect(writes.runtimeErrors).toEqual([])
})

test('descuento y cliente permanecen visibles, y el carrito se adapta al ancho disponible', async ({ page }) => {
  const writes = await fixture(page)
  await page.goto('/')
  await normalItem(page)
  await page.getByRole('button', { name: /\+ Descuento/ }).click()
  await page.getByLabel('Descuento general', { exact: true }).fill('2')
  await page.getByLabel('Descuento general', { exact: true }).press('Tab')
  await page.getByRole('button', { name: 'Ocultar descuento', exact: true }).click()
  await expect(page.getByLabel('Descuento general', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Cliente de mostrador/ })).toBeVisible()
  await expect(page.locator('.grand-total')).toContainText('18,00')
  await page.getByLabel('Descuento general', { exact: true }).fill('0')
  await page.getByLabel('Descuento general', { exact: true }).press('Tab')
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(viewport)
    await page.locator('.cart-panel-light').scrollIntoViewIfNeeded()
    const geometry = await page.locator('.cart-panel-light').evaluate(el => {
      const box = el.getBoundingClientRect()
      return { width: box.width, left: box.left, right: box.right, overflow: el.scrollWidth - el.clientWidth }
    })
    expect(geometry.left).toBeGreaterThanOrEqual(0)
    expect(geometry.right).toBeLessThanOrEqual(viewport.width)
    expect(geometry.overflow).toBeLessThanOrEqual(1)
    await page.getByRole('textbox', { name: 'Buscar productos', exact: true }).focus()
    await page.locator('.cart-panel-light').screenshot({ path: `.ui-review.local/carrito-ligero-${viewport.width}.png` })
  }
  // El shell del POS conserva su tamaño de escritorio; medimos también el componente
  // en un contenedor estrecho sin cambiar el catálogo ni la navegación de la aplicación.
  for (const width of [390, 320]) {
    await page.locator('.cart-panel-light').evaluate((el, w) => { (el as HTMLElement).style.width = `${w}px` }, width)
    expect(await page.locator('.cart-panel-light').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    const row = page.locator('.seller-sale-line')
    expect(await row.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await page.locator('.cart-panel-light').screenshot({ path: `.ui-review.local/carrito-ligero-panel-${width}.png` })
  }
  expect(writes).toHaveLength(0)
  expect(writes.runtimeErrors).toEqual([])
})

const afterFrame = (page: import('@playwright/test').Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))

test('F3 y F4 actúan sobre la línea activa (la última) aunque no esté seleccionada', async ({ page }) => {
  const writes = await fixture(page)
  await page.goto('/')
  await normalItem(page, 'Línea A', '20')
  await normalItem(page, 'Línea B', '30')
  await expect(page.locator('.cart-item-selected')).toHaveCount(0)
  await page.keyboard.press('F4')
  await expect(page.getByLabel('Precio unitario Línea B', { exact: true })).toBeFocused()
  await expect(page.locator('.cart-item-selected .cart-line-name')).toHaveText('Línea B')
  await page.getByLabel('Precio unitario Línea B', { exact: true }).press('Escape')
  await afterFrame(page)
  await page.keyboard.press('F3')
  await expect(page.getByRole('heading', { name: 'Editar línea', exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText('Línea B')
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  expect(writes.runtimeErrors).toEqual([])
})

test('F10 y Alt+K funcionan sin un botón Agregar dentro del carrito', async ({ page }) => {
  const writes = await fixture(page)
  await page.goto('/')
  await expect(page.locator('[data-pos-action="agregar-vtd"]')).toBeEnabled()
  await expect(page.locator('.cart-toolbar').getByText('+ Agregar', { exact: true })).toHaveCount(0)
  await expect(page.locator('.cart-document-actions')).toBeHidden()
  await page.keyboard.press('F10')
  await expect(page.getByRole('heading', { name: 'Agregar ítem personalizado', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Alt+K')
  await expect(page.getByRole('heading', { name: 'Agregar VTD', exact: true })).toBeVisible()
  expect(writes.runtimeErrors).toEqual([])
})

test('quitar una línea se puede deshacer con el botón y con Ctrl+Z; Ctrl+Z también deshace un agregado', async ({ page }) => {
  const writes = await fixture(page, { products: true })
  await page.goto('/')
  const add = page.getByRole('button', { name: 'Agregar Material de Almacén QA', exact: true })
  const rows = page.locator('.seller-sale-line')
  await add.click()
  await expect(rows).toHaveCount(1)
  // Ctrl+Z tras agregar: deshace el agregado.
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(0)
  // Ctrl + clic sobre la acción de la línea → barra → Deshacer.
  await add.click()
  await page.getByRole('button', { name: 'Editar Material de Almacén QA', exact: true }).click({ modifiers: ['Control'] })
  await expect(rows).toHaveCount(0)
  await expect(page.locator('.cart-undo-bar')).toContainText('Quitaste Material de Almacén QA')
  await page.locator('.cart-undo-bar').getByRole('button', { name: /Deshacer/ }).click()
  await expect(rows).toHaveCount(1)
  await expect(page.locator('.cart-undo-bar')).toHaveCount(0)
  // Supr → Ctrl+Z restaura la línea; otro Ctrl+Z deshace el agregado original.
  await page.keyboard.press('Delete')
  await expect(rows).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(rows).toHaveCount(0)
  expect(writes.runtimeErrors).toEqual([])
})

test('el carrito crece al agregar productos y mantiene cada fila completa a 1366×768', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  const writes = await fixture(page, { products: 8 })
  await page.goto('/')
  const add = (name: string) => page.getByRole('button', { name: `Agregar ${name}`, exact: true }).click()
  const geometry = () => page.evaluate(() => {
    const list = document.querySelector('.cart-list')!.getBoundingClientRect()
    const summary = document.querySelector('.cart-summary')!.getBoundingClientRect()
    const rows = [...document.querySelectorAll('.seller-sale-line')].map(row => row.getBoundingClientRect())
    return {
      paddingAfterLastRow: summary.top - rows.at(-1)!.bottom,
      listHeight: list.height,
      rowHeights: rows.map(row => row.height),
      startsAtFirstRow: Math.abs(rows[0].top - list.top) < 1,
      endsAfterLastRow: list.bottom >= rows.at(-1)!.bottom - 1,
    }
  })

  await add('Material de Almacén QA')
  await expect(page.locator('.seller-sale-line')).toHaveCount(1)
  const one = await geometry()
  expect(one.startsAtFirstRow && one.endsAfterLastRow).toBe(true)
  expect(one.paddingAfterLastRow).toBeLessThanOrEqual(12)

  await add('Producto QA 45')
  await expect(page.locator('.seller-sale-line')).toHaveCount(2)
  const two = await geometry()
  expect(two.startsAtFirstRow && two.endsAfterLastRow).toBe(true)
  expect(two.listHeight - one.listHeight).toBeCloseTo(two.rowHeights[1], 0)
  await page.getByRole('button', { name: /\+ Descuento/ }).click()
  await expect(page.getByLabel('Descuento general', { exact: true })).toBeVisible()
  expect((await geometry()).listHeight).toBeCloseTo(two.listHeight, 0)
  await page.getByRole('button', { name: 'Ocultar descuento', exact: true }).click()

  for (let id = 46; id <= 51; id++) await add(`Producto QA ${id}`)
  await expect(page.locator('.seller-sale-line .seller-line-action')).toHaveCount(8)
  const full = await geometry()
  expect(full.startsAtFirstRow && full.endsAfterLastRow).toBe(true)
  expect(full.listHeight).toBeCloseTo(full.rowHeights.reduce((sum, height) => sum + height, 0), 0)
  await page.keyboard.press('ArrowUp')
  const selected = page.locator('.seller-sale-line.cart-item-selected')
  await expect(selected).toContainText('Producto QA 50')
  await expect(selected).toBeInViewport()
  const pay = page.locator('[data-pos-action="pay"]')
  await pay.scrollIntoViewIfNeeded()
  await expect(pay).toBeInViewport()
  await page.keyboard.press('F9')
  await expect(page.getByRole('heading', { name: 'Registrar cobro', exact: true })).toBeVisible()
  expect(writes.runtimeErrors).toEqual([])
})
