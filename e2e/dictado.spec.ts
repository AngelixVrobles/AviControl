import { expect, test, type Page } from '@playwright/test'
import { cicloEnCurso } from './ayuda'

// Dictar el día: lo escrito va a la API de Claude, que aquí se simula, y cada
// número vuelve a su casilla para revisarlo antes de guardar.

const CLAVE = 'sk-ant-api03-prueba-prueba-prueba-prueba'

const respuesta = (o: Record<string, unknown>) => ({
  fecha: '',
  muertos: '',
  causa: '',
  descarte: '',
  alimento: '',
  unidad_alimento: '',
  tipo_alimento: '',
  agua: '',
  unidad_agua: '',
  temperatura: '',
  unidad_temperatura: '',
  humedad: '',
  peso: '',
  unidad_peso: '',
  sin_pesar: false,
  nota: '',
  ...o,
})

/** La API, simulada: devuelve `json` y guarda lo que se le mandó. */
async function simularApi(page: Page, json: (dicho: string) => unknown) {
  const pedidos: string[] = []
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const cuerpo = route.request().postDataJSON() as { model: string; messages: { content: { text?: string }[] }[] }
    const texto = cuerpo.messages[0].content.map((c) => c.text ?? '').join('')
    pedidos.push(texto)
    const dicho = /<dicho>([\s\S]*)<\/dicho>/.exec(texto)?.[1] ?? ''
    return route.fulfill({
      status: 200,
      headers: cors,
      json: {
        id: 'msg_prueba',
        type: 'message',
        role: 'assistant',
        model: cuerpo.model,
        content: [{ type: 'text', text: JSON.stringify(json(dicho)) }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 900, output_tokens: 120 },
      },
    })
  })
  return pedidos
}

async function conClave(page: Page) {
  await page.evaluate((c) => localStorage.setItem('avicontrol.claveApi', c), CLAVE)
}

test('lo dicho llena el registro, y se guarda después de revisarlo', async ({ page }) => {
  const id = await cicloEnCurso(page, { dias: 20 }, { unidadAlimento: 'qq' })
  await conClave(page)
  const pedidos = await simularApi(page, () =>
    respuesta({
      muertos: '3',
      causa: 'calor',
      alimento: '9',
      unidad_alimento: 'quintales',
      agua: '150',
      unidad_agua: 'galones',
      temperatura: '34',
      nota: 'Se dañó un bebedero',
    }),
  )
  await page.goto(`/lotes/${id}?reg=1`)
  const hoja = page.getByRole('dialog', { name: 'Registro del día' })
  await hoja.getByRole('button', { name: /Dictar el día/ }).click()
  await hoja
    .getByLabel('Cómo fue el día')
    .fill('Murieron 3 de calor, se le dieron 9 sacos, 150 galones de agua, hizo 34 grados y se dañó un bebedero')
  await hoja.getByRole('button', { name: 'Llenar el registro' }).click()

  await expect(hoja.getByRole('status')).toContainText(
    'Listo. 3 muertos (calor), 9\u00a0qq de alimento, 568\u00a0L de agua (150\u00a0galones), 34\u00a0°C y una nota. Revísalo y guarda.',
  )
  expect(pedidos[0]).toContain('<dicho>Murieron 3 de calor, se le dieron 9 sacos')
  await expect(hoja.getByRole('textbox', { name: 'Mortalidad' })).toHaveValue('3')
  await expect(hoja.getByRole('button', { name: 'Calor' })).toHaveAttribute('aria-pressed', 'true')
  await expect(hoja.getByLabel('Alimento que se dio, en quintales')).toHaveValue('9')
  await expect(hoja.getByPlaceholder('Litros del día')).toHaveValue('568')
  await expect(hoja.getByLabel('Nota')).toHaveValue('Se dañó un bebedero')

  await hoja.getByRole('button', { name: 'Guardar día 20' }).click()
  await expect(hoja).toBeHidden()
  const r = await page.evaluate(async () => {
    const { db } = await import('/src/db/schema.ts')
    const { hoyISO } = await import('/src/lib/format.ts')
    return db.registros.where('fecha').equals(hoyISO()).first()
  })
  expect(r).toMatchObject({ mortalidad: 3, causa: 'calor', alimentoLb: 900, aguaL: 568, tempMaxC: 34, nota: 'Se dañó un bebedero' })
})

test('lo de ayer va a ayer, encima de lo que ya tenía', async ({ page }) => {
  const id = await cicloEnCurso(page, { dias: 20 }, { unidadAlimento: 'qq' })
  await conClave(page)
  const ayer = await page.evaluate(async () => {
    const { hoyISO, sumarDias } = await import('/src/lib/format.ts')
    return sumarDias(hoyISO(), -1)
  })
  await simularApi(page, () => respuesta({ fecha: ayer, muertos: '5' }))
  await page.goto(`/lotes/${id}?reg=1`)
  const hoja = page.getByRole('dialog', { name: 'Registro del día' })
  await hoja.getByRole('button', { name: /Dictar el día/ }).click()
  await hoja.getByLabel('Cómo fue el día').fill('ayer se murieron 5')
  await hoja.getByRole('button', { name: 'Llenar el registro' }).click()

  await expect(hoja.getByRole('status')).toContainText('En el día 19: 5 muertos.')
  await expect(hoja.getByLabel('Fecha')).toHaveValue(ayer)
  await expect(hoja.getByRole('textbox', { name: 'Mortalidad' })).toHaveValue('5')
  // El alimento de ese día se queda: solo cambia lo que se dijo.
  await expect(hoja.getByRole('button', { name: /2\.78 quintales/ })).toHaveAttribute('aria-pressed', 'true')
  await hoja.getByRole('button', { name: 'Guardar día 19' }).click()
  await expect(hoja).toBeHidden()
  const r = await page.evaluate(async (f) => {
    const { db } = await import('/src/db/schema.ts')
    return db.registros.where('fecha').equals(f).toArray()
  }, ayer)
  expect(r).toHaveLength(1)
  expect(r[0]).toMatchObject({ mortalidad: 5, alimentoLb: 278 })
})

test('sin la clave de la API no sale, y lo que no se entiende se dice', async ({ page }) => {
  const id = await cicloEnCurso(page, { dias: 10 })
  await page.goto(`/lotes/${id}?reg=1`)
  const hoja = page.getByRole('dialog', { name: 'Registro del día' })
  await expect(hoja.getByRole('textbox', { name: 'Mortalidad' })).toBeVisible()
  await expect(hoja.getByRole('button', { name: /Dictar el día/ })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await conClave(page)
  await simularApi(page, () => respuesta({}))
  await page.goto(`/lotes/${id}?reg=1`)
  await hoja.getByRole('button', { name: /Dictar el día/ }).click()
  await hoja.getByLabel('Cómo fue el día').fill('buenos días')
  await hoja.getByRole('button', { name: 'Llenar el registro' }).click()
  await expect(hoja.getByRole('alert')).toContainText('No se entendió nada del día')
  await expect(hoja.getByRole('textbox', { name: 'Mortalidad' })).toHaveValue('0')
})
