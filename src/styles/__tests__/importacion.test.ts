import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..', '..')
const ESTILOS = join(SRC, 'styles')

function fuentes(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return nombre === '__tests__' || nombre === 'node_modules' ? [] : fuentes(ruta)
    return /\.(tsx?|jsx?)$/.test(nombre) && !/\.test\./.test(nombre) ? [ruta] : []
  })
}

/**
 * Una hoja de estilos que nadie importa no se carga nunca: la pantalla queda sin estilo y ningún test de comportamiento lo
 * nota (así se perdió `cash-cambio-metodo.css` en un merge de `main.tsx`). Cada .css de `src/styles/` debe estar importado
 * en `main.tsx` o en algún componente.
 */
describe('hojas de estilo de src/styles', () => {
  const css = readdirSync(ESTILOS).filter((f) => f.endsWith('.css'))
  const texto = fuentes(SRC).map((ruta) => ({ ruta: relative(SRC, ruta), contenido: readFileSync(ruta, 'utf8') }))

  it('hay hojas que revisar', () => { expect(css.length).toBeGreaterThan(5) })

  it.each(css)('%s está importada', (archivo) => {
    const importada = texto.some(({ contenido }) => new RegExp(`import\\s+['"][^'"]*${archivo.replace(/[.]/g, '\\.')}['"]`).test(contenido))
    expect(importada, `${archivo} no se importa en main.tsx ni en ningún componente`).toBe(true)
  })

  it('las hojas de Caja se cargan en main.tsx en este orden', () => {
    const main = readFileSync(join(SRC, 'main.tsx'), 'utf8')
    const orden = ['cash-workspace.css', 'cash-rediseno.css', 'cash-cambio-metodo.css', 'qr-banco.css'].map((f) => main.indexOf(`styles/${f}`))
    expect(orden.every((i) => i >= 0)).toBe(true)
    expect([...orden].sort((a, b) => a - b)).toEqual(orden)
  })
})
