import { expect, test, type Page } from '@playwright/test'
import { cicloEnCurso } from './ayuda'

// El modo oscuro: sigue al teléfono, se puede dejar fijo en Ajustes y lo que se
// imprime sale siempre en claro.

const CLARO = 'rgb(247, 245, 239)'
const OSCURO = 'rgb(16, 23, 19)'

const fondo = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
const barras = (page: Page) =>
  page.locator('meta[name="theme-color"]').evaluateAll((metas) => metas.map((m) => (m as HTMLMetaElement).content))
const temaFijo = (page: Page) => page.evaluate(() => document.documentElement.dataset.tema ?? null)

test('en automático sigue al teléfono, de noche y de día', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect.poll(() => fondo(page)).toBe(OSCURO)
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(() => fondo(page)).toBe(CLARO)
})

test('claro u oscuro en Ajustes se queda así aunque el teléfono cambie, y automático lo vuelve a seguir', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/ajustes')
  const pantalla = page.getByRole('group', { name: 'Cómo se ve la pantalla' })
  await expect(pantalla.getByRole('button', { name: 'Automático' })).toHaveAttribute('aria-pressed', 'true')

  await pantalla.getByRole('button', { name: 'Oscuro' }).click()
  await expect.poll(() => fondo(page)).toBe(OSCURO)
  // La barra del navegador va con el fondo, diga lo que diga el teléfono.
  expect(await barras(page)).toEqual(['#101713', '#101713'])

  // Al volver a abrir la app ya sale oscura: el tema se pone antes de pintar.
  await page.reload()
  expect(await temaFijo(page)).toBe('oscuro')
  await expect.poll(() => fondo(page)).toBe(OSCURO)
  await expect(pantalla.getByRole('button', { name: 'Oscuro' })).toHaveAttribute('aria-pressed', 'true')

  await page.emulateMedia({ colorScheme: 'dark' })
  await pantalla.getByRole('button', { name: 'Claro' }).click()
  await expect.poll(() => fondo(page)).toBe(CLARO)
  expect(await barras(page)).toEqual(['#F7F5EF', '#F7F5EF'])

  // Automático: el teléfono está oscuro, así que la app también.
  await pantalla.getByRole('button', { name: 'Automático' }).click()
  await expect.poll(() => fondo(page)).toBe(OSCURO)
  expect(await temaFijo(page)).toBeNull()
  expect(await page.evaluate(() => localStorage.getItem('avicontrol.tema'))).toBeNull()
  expect(await barras(page)).toEqual(['#F7F5EF', '#101713'])
})

test('la hoja para imprimir es blanca aunque la pantalla esté oscura, y lo impreso sale en claro', async ({ page }) => {
  const id = await cicloEnCurso(page, { nombre: 'Pollada de noche', dias: 12 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(`/lotes/${id}/imprimir`)
  await expect(page.getByRole('heading', { name: 'Pollada de noche' })).toBeVisible()
  expect(await fondo(page)).toBe(OSCURO)
  const hoja = page.locator('.impresion')
  expect(await hoja.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)')
  expect(await hoja.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(20, 32, 26)')

  // Al imprimir, el papel es blanco y los colores son los del claro, aunque el
  // teléfono siga oscuro: el oscuro es solo de pantalla.
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' })
  await expect.poll(() => fondo(page)).toBe('rgb(255, 255, 255)')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c-ink').trim())).toBe(
    '20 32 26',
  )
})
