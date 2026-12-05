import { expect, test, type Route } from '@playwright/test'
import { PGlite } from '@electric-sql/pglite'
import { ErrorSync, idDeGranja, revisarCodigo, revisarCuerpo, sincronizar, type Consulta } from '../api/sync'
import { cicloEnCurso } from './ayuda'

// El teléfono y la PC contra el servidor de la granja de verdad, con su
// Postgres en memoria en vez del de Neon.
async function servidorDeLaGranja() {
  const pg = await PGlite.create()
  const q: Consulta = async (texto, params) => (await pg.query<Record<string, unknown>>(texto, params)).rows
  return async (route: Route) => {
    const req = route.request()
    try {
      const codigo = revisarCodigo(req.headers()['authorization'])
      const { desde, cambios } = revisarCuerpo(req.postDataJSON())
      await route.fulfill({ json: await sincronizar(q, await idDeGranja(codigo), desde, cambios) })
    } catch (e) {
      if (!(e instanceof ErrorSync)) throw e
      await route.fulfill({ status: e.estado, json: { error: e.codigo } })
    }
  }
}

test('el teléfono crea el código, la PC abre el enlace y las dos ven lo mismo', async ({ page, browser }) => {
  const servidor = await servidorDeLaGranja()
  await page.route('**/api/sync', servidor)
  const id = await cicloEnCurso(page, { nombre: 'Galpón del teléfono', dias: 8 })

  await page.goto('/ajustes')
  await page.getByRole('button', { name: 'Crear el código de la granja' }).click()
  const hoja = page.getByRole('dialog', { name: 'El código de la granja' })
  await expect(hoja.getByRole('img', { name: 'Código QR de la granja' })).toBeVisible()
  const codigo = (await hoja.getByText(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){5}$/).textContent())!.replace(/-/g, '')
  // Sube lo que había.
  await expect(hoja.getByText(/por subir/)).toBeHidden()
  await hoja.getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Al día' })).toBeVisible()

  // La PC abre el enlace que le mandaron.
  const pc = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    baseURL: test.info().project.use.baseURL,
    locale: 'es-DO',
    timezoneId: 'America/Santo_Domingo',
  })
  const enPc = await pc.newPage()
  await enPc.route('**/api/sync', servidor)
  await enPc.goto(`/#granja=${codigo}`)
  const conectar = enPc.getByRole('dialog', { name: 'Conectar con la granja' })
  await conectar.getByRole('button', { name: 'Conectar' }).click()
  await expect(enPc.getByText('Ya tienes aquí los datos de la granja.')).toBeVisible()
  await expect(enPc.getByText('Galpón del teléfono').first()).toBeVisible()
  // El código no queda en la dirección.
  expect(new URL(enPc.url()).hash).toBe('')

  // La PC anota un gasto, y el teléfono lo ve.
  await enPc.evaluate(async (loteId) => {
    const { db } = await import('/src/db/schema.ts')
    await db.gastos.add({
      loteId,
      categoria: 'medicina',
      monto: 1350,
      fecha: new Date().toISOString().slice(0, 10),
      descripcion: 'Vitaminas anotadas en la PC',
      creado: Date.now(),
    })
  }, id)
  await expect.poll(() => enPc.evaluate(async () => (await import('/src/db/schema.ts')).db.cambios.count())).toBe(0)

  await page.getByRole('button', { name: 'Sincronizar', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Al día' })).toBeVisible()
  await page.goto(`/lotes/${id}/ficha/gastos`)
  await expect(page.getByText('Vitaminas anotadas en la PC')).toBeVisible()
  await pc.close()
})

test('un código que no es de ninguna granja lo dice y no toca nada', async ({ page }) => {
  await page.route('**/api/sync', await servidorDeLaGranja())
  await cicloEnCurso(page, { nombre: 'Lo de este teléfono', dias: 3 })
  await page.goto('/ajustes')
  await page.getByRole('button', { name: 'Tengo un código' }).click()
  const hoja = page.getByRole('dialog', { name: 'Conectar con la granja' })
  await expect(hoja.getByRole('button', { name: 'Conectar' })).toBeDisabled()
  await hoja.getByRole('textbox', { name: 'Código de la granja' }).fill('zzzz zzzz zzzz zzzz zzzz zzzz')
  await hoja.getByRole('button', { name: 'Conectar' }).click()
  await expect(hoja.getByRole('alert')).toContainText('No hay ninguna granja con ese código')
  await hoja.getByRole('button', { name: 'Cerrar' }).click()
  await page.goto('/')
  await expect(page.getByText('Lo de este teléfono').first()).toBeVisible()
})
