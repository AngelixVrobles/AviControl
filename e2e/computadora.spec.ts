import { devices, expect, test } from '@playwright/test'
import { cicloEnCurso } from './ayuda'

// La app en la computadora: pantalla ancha, ratón y teclado, en vez del
// teléfono de las otras pruebas.
test.use({
  viewport: { width: 1280, height: 800 },
  userAgent: devices['Desktop Chrome'].userAgent,
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
})

test('la barra de al lado y las teclas llevan a todas partes, y R anota el día', async ({ page }) => {
  const id = await cicloEnCurso(page, { nombre: 'Pollada de la PC', dias: 10 })
  await page.goto('/')
  const secciones = page.getByRole('navigation', { name: 'Secciones' })
  await expect(secciones.getByRole('link', { name: 'Tablas' })).toBeVisible()
  // La barra de abajo es del teléfono.
  await expect(page.getByRole('button', { name: 'Registrar día' })).toBeHidden()

  await page.keyboard.press('3')
  await expect(page.getByRole('heading', { name: 'Tablas', exact: true })).toBeVisible()
  await page.keyboard.press('2')
  await expect(page.getByRole('heading', { name: 'Ciclos', exact: true })).toBeVisible()
  // Mientras carga no dice que no hay ciclos: el que hay sale de una vez.
  await expect(page.getByText('Sin ciclos en esta vista')).toBeHidden()
  await expect(page.getByText('Pollada de la PC')).toBeVisible()
  await page.keyboard.press('1')
  await expect(page).toHaveURL(/\/$/)

  await page.keyboard.press('?')
  const teclas = page.getByRole('dialog', { name: 'Teclas de la computadora' })
  await expect(teclas).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(teclas).toBeHidden()

  // Con un solo ciclo en curso, R abre su día sin preguntar.
  await page.keyboard.press('r')
  const dia = page.getByRole('dialog', { name: 'Registro del día' })
  await expect(dia).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/lotes/${id}`))
  // Los números que se escriben en la ventana no cambian de sección.
  const bajas = dia.getByRole('textbox', { name: 'Mortalidad' })
  await bajas.pressSequentially('3')
  await expect(bajas).toHaveValue('3')
  await expect(page).toHaveURL(new RegExp(`/lotes/${id}`))
  // Enter guarda, como en una hoja de cálculo.
  await bajas.press('Enter')
  await expect(dia).toBeHidden()
  const hoy = await page.evaluate(async (loteId) => {
    const { db } = await import('/src/db/schema.ts')
    const { hoyISO } = await import('/src/lib/format.ts')
    return db.registros.where({ loteId, fecha: hoyISO() }).first()
  }, id)
  expect(hoy?.mortalidad).toBe(3)
})

test('las tablas ordenan por columna, suman abajo y un clic corrige el renglón', async ({ page }) => {
  // Cinco días anotados, de 2 bajas cada uno, y cada día más alimento.
  await cicloEnCurso(page, { nombre: 'Pollada de la PC', dias: 6 })
  await page.goto('/tablas')
  await expect(page.getByText('5 días anotados')).toBeVisible()
  const tabla = page.getByRole('table')
  const total = tabla.locator('tfoot tr').getByRole('cell')
  // Fecha, Día, Bajas, Alimento, Peso, Nota.
  await expect(total.nth(2)).toHaveText('10')
  await expect(total.nth(3)).toHaveText('4.3')

  const alimento = tabla.getByRole('columnheader', { name: 'Alimento (qq)' })
  await alimento.getByRole('button').click()
  await expect(alimento).toHaveAttribute('aria-sort', 'ascending')
  await alimento.getByRole('button').click()
  await expect(alimento).toHaveAttribute('aria-sort', 'descending')
  const primera = tabla.locator('tbody tr').first()
  await expect(primera.getByRole('cell').nth(1)).toHaveText('5')

  await primera.click()
  const editar = page.getByRole('dialog', { name: 'Editar registro' })
  await editar.getByRole('textbox', { name: 'Mortalidad' }).fill('7')
  await editar.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(editar).toBeHidden()
  await expect(total.nth(2)).toHaveText('15')

  // Los gastos todavía no tienen nada; G anota uno ahí mismo y Ctrl+Enter lo guarda.
  await page.getByRole('tab', { name: 'Gastos' }).click()
  await expect(page.getByText('Sin gastos')).toBeVisible()
  await page.keyboard.press('g')
  const gasto = page.getByRole('dialog', { name: 'Registrar gasto' })
  await gasto.getByLabel('Categoría').selectOption('medicina')
  await gasto.getByLabel('Monto').fill('2500')
  await gasto.getByLabel('Descripción').fill('Vitaminas')
  await page.keyboard.press('Control+Enter')
  await expect(gasto).toBeHidden()
  await expect(tabla.getByRole('cell', { name: 'Vitaminas' })).toBeVisible()
  await expect(tabla.locator('tfoot')).toContainText('RD$2,500')
})
